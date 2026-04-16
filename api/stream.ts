/**
 * Signal Trade - SSE Stream Manager
 *
 * Manages Server-Sent Events for real-time processing updates.
 * Each /process request creates a run with a unique ID that clients
 * can subscribe to via /stream/:run_id
 */

import type { StreamEvent, EventType } from "../types";

// ============================================================================
// TYPES
// ============================================================================

interface ProcessRun {
  id: string;
  controller: ReadableStreamDefaultController<Uint8Array>;
  startedAt: string;
  lastEventAt: string;
  eventCount: number;
  closed: boolean;
}

// ============================================================================
// STATE
// ============================================================================

// Map of run_id -> ProcessRun
const processRuns = new Map<string, ProcessRun>();

// Cleanup stale runs after 5 minutes
const RUN_TTL_MS = 5 * 60 * 1000;

// ============================================================================
// RUN MANAGEMENT
// ============================================================================

/**
 * Create a new process run and return its ID and stream
 */
export function createProcessRun(): { runId: string; stream: ReadableStream<Uint8Array> } {
  const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  let savedController: ReadableStreamDefaultController<Uint8Array>;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      savedController = controller;

      const run: ProcessRun = {
        id: runId,
        controller,
        startedAt: new Date().toISOString(),
        lastEventAt: new Date().toISOString(),
        eventCount: 0,
        closed: false,
      };

      processRuns.set(runId, run);

      // Send initial connected event
      const event: StreamEvent = {
        type: "extraction_started" as EventType,
        timestamp: new Date().toISOString(),
        data: { run_id: runId },
      };
      const encoded = new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`);
      controller.enqueue(encoded);
      run.eventCount++;
    },

    cancel() {
      const run = processRuns.get(runId);
      if (run) {
        run.closed = true;
      }
    },
  });

  return { runId, stream };
}

/**
 * Get an existing run's stream for client subscription
 */
export function getRunStream(runId: string): ReadableStream<Uint8Array> | null {
  const run = processRuns.get(runId);
  if (!run || run.closed) {
    return null;
  }

  // Create a new stream that tees from the existing controller
  // For simplicity, we'll create a polling stream that checks for events
  let lastEventCount = 0;

  return new ReadableStream<Uint8Array>({
    start(controller) {
      // Send current state
      const event: StreamEvent = {
        type: "extraction_started" as EventType,
        timestamp: new Date().toISOString(),
        data: { run_id: runId, resumed: true },
      };
      controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
    },
  });
}

/**
 * Emit an event to a specific run
 */
export function emitEvent(
  runId: string,
  type: EventType,
  data?: Record<string, unknown>,
  thesisId?: string
): boolean {
  const run = processRuns.get(runId);
  if (!run || run.closed) {
    return false;
  }

  const event: StreamEvent = {
    type,
    thesis_id: thesisId,
    data,
    timestamp: new Date().toISOString(),
  };

  try {
    const encoded = new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`);
    run.controller.enqueue(encoded);
    run.lastEventAt = event.timestamp;
    run.eventCount++;
    return true;
  } catch {
    run.closed = true;
    return false;
  }
}

/**
 * Close a run's stream
 */
export function closeRun(runId: string): void {
  const run = processRuns.get(runId);
  if (!run || run.closed) {
    return;
  }

  try {
    run.controller.close();
  } catch {
    // Already closed
  }
  run.closed = true;

  // Schedule cleanup
  setTimeout(() => {
    processRuns.delete(runId);
  }, 30000); // Keep for 30s after close for debugging
}

/**
 * Check if a run exists and is active
 */
export function isRunActive(runId: string): boolean {
  const run = processRuns.get(runId);
  return run !== undefined && !run.closed;
}

// ============================================================================
// CLEANUP
// ============================================================================

// Periodically clean up stale runs
setInterval(() => {
  const now = Date.now();

  for (const [runId, run] of processRuns) {
    const lastEvent = new Date(run.lastEventAt).getTime();
    if (now - lastEvent > RUN_TTL_MS) {
      closeRun(runId);
      processRuns.delete(runId);
    }
  }
}, 60000); // Check every minute

export { processRuns };
