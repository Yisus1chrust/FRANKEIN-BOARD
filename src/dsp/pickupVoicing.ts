export interface PickupCurveSpec {
  hpfHz: number;
  peakHz: number;
  peakQ: number;
  peakGainDb: number;
  highShelfHz: number;
  highShelfDb: number;
  outputTrimDb: number;
}

/**
 * Impedance-matched RLC pickup & microphone voicing profiles for all 15 input models.
 */
export const PICKUP_VOICING_CURVES: Record<string, PickupCurveSpec> = {
  pickup_strat_sc: { hpfHz: 82, peakHz: 3800, peakQ: 2.1, peakGainDb: 4.5, highShelfHz: 6200, highShelfDb: -3.5, outputTrimDb: 0 },
  pickup_tele_twang: { hpfHz: 95, peakHz: 2950, peakQ: 2.4, peakGainDb: 5.5, highShelfHz: 5500, highShelfDb: 1.5, outputTrimDb: 1.0 },
  pickup_paf_hb: { hpfHz: 65, peakHz: 2250, peakQ: 1.4, peakGainDb: 3.8, highShelfHz: 4400, highShelfDb: -5.0, outputTrimDb: 2.4 },
  pickup_p90: { hpfHz: 70, peakHz: 1450, peakQ: 1.6, peakGainDb: 5.0, highShelfHz: 4800, highShelfDb: -2.5, outputTrimDb: 2.0 },
  pickup_lipstick: { hpfHz: 105, peakHz: 4500, peakQ: 2.2, peakGainDb: 5.2, highShelfHz: 7500, highShelfDb: 1.0, outputTrimDb: -1.0 },
  pickup_filtertron: { hpfHz: 85, peakHz: 3300, peakQ: 1.8, peakGainDb: 4.2, highShelfHz: 6000, highShelfDb: 0.5, outputTrimDb: 1.0 },
  pickup_active_hb: { hpfHz: 58, peakHz: 2600, peakQ: 1.2, peakGainDb: 3.0, highShelfHz: 6800, highShelfDb: 2.2, outputTrimDb: 4.2 },
  pickup_jazz_bass: { hpfHz: 35, peakHz: 1750, peakQ: 1.5, peakGainDb: 3.6, highShelfHz: 4200, highShelfDb: -2.0, outputTrimDb: 1.2 },
  pickup_pbass_split: { hpfHz: 32, peakHz: 680, peakQ: 1.3, peakGainDb: 4.4, highShelfHz: 2600, highShelfDb: -5.5, outputTrimDb: 2.5 },
  pickup_rick_bass: { hpfHz: 38, peakHz: 1250, peakQ: 2.0, peakGainDb: 5.2, highShelfHz: 4600, highShelfDb: 1.2, outputTrimDb: 1.8 },
  pickup_acoustic_piezo: { hpfHz: 90, peakHz: 220, peakQ: 1.5, peakGainDb: 3.5, highShelfHz: 7200, highShelfDb: 3.0, outputTrimDb: 0.5 },
  pickup_vocal_dynamic: { hpfHz: 80, peakHz: 4100, peakQ: 1.3, peakGainDb: 3.4, highShelfHz: 8500, highShelfDb: -2.0, outputTrimDb: 1.5 },
  pickup_vocal_condenser: { hpfHz: 55, peakHz: 3200, peakQ: 1.0, peakGainDb: 1.8, highShelfHz: 10000, highShelfDb: 4.2, outputTrimDb: 2.0 },
  pickup_resonator: { hpfHz: 130, peakHz: 1600, peakQ: 2.8, peakGainDb: 6.2, highShelfHz: 4500, highShelfDb: -4.0, outputTrimDb: 0.8 },
  pickup_ribbon_mic: { hpfHz: 48, peakHz: 280, peakQ: 1.0, peakGainDb: 3.2, highShelfHz: 5200, highShelfDb: -6.0, outputTrimDb: 1.4 },
};

export interface PickupVoicingNode {
  input: BiquadFilterNode;
  output: GainNode;
  update: (
    pickupModelId: string,
    impedanceNorm: number,
    resonanceNorm: number,
    smoothingSec: number,
  ) => void;
  dispose: () => void;
}

export function createPickupVoicingNode(ctx: AudioContext): PickupVoicingNode {
  const hpf = ctx.createBiquadFilter();
  const peak = ctx.createBiquadFilter();
  const shelf = ctx.createBiquadFilter();
  const output = ctx.createGain();

  hpf.type = 'highpass';
  hpf.Q.value = 0.7071;
  peak.type = 'peaking';
  shelf.type = 'highshelf';

  hpf.connect(peak);
  peak.connect(shelf);
  shelf.connect(output);

  const update = (
    pickupModelId: string,
    impedanceNorm: number,
    resonanceNorm: number,
    smoothingSec: number,
  ) => {
    const spec =
      PICKUP_VOICING_CURVES[pickupModelId] ?? PICKUP_VOICING_CURVES.pickup_paf_hb;
    const now = ctx.currentTime;
    const tau = Math.max(0.005, smoothingSec);

    // Impedance shifts resonant frequency & treble damping authentically
    const freqScale = 0.72 + impedanceNorm * 0.56;
    const qScale = 0.65 + resonanceNorm * 0.9;
    const gainOffset = (resonanceNorm - 0.5) * 4.0;

    hpf.frequency.setTargetAtTime(spec.hpfHz, now, tau);
    peak.frequency.setTargetAtTime(
      Math.max(120, Math.min(10000, spec.peakHz * freqScale)),
      now,
      tau,
    );
    peak.Q.setTargetAtTime(Math.max(0.5, spec.peakQ * qScale), now, tau);
    peak.gain.setTargetAtTime(spec.peakGainDb + gainOffset, now, tau);
    shelf.frequency.setTargetAtTime(spec.highShelfHz, now, tau);
    shelf.gain.setTargetAtTime(
      spec.highShelfDb + (impedanceNorm - 0.5) * 3.5,
      now,
      tau,
    );
    const linearGain = Math.pow(10, spec.outputTrimDb / 20);
    output.gain.setTargetAtTime(linearGain, now, tau);
  };

  const dispose = () => {
    hpf.disconnect();
    peak.disconnect();
    shelf.disconnect();
    output.disconnect();
  };

  return { input: hpf, output, update, dispose };
}
