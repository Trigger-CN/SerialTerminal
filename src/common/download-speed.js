'use strict';

const { performance } = require('node:perf_hooks');
const SPEED_WINDOW_MS = 3000;

class DownloadSpeedTracker {
  constructor({ now = () => performance.now() } = {}) {
    this.now = now;
    this.reset();
  }

  reset() {
    this.samples = [{ time: this.now(), transferred: 0 }];
    this.total = null;
  }

  update({ transferred, total } = {}) {
    if (!Number.isFinite(transferred) || transferred < 0) return 0;
    const time = this.now();
    const last = this.samples[this.samples.length - 1];
    const size = Number.isFinite(total) && total > 0 ? total : null;
    if (transferred < last.transferred || time < last.time || (this.total !== null && size !== this.total)) {
      this.samples = [{ time, transferred }];
    } else if (time === last.time) {
      last.transferred = transferred;
    } else {
      this.samples.push({ time, transferred });
    }
    this.total = size;

    const cutoff = time - SPEED_WINDOW_MS;
    while (this.samples.length > 1 && this.samples[1].time <= cutoff) this.samples.shift();
    const first = this.samples[0];
    if (first.time === time) return 0;
    const start = Math.max(first.time, cutoff);
    let startBytes = first.transferred;
    // Interpolate the window boundary so irregular progress events are weighted by elapsed time.
    if (start > first.time) {
      const next = this.samples[1];
      startBytes += (next.transferred - first.transferred) * (start - first.time) / (next.time - first.time);
    }
    return Math.round((transferred - startBytes) * 1000 / (time - start));
  }
}

module.exports = { DownloadSpeedTracker };
