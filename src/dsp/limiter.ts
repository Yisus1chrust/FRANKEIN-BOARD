export interface BrickwallLimiter {
  input: BiquadFilterNode;
  output: GainNode;
  setEnabled: (enabled: boolean, ceilingDb?: number, smoothingSec?: number) => void;
  getGainReductionDb: () => number;
  dispose: () => void;
}

function makeBrickwallCurve(ceilingLinear: number): Float32Array<ArrayBuffer> {
  const n = 2048;
  const buffer = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buffer);
  const kneeStart = ceilingLinear * 0.88;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    const absX = Math.abs(x);
    let out = x;
    if (absX > kneeStart) {
      const sign = x < 0 ? -1 : 1;
      const excess = absX - kneeStart;
      const span = ceilingLinear - kneeStart;
      out = sign * (kneeStart + span * Math.tanh(excess / Math.max(0.01, span)));
    }
    curve[i] = Math.max(-ceilingLinear, Math.min(ceilingLinear, out));
  }
  return curve;
}

/**
 * Master DC-blocking HPF + brickwall output limiter (-0.5 dBFS default ceiling).
 */
export function createBrickwallLimiter(
  ctx: AudioContext,
  ceilingDb = -0.5,
): BrickwallLimiter {
  const dcBlocker = ctx.createBiquadFilter();
  dcBlocker.type = 'highpass';
  dcBlocker.frequency.value = 20;
  dcBlocker.Q.value = 0.7071;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = ceilingDb - 0.8;
  compressor.knee.value = 2.0;
  compressor.ratio.value = 20.0;
  compressor.attack.value = 0.001;
  compressor.release.value = 0.055;

  const ceilingClip = ctx.createWaveShaper();
  ceilingClip.oversample = '4x';
  ceilingClip.curve = makeBrickwallCurve(Math.pow(10, ceilingDb / 20));

  const wetGain = ctx.createGain();
  const bypassGain = ctx.createGain();
  const output = ctx.createGain();

  dcBlocker.connect(compressor);
  compressor.connect(ceilingClip);
  ceilingClip.connect(wetGain);
  wetGain.connect(output);

  dcBlocker.connect(bypassGain);
  bypassGain.connect(output);

  wetGain.gain.value = 1;
  bypassGain.gain.value = 0;

  const setEnabled = (enabled: boolean, nextCeilingDb = -0.5, smoothingSec = 0.015) => {
    const now = ctx.currentTime;
    const tau = Math.max(0.005, smoothingSec);
    const clampedDb = Math.max(-6, Math.min(-0.1, nextCeilingDb));
    compressor.threshold.setTargetAtTime(clampedDb - 0.8, now, tau);
    ceilingClip.curve = makeBrickwallCurve(Math.pow(10, clampedDb / 20));
    wetGain.gain.setTargetAtTime(enabled ? 1 : 0, now, tau);
    bypassGain.gain.setTargetAtTime(enabled ? 0 : 1, now, tau);
  };

  const getGainReductionDb = () => compressor.reduction;

  const dispose = () => {
    dcBlocker.disconnect();
    compressor.disconnect();
    ceilingClip.disconnect();
    wetGain.disconnect();
    bypassGain.disconnect();
    output.disconnect();
  };

  return {
    input: dcBlocker,
    output,
    setEnabled,
    getGainReductionDb,
    dispose,
  };
}
