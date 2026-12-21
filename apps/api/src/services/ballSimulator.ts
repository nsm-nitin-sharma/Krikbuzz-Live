import type { MatchService } from './matchService.js';

interface LoopHandle {
  intervalMs: number;
  timer: NodeJS.Timeout | null;
  running: boolean;
  breakUntil: number;
}

/**
 * Drives the always-live `demo` match (<= 3s per ball, looping forever)
 * and supports admin-controlled start/pause/speed for any simulated match.
 */
export class BallSimulator {
  private readonly loops = new Map<string, LoopHandle>();

  constructor(private readonly matchService: MatchService) {}

  start(matchId: string, intervalMs = 2500): void {
    const safeInterval = Math.max(500, Math.min(10_000, intervalMs));
    const existing = this.loops.get(matchId);
    if (existing) {
      existing.intervalMs = safeInterval;
      existing.running = true;
      if (!existing.timer) {
        this.scheduleNext(matchId, existing, 50);
      }
      return;
    }

    const handle: LoopHandle = {
      intervalMs: safeInterval,
      timer: null,
      running: true,
      breakUntil: 0,
    };
    this.loops.set(matchId, handle);
    this.scheduleNext(matchId, handle, 250);
  }

  pause(matchId: string): void {
    const handle = this.loops.get(matchId);
    if (!handle) return;
    handle.running = false;
    if (handle.timer) {
      clearTimeout(handle.timer);
      handle.timer = null;
    }
  }

  setSpeed(matchId: string, intervalMs: number): void {
    const safeInterval = Math.max(500, Math.min(10_000, intervalMs));
    const handle = this.loops.get(matchId);
    if (handle) {
      handle.intervalMs = safeInterval;
    }
  }

  isRunning(matchId: string): boolean {
    return this.loops.get(matchId)?.running ?? false;
  }

  private scheduleNext(matchId: string, handle: LoopHandle, delayMs: number): void {
    handle.timer = setTimeout(() => {
      handle.timer = null;
      void this.tick(matchId, handle);
    }, delayMs);
    handle.timer.unref?.();
  }

  private async tick(matchId: string, handle: LoopHandle): Promise<void> {
    if (!handle.running) return;

    try {
      const match = await this.matchService.getMatchSummary(matchId);
      if (!match) {
        handle.running = false;
        return;
      }

      const now = Date.now();
      if (match.status === 'innings_break') {
        if (handle.breakUntil === 0) {
          handle.breakUntil = now + 5000;
        } else if (now >= handle.breakUntil) {
          handle.breakUntil = 0;
          await this.matchService.startSecondInnings(matchId);
        }
      } else if (match.status === 'completed') {
        if (matchId === 'demo') {
          if (handle.breakUntil === 0) {
            handle.breakUntil = now + 8000;
          } else if (now >= handle.breakUntil) {
            handle.breakUntil = 0;
            await this.matchService.startNextCycle(matchId);
          }
        } else {
          handle.running = false;
          return;
        }
      } else {
        handle.breakUntil = 0;
        await this.matchService.bowlDelivery(matchId);
      }
    } catch {
      // Never kill the always-live demo loop on a transient DB/network hiccup
    }

    if (handle.running) {
      this.scheduleNext(matchId, handle, handle.intervalMs);
    }
  }

  stopAll(): void {
    for (const handle of this.loops.values()) {
      handle.running = false;
      if (handle.timer) {
        clearTimeout(handle.timer);
        handle.timer = null;
      }
    }
    this.loops.clear();
  }
}
