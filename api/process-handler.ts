/**
 * Signal Trade - Process Handler
 *
 * Wraps existing CLI pipeline logic with SSE event emission.
 * Called by the API server when a /process request comes in.
 */

import { extract } from "../scripts/extract";
import { route } from "../scripts/route";
import { saveTrade } from "../shared/storage";
import { extractTheses } from "../shared/thesis";
import { emitEvent, closeRun } from "./stream";
import type { TradePost, Thesis, RouteEvidence, ExtractedSource } from "../types";

// ============================================================================
// PROCESS HANDLER
// ============================================================================

/**
 * Process input through the full pipeline with event streaming
 */
export async function handleProcess(runId: string, input: string): Promise<void> {
  try {
    // Step 1: Extract content
    emitEvent(runId, "extraction_started", { input: input.slice(0, 100) });

    const extractResult = await extract(input);

    if (!extractResult.success || !extractResult.source) {
      emitEvent(runId, "error", { error: extractResult.error || "Extraction failed" });
      closeRun(runId);
      return;
    }

    const source = extractResult.source;

    emitEvent(runId, "extraction_complete", {
      source_type: source.source_type,
      title: source.title,
      author: source.author,
      word_count: source.word_count,
    });

    // Step 2: Extract theses
    const theses = extractTheses(source, runId);

    if (theses.length === 0) {
      emitEvent(runId, "source_complete", {
        source_type: source.source_type,
        title: source.title,
        theses_count: 0,
        trades_count: 0,
        message: "No tradeable signals found",
      });
      closeRun(runId);
      return;
    }

    // Emit thesis saved events
    for (const thesis of theses) {
      emitEvent(runId, "thesis_saved", {
        thesis_id: thesis.id,
        direction: thesis.direction,
        keywords: thesis.keywords,
        confidence: thesis.confidence,
        thesis_text: thesis.thesis_text,
      }, thesis.id);
    }

    // Step 3: Route theses and create trades
    const trades: TradePost[] = [];

    for (const thesis of theses) {
      emitEvent(runId, "thesis_routing", {
        thesis_id: thesis.id,
      }, thesis.id);

      const routeEvidence = await route(thesis);

      if (!routeEvidence) {
        emitEvent(runId, "thesis_dropped", {
          thesis_id: thesis.id,
          reason: "No suitable instrument found",
        }, thesis.id);
        continue;
      }

      emitEvent(runId, "thesis_routed", {
        thesis_id: thesis.id,
        ticker: routeEvidence.routed_ticker,
        platform: routeEvidence.platform,
        direction: routeEvidence.direction,
        trade_type: routeEvidence.trade_type,
        posted_price: routeEvidence.posted_price,
      }, thesis.id);

      // Step 4: Create and save trade
      const trade = createTrade(source, thesis, routeEvidence);

      try {
        saveTrade(trade);
        trades.push(trade);

        emitEvent(runId, "trade_posted", {
          trade_id: trade.id,
          thesis_id: thesis.id,
          ticker: trade.ticker,
          platform: trade.platform,
          direction: trade.direction,
          posted_price: trade.posted_price,
        }, thesis.id);
      } catch (err) {
        emitEvent(runId, "error", {
          error: `Failed to save trade: ${err}`,
          thesis_id: thesis.id,
        }, thesis.id);
      }
    }

    // Final summary event
    emitEvent(runId, "source_complete", {
      source_type: source.source_type,
      title: source.title,
      author: source.author,
      theses_count: theses.length,
      trades_count: trades.length,
      trade_ids: trades.map((t) => t.id),
    });

  } catch (err) {
    emitEvent(runId, "error", { error: String(err) });
  } finally {
    closeRun(runId);
  }
}

// ============================================================================
// HELPERS
// ============================================================================

function createTrade(
  source: ExtractedSource,
  thesis: Thesis,
  routeEvidence: RouteEvidence
): TradePost {
  const now = new Date().toISOString();

  return {
    id: `trade_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    thesis_id: thesis.id,
    ticker: routeEvidence.routed_ticker,
    direction: routeEvidence.direction,
    platform: routeEvidence.platform,
    instrument_type: routeEvidence.instrument_type,
    trade_type: routeEvidence.trade_type,
    headline_quote: routeEvidence.derivation.headline_quote,
    author_price: routeEvidence.author_price || 0,
    posted_price: routeEvidence.posted_price || 0,
    author: source.author || "Unknown",
    author_handle: source.author_handle,
    author_avatar: source.author_avatar,
    source_url: source.url,
    source_date: source.publish_date || now,
    derivation: routeEvidence.derivation,
    posted_at: now,
  };
}
