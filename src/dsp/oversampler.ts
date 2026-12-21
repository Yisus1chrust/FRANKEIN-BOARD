import { OversamplingMode } from '../state/presetSchema';

export type SaturationCurveType = 'tube' | 'silicon' | 'germanium' | 'clean';

const CURVE_SAMPLES = 2048;
const DENORMAL_EPSILON = 1e-12;

function flushDenormal(v: number): number {
  return Math.abs(v) < DENORMAL_EPSILON ? 0 : v;
}

const curveCache = new Map<string, Float32Array<ArrayBuffer>>();

/**
 * Generates denormal-safe waveshaping curves for oversampled tube, amp & diode stages.
 */
export function getWaveshaperCurve(
  type: SaturationCurveType,
  driveNormalized: number,
): Float32Array<ArrayBuffer> {
  const step = Math.round(Math.max(0, Math.min(1, driveNormalized)) * 40);
  const key = `${type}_${step}`;
  const cached = curveCache.get(key);
  if (cached) return cached;

  const amount = step / 40;
  const buffer = new ArrayBuffer(CURVE_SAMPLES * 4);
  const curve = new Float32Array(buffer);

  for (let i = 0; i < CURVE_SAMPLES; i++) {
    const x = (i * 2) / (CURVE_SAMPLES - 1) - 1;
    let y = x;

    if (type === 'tube') {
      const k = 1.4 + amount * 8.0;
      const shifted = x * k + 0.14 * amount;
      y = Math.tanh(shifted) - Math.tanh(0.14 * amount);
      y *= 1 / Math.max(0.55, Math.tanh(k));
    } else if (type === 'silicon') {
      const k = 2.2 + amount * 16;
      const driven = x * k;
      y = Math.max(-0.82, Math.min(0.82, Math.tanh(driven * 1.35))) * 1.12;
    } else if (type === 'germanium') {
      const k = 1.8 + amount * 11.5;
      const driven = x * k;
      y =
        driven >= 0
          ? Math.tanh(driven * 0.92) * 0.95
          : (Math.tanh(driven * 1.25) / 1.12) * 0.92;
    } else {
      const k = 1.0 + amount * 2.1;
      y = Math.tanh(x * k) / Math.tanh(Math.max(1, k));
    }

    curve[i] = flushDenormal(Math.max(-1, Math.min(1, y)));
  }

  curveCache.set(key, curve);
  return curve;
}

export function oversamplingToWebAudio(mode: OversamplingMode): OverSampleType {
  return mode === 'hq4x' ? '4x' : '2x';
}
