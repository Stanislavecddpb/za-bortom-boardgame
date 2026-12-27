/**
 * Deterministic PRNG (Mulberry32) so every game & bot match is 100% reproducible
 * with zero Math.random() or Date.now() calls in the engine.
 */

export function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 0x9e3779b9;
}

export function nextFloat(rngState: number): [number, number] {
  let t = (rngState + 0x6d2b79f5) | 0;
  const next = t >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, next];
}

export function nextInt(rngState: number, maxExclusive: number): [number, number] {
  if (maxExclusive <= 1) return [0, rngState];
  const [f, next] = nextFloat(rngState);
  return [Math.floor(f * maxExclusive), next];
}

export function shuffle<T>(items: readonly T[], rngState: number): [T[], number] {
  const arr = [...items];
  let s = rngState;
  for (let i = arr.length - 1; i > 0; i--) {
    let j: number;
    [j, s] = nextInt(s, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return [arr, s];
}
