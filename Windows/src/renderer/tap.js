// Runs beside the sound: gathers it into pieces of 1024 samples and passes them on.
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.piece = new Float32Array(2048); this.n = 0; }
  process([input]) {
    const l = input[0], r = input[1] ?? l, n = l?.length ?? 128;
    if (l) { this.piece.set(l, this.n); this.piece.set(r, 1024 + this.n); }
    this.n += n;
    if (this.n >= 1024) { this.port.postMessage(this.piece, [this.piece.buffer]); this.piece = new Float32Array(2048); this.n = 0; }
    return true;
  }
}
registerProcessor('tap', Tap);
