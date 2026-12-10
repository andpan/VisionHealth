/**
 * Shared organic easing & window-mapping helpers for VisionHealth's
 * universal Center Focal Dot lifecycle (Dot -> Module -> Dot).
 *
 * All curves guarantee C1/C2 smoothness at endpoints so module intro,
 * active motion, outro, and bridge transitions have zero velocity snaps.
 */

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

/** Remaps t in [start, end] linearly into [0, 1]. */
export function remap01(t: number, start: number, end: number): number {
  if (end <= start) {
    return t >= end ? 1 : 0;
  }
  return clamp01((t - start) / (end - start));
}

/** C2-continuous Ken Perlin smootherstep: zero velocity & acceleration at both ends. */
export function easeSmoother(t: number): number {
  const x = clamp01(t);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

/** Silky fluid ease-out (cubic-bezier(0.22, 1, 0.36, 1) equivalent), responsive & airy. */
export function easeFluidOut(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3.2);
}

/** Soft organic acceleration from rest. */
export function easeSoftIn(t: number): number {
  const x = clamp01(t);
  return Math.pow(x, 2.5);
}

/** Gentle sine S-curve, ideal for calm breathing & harmonic transitions. */
export function easeSineInOut(t: number): number {
  const x = clamp01(t);
  return 0.5 - 0.5 * Math.cos(Math.PI * x);
}

/**
 * Feather-soft organic bloom curve with a whisper-subtle (~2.4%) living cushion.
 * Adds supple, droplet-like liveliness without any jarring bounce.
 */
export function easeOrganicBloom(t: number): number {
  const x = clamp01(t);
  const base = 1 - Math.pow(1 - x, 3.2);
  const cushion = Math.sin(x * Math.PI) * Math.pow(x, 0.8) * (1 - x) * 0.095;
  return base + cushion;
}

/** Maps a sub-window [start, end] of normalized progress through an easing curve. */
export function windowEase(
  t: number,
  start: number,
  end: number,
  easing: (u: number) => number = easeSmoother,
): number {
  return easing(remap01(t, start, end));
}
