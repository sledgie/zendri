// AudioWorklet: mixes to mono, resamples to 16 kHz and posts 100 ms frames of 16-bit PCM
// plus the frame's RMS level. Runs on the audio thread; nothing here is recorded or stored.
class PcmDownsampler extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.target = (options && options.processorOptions && options.processorOptions.targetRate) || 16000;
    this.ratio = sampleRate / this.target;
    this.frame = new Int16Array(this.target / 10);
    this.filled = 0;
    this.pos = 0; // fractional read position into the incoming (source-rate) signal
    this.prev = 0;
    this.sumSq = 0;
    this.paused = false;
    this.port.onmessage = (e) => {
      if (e.data && e.data.type === "pause") this.paused = !!e.data.paused;
    };
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0 || this.paused) return true;
    const n = input[0].length;
    const ch = input.length;
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let c = 0; c < ch; c++) s += input[c][i];
      s /= ch;
      // Linear interpolation between the previous and current sample.
      while (this.pos <= 1) {
        const v = this.prev + (s - this.prev) * this.pos;
        const clamped = v < -1 ? -1 : v > 1 ? 1 : v;
        this.frame[this.filled++] = clamped * 32767;
        this.sumSq += clamped * clamped;
        if (this.filled === this.frame.length) {
          const rms = Math.sqrt(this.sumSq / this.frame.length);
          this.port.postMessage({ type: "frame", pcm: this.frame.buffer, rms }, [this.frame.buffer]);
          this.frame = new Int16Array(this.target / 10);
          this.filled = 0;
          this.sumSq = 0;
        }
        this.pos += this.ratio;
      }
      this.pos -= 1;
      this.prev = s;
    }
    return true;
  }
}
registerProcessor("lt-pcm-downsampler", PcmDownsampler);
