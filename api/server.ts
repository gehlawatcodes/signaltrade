#!/usr/bin/env bun
/**
 * Signal Trade - HTTP API Server
 *
 * Bun native HTTP server with routing for:
 *
 * PROCESSING:
 * - POST /process - Start signal processing (returns run_id)
 * - GET /stream/:run_id - SSE events for processing
 *
 * SOURCES (Content Queue for Monitor Mode):
 * - POST /sources - Add content to queue (platform ingestion)
 * - GET /sources/content - Get pending content (tier-based delay)
 * - POST /sources/:id/processed - Mark source as processed
 * - GET /sources/stats - Queue statistics
 *
 * TRADES:
 * - GET /trades - List all trades
 * - GET /trades/:id - Get single trade
 * - POST /trades/:id/close - Close a trade
 * - GET /stats - Trade statistics
 */

import {
  getAllTrades,
  getTrade,
  updateTradeStatus,
  getTradeStats,
  getApiKeyByHash,
  updateApiKeyUsage,
  addSource,
  getSource,
  getPendingContent,
  markSourceProcessed,
  markSourceProcessing,
  getSourceStats,
  type SourceInput,
} from "../shared/storage";
import { createProcessRun, isRunActive } from "./stream";
import { handleProcess } from "./process-handler";
import type { TrackedTrade } from "../types";

const PORT = 3461;

// ============================================================================
// AUTH (Optional - API key validation)
// ============================================================================

function hashApiKey(key: string): string {
  const hasher = new Bun.CryptoHasher("sha256");
  hasher.update(key);
  return hasher.digest("hex");
}

function validateApiKey(req: Request): { valid: boolean; userId?: string; tier?: string } {
  const authHeader = req.headers.get("x-api-key") || req.headers.get("authorization");
  if (!authHeader) {
    // Allow unauthenticated access for now (local development)
    return { valid: true };
  }

  const key = authHeader.replace(/^Bearer\s+/i, "");
  const keyHash = hashApiKey(key);
  const apiKey = getApiKeyByHash(keyHash);

  if (!apiKey || !apiKey.is_active) {
    return { valid: false };
  }

  // Check expiry
  if (apiKey.expires_at && new Date(apiKey.expires_at) < new Date()) {
    return { valid: false };
  }

  // Update last used
  updateApiKeyUsage(apiKey.id);

  return { valid: true, userId: apiKey.user_id, tier: apiKey.tier };
}

// ============================================================================
// CORS
// ============================================================================

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-API-Key, Authorization",
  };
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...corsHeaders(),
    },
  });
}

function errorResponse(error: string, status = 400): Response {
  return jsonResponse({ success: false, error }, status);
}

// ============================================================================
// ROUTE HANDLERS
// ============================================================================

async function handlePostProcess(req: Request): Promise<Response> {
  const auth = validateApiKey(req);
  if (!auth.valid) {
    return errorResponse("Invalid API key", 401);
  }

  let body: { url?: string; text?: string; input?: string };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Invalid JSON body");
  }

  const input = body.url || body.text || body.input;
  if (!input) {
    return errorResponse("Missing url, text, or input field");
  }

  // Create SSE stream for this run
  const { runId } = createProcessRun();

  // Start processing in background (don't await)
  handleProcess(runId, input).catch((err) => {
    console.error(`[process] Run ${runId} failed:`, err);
  });

  return jsonResponse({ success: true, run_id: runId });
}

function handleGetStream(runId: string): Response {
  if (!isRunActive(runId)) {
    return errorResponse(`Run ${runId} not found or expired`, 404);
  }

  // Create a new stream for this client
  const { stream } = createProcessRun();

  // Note: In a real implementation, we'd want to replay events
  // For now, new connections get a fresh stream

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      ...corsHeaders(),
    },
  });
}

function handleGetTrades(status?: string): Response {
  const validStatuses = ["open", "closed", "expired"];
  const filterStatus = status && validStatuses.includes(status)
    ? (status as "open" | "closed" | "expired")
    : undefined;

  const trades = getAllTrades(filterStatus);

  return jsonResponse({
    success: true,
    trades,
    count: trades.length,
  });
}

function handleGetTrade(id: string): Response {
  const trade = getTrade(id);

  if (!trade) {
    return errorResponse(`Trade ${id} not found`, 404);
  }

  return jsonResponse({ success: true, trade });
}

function handleCloseTrade(id: string): Response {
  const trade = getTrade(id);

  if (!trade) {
    return errorResponse(`Trade ${id} not found`, 404);
  }

  if (trade.status !== "open") {
    return errorResponse(`Trade ${id} is already ${trade.status}`);
  }

  updateTradeStatus(id, "closed");

  return jsonResponse({
    success: true,
    trade_id: id,
    status: "closed",
  });
}

function handleGetStats(): Response {
  const stats = getTradeStats();

  return jsonResponse({
    success: true,
    ...stats,
  });
}

function handleHealth(): Response {
  return jsonResponse({
    success: true,
    service: "signal-trade",
    version: "1.0.0",
    timestamp: new Date().toISOString(),
  });
}

// ============================================================================
// SOURCES HANDLERS (Content Queue for Monitor Mode)
// ============================================================================

/**
 * POST /sources - Add content to the queue
 * Platform ingests news/tweets/articles here
 */
async function handlePostSource(req: Request): Promise<Response> {
  let body: SourceInput;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Invalid JSON body");
  }

  if (!body.source_type) {
    return errorResponse("Missing source_type field");
  }

  if (!body.url && !body.text) {
    return errorResponse("Must provide either url or text");
  }

  const validTypes = ["twitter", "youtube", "article", "pdf", "text"];
  if (!validTypes.includes(body.source_type)) {
    return errorResponse(`Invalid source_type. Must be one of: ${validTypes.join(", ")}`);
  }

  const sourceId = addSource(body);

  return jsonResponse({
    success: true,
    source_id: sourceId,
    message: "Content added to queue",
  });
}

/**
 * GET /sources/content - Get pending content for processing
 * Paid users: instant access
 * Free users: 2 minute delay
 */
function handleGetSourceContent(req: Request): Response {
  const auth = validateApiKey(req);

  // Determine tier (paid = instant, free = delayed)
  const isPaid = auth.tier === "paid";

  // Get limit from query params
  const url = new URL(req.url);
  const limit = Math.min(parseInt(url.searchParams.get("limit") || "20"), 100);

  const sources = getPendingContent(isPaid, limit);

  return jsonResponse({
    success: true,
    tier: isPaid ? "paid" : "free",
    delay_seconds: isPaid ? 0 : 120,
    sources,
    count: sources.length,
  });
}

/**
 * GET /sources/:id - Get single source
 */
function handleGetSource(id: string): Response {
  const source = getSource(id);

  if (!source) {
    return errorResponse(`Source ${id} not found`, 404);
  }

  return jsonResponse({ success: true, source });
}

/**
 * POST /sources/:id/processed - Mark source as processed
 */
async function handleMarkSourceProcessed(req: Request, id: string): Promise<Response> {
  const source = getSource(id);

  if (!source) {
    return errorResponse(`Source ${id} not found`, 404);
  }

  let body: {
    status: "completed" | "failed" | "skipped";
    theses_count?: number;
    trades_count?: number;
    trade_ids?: string[];
    error?: string;
  };

  try {
    body = await req.json();
  } catch {
    return errorResponse("Invalid JSON body");
  }

  if (!body.status || !["completed", "failed", "skipped"].includes(body.status)) {
    return errorResponse("status must be: completed, failed, or skipped");
  }

  markSourceProcessed(id, body.status, {
    theses_count: body.theses_count,
    trades_count: body.trades_count,
    trade_ids: body.trade_ids,
    error: body.error,
  });

  return jsonResponse({
    success: true,
    source_id: id,
    status: body.status,
  });
}

/**
 * POST /sources/:id/processing - Mark source as being processed
 */
function handleMarkSourceProcessing(id: string): Response {
  const source = getSource(id);

  if (!source) {
    return errorResponse(`Source ${id} not found`, 404);
  }

  markSourceProcessing(id);

  return jsonResponse({
    success: true,
    source_id: id,
    status: "processing",
  });
}

/**
 * GET /sources/stats - Queue statistics
 */
function handleGetSourceStats(): Response {
  const stats = getSourceStats();

  return jsonResponse({
    success: true,
    ...stats,
  });
}

// ============================================================================
// ROUTER
// ============================================================================

function parseRoute(pathname: string): { handler: string; params: Record<string, string> } {
  // POST /process
  if (pathname === "/process") {
    return { handler: "process", params: {} };
  }

  // GET /stream/:run_id
  const streamMatch = pathname.match(/^\/stream\/([^/]+)$/);
  if (streamMatch) {
    return { handler: "stream", params: { run_id: streamMatch[1] } };
  }

  // === SOURCES ROUTES ===

  // GET /sources/content - Get pending content (must be before /sources/:id)
  if (pathname === "/sources/content") {
    return { handler: "sources_content", params: {} };
  }

  // GET /sources/stats - Queue statistics
  if (pathname === "/sources/stats") {
    return { handler: "sources_stats", params: {} };
  }

  // POST /sources/:id/processed - Mark as processed
  const processedMatch = pathname.match(/^\/sources\/([^/]+)\/processed$/);
  if (processedMatch) {
    return { handler: "source_processed", params: { id: processedMatch[1] } };
  }

  // POST /sources/:id/processing - Mark as processing
  const processingMatch = pathname.match(/^\/sources\/([^/]+)\/processing$/);
  if (processingMatch) {
    return { handler: "source_processing", params: { id: processingMatch[1] } };
  }

  // GET /sources/:id - Get single source
  const sourceMatch = pathname.match(/^\/sources\/([^/]+)$/);
  if (sourceMatch) {
    return { handler: "source", params: { id: sourceMatch[1] } };
  }

  // POST /sources - Add content to queue
  if (pathname === "/sources") {
    return { handler: "sources", params: {} };
  }

  // === TRADES ROUTES ===

  // POST /trades/:id/close
  const closeMatch = pathname.match(/^\/trades\/([^/]+)\/close$/);
  if (closeMatch) {
    return { handler: "close_trade", params: { id: closeMatch[1] } };
  }

  // GET /trades/:id
  const tradeMatch = pathname.match(/^\/trades\/([^/]+)$/);
  if (tradeMatch) {
    return { handler: "trade", params: { id: tradeMatch[1] } };
  }

  // GET /trades
  if (pathname === "/trades") {
    return { handler: "trades", params: {} };
  }

  // GET /stats
  if (pathname === "/stats") {
    return { handler: "stats", params: {} };
  }

  // GET /health or /
  if (pathname === "/" || pathname === "/health") {
    return { handler: "health", params: {} };
  }

  return { handler: "not_found", params: {} };
}

// ============================================================================
// SERVER
// ============================================================================

const server = Bun.serve({
  port: PORT,

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const method = req.method.toUpperCase();

    // Handle CORS preflight
    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    const { handler, params } = parseRoute(url.pathname);

    try {
      switch (handler) {
        // === PROCESSING ===
        case "process":
          if (method !== "POST") {
            return errorResponse("Method not allowed", 405);
          }
          return await handlePostProcess(req);

        case "stream":
          if (method !== "GET") {
            return errorResponse("Method not allowed", 405);
          }
          return handleGetStream(params.run_id);

        // === SOURCES (Content Queue) ===
        case "sources":
          if (method !== "POST") {
            return errorResponse("Method not allowed", 405);
          }
          return await handlePostSource(req);

        case "sources_content":
          if (method !== "GET") {
            return errorResponse("Method not allowed", 405);
          }
          return handleGetSourceContent(req);

        case "sources_stats":
          if (method !== "GET") {
            return errorResponse("Method not allowed", 405);
          }
          return handleGetSourceStats();

        case "source":
          if (method !== "GET") {
            return errorResponse("Method not allowed", 405);
          }
          return handleGetSource(params.id);

        case "source_processed":
          if (method !== "POST") {
            return errorResponse("Method not allowed", 405);
          }
          return await handleMarkSourceProcessed(req, params.id);

        case "source_processing":
          if (method !== "POST") {
            return errorResponse("Method not allowed", 405);
          }
          return handleMarkSourceProcessing(params.id);

        // === TRADES ===
        case "trades":
          if (method !== "GET") {
            return errorResponse("Method not allowed", 405);
          }
          return handleGetTrades(url.searchParams.get("status") || undefined);

        case "trade":
          if (method !== "GET") {
            return errorResponse("Method not allowed", 405);
          }
          return handleGetTrade(params.id);

        case "close_trade":
          if (method !== "POST") {
            return errorResponse("Method not allowed", 405);
          }
          return handleCloseTrade(params.id);

        case "stats":
          if (method !== "GET") {
            return errorResponse("Method not allowed", 405);
          }
          return handleGetStats();

        case "health":
          return handleHealth();

        default:
          return errorResponse("Not found", 404);
      }
    } catch (err) {
      console.error(`[server] Error handling ${method} ${url.pathname}:`, err);
      return errorResponse(`Internal server error: ${err}`, 500);
    }
  },
});

console.log(`Signal Trade API running on http://localhost:${server.port}`);
