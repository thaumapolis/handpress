/*
 * The press's voice.
 *
 * Why a sound layer belongs in this app at all is written in the app's own copy: "the
 * sheets begin to sound different when you turn them over, which is as good a sign of
 * dryness as any". That sentence promises something a picture cannot deliver, so here it
 * is delivered -- and the promise is the design: the pull is one sound whose body comes
 * from the platen's force, and the paper is another whose brightness comes from how damp it
 * is. Nothing else has a voice, because nothing else has a claim to one.
 *
 * **What this is not.** There is no measurement of a hand press's acoustics behind any
 * number in this file, and none is being claimed: a press under a throw is a wooden frame,
 * an iron platen and a wet sheet, and nobody has published a transfer function for it. This
 * is a *rendering of the model's own two inputs* -- the same `force` and the same `damp`
 * that decide what lands on the paper -- arranged so that a listener who changes one hears
 * one, in the direction a body would get louder or duller. The claim is monotone direction
 * and a physical envelope, and `tools/browser-check.mjs` measures both by rendering the
 * graph offline, which needs no sound card and no speaker and is bit-for-bit reproducible.
 *
 * **Why the noise is hashed rather than random.** A random buffer would make every render
 * different, so the measured envelope would be a range instead of a number, and the check
 * would be back to asserting about luck. The linear congruential generator below is the
 * smallest thing that fills a buffer the same way every time, in any browser, with no
 * dependency; it is not a good random number generator and it does not need to be, because
 * what reaches the ear is that sequence through a filter.
 */

/** One deterministic noise bed, built once per AudioContext and shared by every event. */
const NOISE_SECONDS = 0.5;
const noiseBuffers = new WeakMap();

function noise(ctx) {
  const cached = noiseBuffers.get(ctx);
  if (cached) return cached;
  const buffer = ctx.createBuffer(1, Math.round(NOISE_SECONDS * ctx.sampleRate), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Numerical Recipes' constants. The multiplier and modulus are chosen for a full period
  // over 2^31, which is the only property here that matters.
  let s = 1_103_515_245;
  for (let i = 0; i < data.length; i++) {
    s = (s * 1_103_515 + 12_345) % 2_147_483_648;
    data[i] = (s / 2_147_483_648) * 2 - 1;
  }
  noiseBuffers.set(ctx, buffer);
  return buffer;
}

/** A burst of the shared bed, filtered and given an exponential envelope. */
function burst(ctx, at, { dur, cutoff, type = 'lowpass', q = 0.7, peak }) {
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  src.loop = true;
  const shape = ctx.createBiquadFilter();
  shape.type = type;
  shape.frequency.value = cutoff;
  shape.Q.value = q;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.linearRampToValueAtTime(peak, at + Math.min(0.006, dur * 0.12));
  env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(shape).connect(env).connect(ctx.destination);
  src.start(at);
  src.stop(at + dur + 0.02);
  return env;
}

/** One damped mode of a body: a tone that gives up. */
function mode(ctx, at, { hz, dur, peak }) {
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = hz;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.linearRampToValueAtTime(peak, at + 0.003);
  env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(env).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

/**
 * The platen arriving on the bed.
 *
 * `force` is the press's own platen setting and `damp` is the pile's, the same two numbers
 * `printSheet` reads. What follows from them:
 *
 * - a harder throw moves more air, so the low body is louder and its filter opens up;
 * - a wet sheet is a cushion between iron and type, so the high click off the iron is
 *   quieter and the whole thing lands duller;
 * - the wooden bed rings at its own rates whatever you do to it -- those two numbers are
 *   the one part of this that is a property of the frame rather than of the throw, and they
 *   are chosen because a 112 Hz and a 208 Hz pair a fifth apart is what a stout oak bed with
 *   an iron platen on it would be expected to give: low, and not very high.
 *
 * Returns the length in seconds so a caller can keep two sounds from stacking on one another.
 */
export function impression(ctx, { force = 0.5, damp = 0.35, at = ctx.currentTime }) {
  const hard = Math.max(0, Math.min(1, force));
  const wet = Math.max(0, Math.min(1, damp));
  const body = 0.16 + 0.72 * hard;
  burst(ctx, at, {
    dur: 0.11 + 0.05 * hard,
    cutoff: 150 + 620 * hard * (1 - 0.45 * wet),
    peak: body,
  });
  mode(ctx, at, { hz: 112, dur: 0.16 + 0.09 * hard, peak: 0.30 * body + 0.05 });
  mode(ctx, at + 0.002, { hz: 208, dur: 0.10 + 0.05 * hard, peak: (0.17 * body + 0.03) * (1 - 0.5 * wet) });
  // The kiss at the end of the throw: the frisket and the tympan settling. It is the only
  // part of the event above a kilohertz, and damp paper takes it away first.
  burst(ctx, at + 0.012, {
    dur: 0.03, type: 'bandpass', cutoff: 2300, q: 5.5,
    peak: (0.10 + 0.16 * hard) * (1 - 0.75 * wet),
  });
  return 0.32;
}

/**
 * A sheet handled: lifted off the bed, or taken off the rack.
 *
 * Dry paper is stiff and brittle-sounding; damp paper is limp and says almost nothing. The
 * one word of that which is modelled is the brightness, which runs the other way with the
 * pile's dampness, and the decay, which is longer the more water the sheet is holding -- a
 * wet leaf flops, a dry one crackles.
 */
export function handling(ctx, { damp = 0.35, at = ctx.currentTime }) {
  const wet = Math.max(0, Math.min(1, damp));
  burst(ctx, at, {
    dur: 0.075 + 0.07 * wet,
    type: 'bandpass',
    cutoff: 3600 - 2400 * wet,
    q: 0.9,
    peak: 0.085 + 0.03 * wet,
  });
  return 0.18;
}

/**
 * The live voice, which is only ever switched on by a hand.
 *
 * No AudioContext exists before the visitor asks for sound: creating one unprompted is how
 * a page ends up either silently swallowing a gesture policy or barking at somebody in a
 * library. The context is also the whole of the state -- there is no setting persisted
 * anywhere, because this app keeps nothing at all and opens the same way from a disk.
 */
export function makeVoice() {
  /** @type {AudioContext|null} */
  let ctx = null;
  let lastEnd = 0;
  // On, but with nothing to play it through: the context is created inside a real gesture,
  // which is the difference between a press that answers a pull and a page that opened an
  // audio device on somebody's laptop before they had decided anything.
  let wanted = true;

  return {
    /** Whether a context exists at all, which is the only honest answer to "is it on?". */
    active: () => ctx !== null,
    /** Whether the visitor has left the sound wanted on. The row says which. */
    wanted: () => wanted,
    /**
     * @param {boolean} gestured True only from a click or a key: a browser will not let a
     * page start audio otherwise, and the shop's own proof -- pulled before anybody is even
     * looking -- must not be the thing that tries.
     * @returns {boolean} whether a context could be made or exists.
     */
    enable(gestured = false) {
      wanted = true;
      if (ctx === null) {
        if (!gestured) return false;
        const Engine = globalThis.AudioContext ?? globalThis.webkitAudioContext;
        if (Engine === undefined) return false;
        ctx = new Engine();
      }
      if (ctx.state === 'suspended') void ctx.resume();
      return true;
    },
    disable() {
      wanted = false;
      if (ctx === null) return;
      void ctx.suspend();
    },
    /** @returns {boolean} whether anything was actually scheduled. */
    play(kind, options, gestured = false) {
      if (!wanted) return false;
      if (ctx === null) {
        if (!gestured) return false;
        this.enable(true);
        if (ctx === null) return false;
      }
      if (ctx.state === 'suspended') void ctx.resume();
      // Two pulls in a row should not stack into a clap: the press is one piece of wood and
      // its next sound cannot begin before this one has left the frame.
      const at = Math.max(ctx.currentTime, lastEnd);
      const secs = kind === 'handling' ? handling(ctx, { ...options, at }) : impression(ctx, { ...options, at });
      lastEnd = at + secs;
      return true;
    },
    state: () => (ctx === null ? 'off' : ctx.state),
  };
}
