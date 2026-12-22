// Reads what kind of scrolling a stream of wheel events is, for the hero ⇄ Home transition in app.js.
// Browsers say neither which device sent a wheel event nor when fingers leave a trackpad, so both are inferred:
// the device from the delta's shape, the lift from the smooth decay of the momentum the system sends afterwards
// (newer browsers mark that momentum with WheelEvent.momentum).
// Pure, so the tests run it in Node.

const STREAM_GAP = 400;    // ms of quiet after which the next event may come from another device
const COAST_WINDOW = 8;    // events that must decay smoothly to count as momentum
const COAST_GAP = 50;      // ms; momentum arrives every frame
const SWALLOW_GAP = 120, SWALLOW_MAX = 1200;

/** Notched wheels send lines or pages, whole 120-unit notches, or (macOS) multiples of 4.000244 px. */
export function looksLikeMouseWheel({ deltaMode, deltaY, wheelDeltaY }) {
  if (deltaMode !== 0) return true;
  if (wheelDeltaY && wheelDeltaY % 120 === 0) return true;
  const offset = Math.abs(Math.abs(deltaY) - 4 * Math.round(Math.abs(deltaY) / 4));
  return offset > 1e-6 && offset < 0.02;
}

export class WheelStream {
  #trackpad = false;
  #time = -Infinity;
  #last = 0;
  #speed = 0;                // px/ms
  #recent = [];
  #swallowUntil = -Infinity;

  /** `event` needs deltaMode, deltaY, wheelDeltaY and timeStamp, and momentum where supported. */
  feed(event) {
    const { deltaY, timeStamp } = event;
    const gap = timeStamp - this.#time;
    // A trackpad delta can happen to equal a notch, so a trackpad stream stays one until it goes quiet.
    if (gap > STREAM_GAP || !this.#trackpad) this.#trackpad = !looksLikeMouseWheel(event);

    const size = Math.abs(deltaY);
    const turned = deltaY * this.#last < 0;
    // A late frame bundles several steps into one, so a push has to be faster, not just bigger.
    const speed = size / Math.max(gap, 8);
    const pushed = size > Math.abs(this.#last) * 1.1 + 2 && speed > this.#speed * 1.3;
    if (!event.momentum && (gap > SWALLOW_GAP || turned || pushed || timeStamp > this.#swallowUntil)) this.#swallowUntil = -Infinity;

    if (gap > COAST_GAP || turned || size > Math.abs(this.#last)) this.#recent = [];
    this.#recent.push(size);
    if (this.#recent.length > COAST_WINDOW) this.#recent.shift();
    const first = this.#recent[0];
    const decaying = this.#recent.length === COAST_WINDOW
      && first >= 6 && size >= first * 0.4 && size <= first * 0.92;
    const coasting = event.momentum === true || (this.#trackpad && decaying);

    this.#time = timeStamp;
    this.#last = deltaY;
    this.#speed = speed;
    return { trackpad: this.#trackpad, coasting, swallowed: this.#swallowUntil > -Infinity };
  }

  /** Ignore the rest of this movement, so its momentum doesn't run on into the page. */
  swallow() { this.#swallowUntil = this.#time + SWALLOW_MAX; }
}
