export interface LinkwitzRileyCrossover {
  input: GainNode;
  lowOut: BiquadFilterNode;
  midOut: BiquadFilterNode;
  highOut: BiquadFilterNode;
  setFrequencies: (lowHz: number, highHz: number, smoothingSec?: number) => void;
  dispose: () => void;
}

/**
 * True 3-band Linkwitz-Riley 4th-order (24 dB/oct) crossover network
 * built from cascaded 2nd-order Butterworth filters (Q = 0.7071).
 */
export function createLinkwitzRileyCrossover(
  ctx: AudioContext,
  lowHz = 250,
  highHz = 2500,
): LinkwitzRileyCrossover {
  const input = ctx.createGain();
  const BUTTERWORTH_Q = Math.SQRT1_2;

  // Band 1 [LOW]: 2x 2nd-order LPF at lowHz
  const low1 = ctx.createBiquadFilter();
  const low2 = ctx.createBiquadFilter();
  low1.type = 'lowpass';
  low2.type = 'lowpass';
  low1.Q.value = BUTTERWORTH_Q;
  low2.Q.value = BUTTERWORTH_Q;

  // Band 2 [MID]: 2x 2nd-order HPF at lowHz -> 2x 2nd-order LPF at highHz
  const midHp1 = ctx.createBiquadFilter();
  const midHp2 = ctx.createBiquadFilter();
  const midLp1 = ctx.createBiquadFilter();
  const midLp2 = ctx.createBiquadFilter();
  midHp1.type = 'highpass';
  midHp2.type = 'highpass';
  midLp1.type = 'lowpass';
  midLp2.type = 'lowpass';
  midHp1.Q.value = BUTTERWORTH_Q;
  midHp2.Q.value = BUTTERWORTH_Q;
  midLp1.Q.value = BUTTERWORTH_Q;
  midLp2.Q.value = BUTTERWORTH_Q;

  // Band 3 [HIGH]: 2x 2nd-order HPF at highHz
  const high1 = ctx.createBiquadFilter();
  const high2 = ctx.createBiquadFilter();
  high1.type = 'highpass';
  high2.type = 'highpass';
  high1.Q.value = BUTTERWORTH_Q;
  high2.Q.value = BUTTERWORTH_Q;

  input.connect(low1);
  low1.connect(low2);

  input.connect(midHp1);
  midHp1.connect(midHp2);
  midHp2.connect(midLp1);
  midLp1.connect(midLp2);

  input.connect(high1);
  high1.connect(high2);

  const setFrequencies = (lHz: number, hHz: number, smoothingSec = 0.02) => {
    const safeLow = Math.max(60, Math.min(800, lHz));
    const safeHigh = Math.max(safeLow + 400, Math.min(8000, hHz));
    const now = ctx.currentTime;
    const tau = Math.max(0.005, smoothingSec);

    low1.frequency.setTargetAtTime(safeLow, now, tau);
    low2.frequency.setTargetAtTime(safeLow, now, tau);
    midHp1.frequency.setTargetAtTime(safeLow, now, tau);
    midHp2.frequency.setTargetAtTime(safeLow, now, tau);
    midLp1.frequency.setTargetAtTime(safeHigh, now, tau);
    midLp2.frequency.setTargetAtTime(safeHigh, now, tau);
    high1.frequency.setTargetAtTime(safeHigh, now, tau);
    high2.frequency.setTargetAtTime(safeHigh, now, tau);
  };

  setFrequencies(lowHz, highHz, 0.005);

  const dispose = () => {
    input.disconnect();
    low1.disconnect();
    low2.disconnect();
    midHp1.disconnect();
    midHp2.disconnect();
    midLp1.disconnect();
    midLp2.disconnect();
    high1.disconnect();
    high2.disconnect();
  };

  return {
    input,
    lowOut: low2,
    midOut: midLp2,
    highOut: high2,
    setFrequencies,
    dispose,
  };
}
