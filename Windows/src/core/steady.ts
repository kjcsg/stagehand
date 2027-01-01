// Decides at which refresh of the display each frame of a video is drawn, so that all stay up equally long.

/** Frames waiting for their turn. Times are in milliseconds on the page's clock. */
export class Steady {
  private line: { n: number; due: number }[] = []; private count = 0; private was?: number; private every = 1000 / 60;
  /** How much later than due a frame is drawn: a whole number of refreshes, and long enough to make up for one that is heard of late. */
  get wait() { return this.every * Math.max(1, Math.ceil(12 / this.every)); }
  /** Takes a frame that is due then, and gives the number it goes by. */
  add(due: number): number { this.line.push({ n: ++this.count, due }); return this.count; }
  /** What to draw at this refresh, if anything, and the frames that are let go because a newer one is due too. */
  at(now: number): { show?: number; drop: number[] } {
    const gap = this.was === undefined ? 0 : now - this.was; this.was = now;
    // A refresh that was missed says nothing about how often they come, except when they all come that slowly.
    if (gap > 3 && gap < 70) this.every += (gap - this.every) * (gap > this.every * 1.5 ? 0.02 : 0.1);
    let ready = 0;
    // Halfway between two refreshes is where a small error can't change which one it is.
    while (ready < this.line.length && this.line[ready].due + this.wait <= now + this.every / 2) ready++;
    const gone = this.line.splice(0, ready).map(x => x.n), show = gone.pop();
    // Never more than a few are kept, whatever the times say.
    while (this.line.length > 6) gone.push(this.line.shift()!.n);
    return { show, drop: gone };
  }
  clear() { this.line = []; }
}
