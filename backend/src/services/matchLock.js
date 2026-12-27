/**
 * Per-match serialized async operation queue.
 * Ensures delivery processing, admin simulation, and prediction acceptance
 * never overlap or race against each other for the same matchId.
 */
class MatchLock {
  constructor() {
    this.queues = new Map();
  }

  async runExclusive(matchId, task) {
    const previous = this.queues.get(matchId) || Promise.resolve();
    let release;
    const current = new Promise((resolve) => {
      release = resolve;
    });
    const chained = previous.then(() => current);
    this.queues.set(matchId, chained);

    await previous;
    try {
      return await task();
    } finally {
      release();
      if (this.queues.get(matchId) === chained) {
        this.queues.delete(matchId);
      }
    }
  }

  isLocked(matchId) {
    return this.queues.has(matchId);
  }
}

export const matchLock = new MatchLock();
