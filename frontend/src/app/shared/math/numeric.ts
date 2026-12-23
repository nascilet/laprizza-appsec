// Small numeric helpers shared by the pizza visuals and the 3D kitchen, so
// each one is written (and tested) once.

export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

// Hermite smoothstep of a value clamped to 0..1: eases in and out.
export function smooth(value: number): number {
  const x = clamp01(value);
  return x * x * (3 - 2 * x);
}

// Stable 32-bit hash of a text (FNV-1a).
export function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

// Deterministic pseudo-random generator (mulberry32): the same seed always
// gives the same sequence in [0, 1).
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

// A stateless pseudo-random value in [0, 1) for a number (the classic
// fract(sin(x) * 43758.5453)): for values that must be a pure function of
// an index or of the time.
export function noise01(x: number): number {
  const value = Math.sin(x) * 43758.5453;
  return value - Math.floor(value);
}
