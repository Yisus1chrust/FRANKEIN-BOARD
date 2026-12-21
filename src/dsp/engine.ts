import { CATALOG_BY_ID } from './catalog';
import { evaluateRigCpuLoad } from './cpuBudget';
import { BrickwallLimiter, createBrickwallLimiter } from './limiter';
import {
  getWaveshaperCurve,
  oversamplingToWebAudio,
  SaturationCurveType,
} from './oversampler';
import { PICKUP_VOICING_CURVES } from './pickupVoicing';
import {
  ChainUnitInstance,
  CustomPedalDefinition,
  FrankeinBoardPreset,
  OversamplingMode,
} from '../state/presetSchema';

export type AudioSourceMode = 'off' | 'guitar' | 'bass' | 'vocal' | 'mic';

export interface EngineTelemetry {
  vuDb: number;
  peakLinear: number;
  cpuPercent: number;
  cpuWarning: boolean;
  effectiveOversampling: OversamplingMode;
  autoShedActive: boolean;
  latencyMs: number;
  limiterGrDb: number;
  audioRunning: boolean;
  sourceMode: AudioSourceMode;
}

interface BuiltUnitNode {
  input: GainNode;
  output: GainNode;
  cleanup: () => void;
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function createReverbImpulse(
  ctx: AudioContext,
  seconds: number,
  decay: number,
  bright: number,
): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.max(1024, Math.floor(rate * Math.max(0.25, Math.min(3.4, seconds))));
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    const alpha = 0.15 + bright * 0.72;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay);
      const white = Math.random() * 2 - 1;
      lp = lp + alpha * (white - lp);
      data[i] = lp * env * 0.65;
    }
  }
  return impulse;
}

function tempoDelaySeconds(bpm: number, primaryNorm: number, mode: 0 | 1 | 2): number {
  const beatSec = 60 / Math.max(40, Math.min(240, bpm));
  const subdivMultipliers = [0.5, 0.75, 1.0];
  const base = beatSec * (subdivMultipliers[mode] ?? 0.75);
  return Math.max(0.035, Math.min(1.4, base * (0.45 + primaryNorm * 1.1)));
}

function tempoLfoHz(bpm: number, rateNorm: number, synced: boolean): number {
  if (!synced) return 0.4 + rateNorm * 12.6;
  const beatHz = Math.max(40, Math.min(240, bpm)) / 60;
  const divisions = [0.25, 0.5, 1, 2, 3, 4];
  const idx = Math.min(divisions.length - 1, Math.floor(rateNorm * divisions.length));
  return beatHz * divisions[idx];
}

function buildCustomPedalSubchain(
  ctx: AudioContext,
  def: CustomPedalDefinition,
  unit: ChainUnitInstance,
  oversampling: OversamplingMode,
  bpm: number,
): BuiltUnitNode {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const dryGain = ctx.createGain();
  const wetGain = ctx.createGain();
  const disposables: AudioNode[] = [input, output, dryGain, wetGain];
  const oscToStop: OscillatorNode[] = [];

  input.connect(dryGain);
  dryGain.connect(output);

  const activeKnobs = def.assignedKnobs
    .filter((k): k is NonNullable<typeof k> => Boolean(k))
    .map((k) => ({
      ...k,
      value:
        unit.customParamValues && typeof unit.customParamValues[k.id] === 'number'
          ? unit.customParamValues[k.id]
          : k.value,
    }));
  const activeSwitches = def.assignedSwitches
    .filter((s): s is NonNullable<typeof s> => Boolean(s))
    .map((s) => ({
      ...s,
      activeIndex:
        unit.customSwitchValues && typeof unit.customSwitchValues[s.id] === 'number'
          ? unit.customSwitchValues[s.id]
          : s.activeIndex,
    }));

  if (!def.engaged || (activeKnobs.length === 0 && activeSwitches.length === 0)) {
    dryGain.gain.value = 1;
    wetGain.gain.value = 0;
    return {
      input,
      output,
      cleanup: () => {
        disposables.forEach((n) => {
          try {
            n.disconnect();
          } catch {
            // ignore
          }
        });
      },
    };
  }

  let prev: AudioNode = input;

  const clipSwitch = activeSwitches.find(
    (s) =>
      s.label.toLowerCase().includes('clip') ||
      s.label.toLowerCase().includes('bias') ||
      s.label.toLowerCase().includes('valve'),
  );
  const clipCurves: SaturationCurveType[] = ['silicon', 'germanium', 'clean'];
  const activeCurve: SaturationCurveType = clipSwitch
    ? clipCurves[clipSwitch.activeIndex] ?? 'tube'
    : 'tube';

  for (const knob of activeKnobs) {
    const src = CATALOG_BY_ID[knob.sourceModelId];
    const arch = src?.archetype ?? 'drive';

    if (arch === 'drive' || arch === 'fuzz' || arch === 'tube' || arch === 'amp' || arch === 'misc') {
      const pre = ctx.createGain();
      pre.gain.value = 1 + knob.value * 3.4;
      const shaper = ctx.createWaveShaper();
      shaper.oversample = oversamplingToWebAudio(oversampling);
      shaper.curve = getWaveshaperCurve(
        arch === 'tube' || arch === 'amp' || arch === 'misc' ? 'tube' : activeCurve,
        knob.value,
      );
      const dc = ctx.createBiquadFilter();
      dc.type = 'highpass';
      dc.frequency.value = 20;
      prev.connect(pre);
      pre.connect(shaper);
      shaper.connect(dc);
      prev = dc;
      disposables.push(pre, shaper, dc);
    } else if (arch === 'cabinet' || arch === 'filter' || arch === 'eq' || arch === 'vocal') {
      const f = ctx.createBiquadFilter();
      f.type = arch === 'cabinet' ? 'lowpass' : 'peaking';
      f.frequency.value = arch === 'cabinet' ? 1800 + knob.value * 3600 : 320 + knob.value * 3800;
      f.Q.value = arch === 'cabinet' ? 0.9 : 1.4;
      f.gain.value = (knob.value - 0.45) * 12;
      prev.connect(f);
      prev = f;
      disposables.push(f);
    } else if (arch === 'delay') {
      const sum = ctx.createGain();
      const dly = ctx.createDelay(1.5);
      dly.delayTime.value =
        knob.lfoSync === 'sync'
          ? tempoDelaySeconds(bpm, knob.value, 1)
          : 0.08 + knob.value * 0.5;
      const fb = ctx.createGain();
      fb.gain.value = 0.22 + knob.depth * 0.35;
      const tap = ctx.createGain();
      tap.gain.value = 0.25 + knob.depth * 0.38;
      prev.connect(sum);
      prev.connect(dly);
      dly.connect(fb);
      fb.connect(dly);
      dly.connect(tap);
      tap.connect(sum);
      prev = sum;
      disposables.push(sum, dly, fb, tap);
    } else if (arch === 'tremolo' || arch === 'modulation') {
      const amp = ctx.createGain();
      amp.gain.value = 1;
      const lfo = ctx.createOscillator();
      const lfoAmp = ctx.createGain();
      lfo.type = knob.waveform;
      lfo.frequency.value = tempoLfoHz(bpm, knob.value, knob.lfoSync === 'sync');
      lfoAmp.gain.value = knob.depth * 0.32;
      lfo.connect(lfoAmp);
      lfoAmp.connect(amp.gain);
      lfo.start();
      prev.connect(amp);
      prev = amp;
      oscToStop.push(lfo);
      disposables.push(amp, lfo, lfoAmp);
    } else {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -32 + (1 - knob.value) * 20;
      comp.ratio.value = 3 + knob.depth * 7;
      prev.connect(comp);
      prev = comp;
      disposables.push(comp);
    }
  }

  prev.connect(wetGain);
  wetGain.connect(output);
  dryGain.gain.value = 1 - unit.params.mix;
  wetGain.gain.value = unit.params.mix * (0.45 + unit.params.level * 0.9);

  return {
    input,
    output,
    cleanup: () => {
      oscToStop.forEach((o) => {
        try {
          o.stop();
        } catch {
          // ignore
        }
      });
      disposables.forEach((n) => {
        try {
          n.disconnect();
        } catch {
          // ignore
        }
      });
    },
  };
}

function buildUnitDspNode(
  ctx: AudioContext,
  unit: ChainUnitInstance,
  oversampling: OversamplingMode,
  bpm: number,
  customPedalMap: Record<string, CustomPedalDefinition>,
): BuiltUnitNode {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const dryGain = ctx.createGain();
  const wetGain = ctx.createGain();
  const disposables: AudioNode[] = [input, output, dryGain, wetGain];
  const oscToStop: OscillatorNode[] = [];

  input.connect(dryGain);
  dryGain.connect(output);

  if (unit.bypassed) {
    dryGain.gain.value = 1;
    wetGain.gain.value = 0;
    return {
      input,
      output,
      cleanup: () => {
        disposables.forEach((n) => {
          try {
            n.disconnect();
          } catch {
            // ignore
          }
        });
      },
    };
  }

  if (unit.modelId.startsWith('custom:')) {
    const def = customPedalMap[unit.modelId.slice('custom:'.length)];
    if (def) {
      return buildCustomPedalSubchain(ctx, def, unit, oversampling, bpm);
    }
  }

  const model = CATALOG_BY_ID[unit.modelId];
  const arch = model?.archetype ?? 'drive';
  const { primary, tone, level, mix, mode } = unit.params;

  dryGain.gain.value = 1 - mix;
  wetGain.gain.value = mix * (0.45 + level * 0.9);

  if (arch === 'pickup') {
    const spec = PICKUP_VOICING_CURVES[unit.modelId] ?? PICKUP_VOICING_CURVES.pickup_paf_hb;
    const hpf = ctx.createBiquadFilter();
    const peak = ctx.createBiquadFilter();
    const shelf = ctx.createBiquadFilter();
    const hiCut = ctx.createBiquadFilter();
    const trim = ctx.createGain();
    const loadingNorm = Math.max(0, Math.min(1, primary));
    const resonanceNorm = Math.max(0, Math.min(1, tone));

    hpf.type = 'highpass';
    hpf.frequency.value = spec.hpfHz;
    peak.type = 'peaking';
    peak.frequency.value = Math.max(120, Math.min(10000, spec.peakHz * (0.72 + loadingNorm * 0.56)));
    peak.Q.value = Math.max(0.5, spec.peakQ * (0.65 + resonanceNorm * 0.9));
    peak.gain.value = spec.peakGainDb + (resonanceNorm - 0.5) * 4;
    shelf.type = 'highshelf';
    shelf.frequency.value = spec.highShelfHz;
    shelf.gain.value = spec.highShelfDb + (loadingNorm - 0.5) * 3.5;
    hiCut.type = 'lowpass';
    hiCut.frequency.value = Math.max(1800, Math.min(18000, spec.highShelfHz * (0.8 + loadingNorm * 0.45)));
    hiCut.Q.value = 0.707 + resonanceNorm * 0.55;
    trim.gain.value = Math.pow(10, (spec.outputTrimDb + (mode - 1) * 0.6) / 20);

    input.connect(hpf);
    hpf.connect(peak);
    peak.connect(shelf);
    shelf.connect(hiCut);
    hiCut.connect(trim);
    trim.connect(wetGain);
    wetGain.connect(output);
    disposables.push(hpf, peak, shelf, hiCut, trim);
  } else if (arch === 'tube' || arch === 'amp') {
    const id = unit.modelId;
    const isBassAmp = id.includes('svt') || id.includes('b15');
    const isTwin = id.includes('twin');
    const isAc30 = id.includes('ac30');
    const isRect = id.includes('rect');
    const isJcm = id.includes('jcm800') || id.includes('brit_800');

    const pre = ctx.createGain();
    const gainScale = isTwin ? 2.1 : isRect ? 5.8 : isJcm ? 4.8 : isBassAmp ? 3.1 : arch === 'amp' ? 4.2 : 2.8;
    pre.gain.value = 1 + primary * gainScale;

    const shaper = ctx.createWaveShaper();
    shaper.oversample = oversamplingToWebAudio(oversampling);
    shaper.curve = getWaveshaperCurve(isRect ? 'silicon' : 'tube', primary);

    const dc = ctx.createBiquadFilter();
    dc.type = 'highpass';
    dc.frequency.value = isBassAmp ? 28 : isRect ? 75 : 20;

    const mid = ctx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = isBassAmp
      ? mode === 1 ? 85 : 800
      : isTwin
        ? 550
        : isAc30
          ? 2400
          : isJcm
            ? 1550
            : isRect
              ? 650
              : mode === 2
                ? 1850
                : mode === 1
                  ? 1150
                  : 750;
    mid.Q.value = isTwin || isRect ? 0.9 : 1.25;
    mid.gain.value = isTwin
      ? -3.5 + (tone - 0.5) * 6
      : isRect
        ? -2.8 + (tone - 0.45) * 8
        : isAc30
          ? 2.2 + (tone - 0.45) * 7
          : (tone - 0.45) * 9;

    const presence = ctx.createBiquadFilter();
    presence.type = 'highshelf';
    presence.frequency.value = isBassAmp ? 2600 : isAc30 ? 3800 : 3200;
    presence.gain.value = (tone - 0.48) * (isTwin || isAc30 ? 7.5 : 6);

    input.connect(pre);
    pre.connect(shaper);
    shaper.connect(dc);
    dc.connect(mid);
    mid.connect(presence);
    presence.connect(wetGain);
    wetGain.connect(output);
    disposables.push(pre, shaper, dc, mid, presence);
  } else if (arch === 'cabinet') {
    const id = unit.modelId;
    const isBassCab = id.includes('8x10') || id.includes('4x10');
    const is4x10 = id.includes('4x10');
    const isV30 = id.includes('v30');
    const isAlnico = id.includes('alnico');
    const isOpen1x12 = id.includes('open_back') || id.includes('1x12');

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = isBassCab ? (is4x10 ? 48 : 40) : isOpen1x12 ? 92 : 76;

    const thump = ctx.createBiquadFilter();
    thump.type = 'peaking';
    thump.frequency.value = isBassCab ? (is4x10 ? 105 : 82) : isV30 ? 2400 : isAlnico ? 3050 : 118;
    thump.Q.value = isV30 || isAlnico ? 1.35 : 1.6;
    thump.gain.value = isV30 ? 2.2 + tone * 4.2 : isAlnico ? 1.8 + tone * 3.8 : 2.5 + tone * 3.5;

    const coneLp1 = ctx.createBiquadFilter();
    const coneLp2 = ctx.createBiquadFilter();
    coneLp1.type = 'lowpass';
    coneLp2.type = 'lowpass';
    const baseCut = isBassCab ? (is4x10 ? 3100 : 2100) : isAlnico ? 4100 : isOpen1x12 ? 3900 : 3400;
    const cutoff = baseCut + primary * 2400;
    coneLp1.frequency.value = cutoff;
    coneLp2.frequency.value = cutoff;
    coneLp1.Q.value = 0.85;
    coneLp2.Q.value = 0.85;

    input.connect(hp);
    hp.connect(thump);
    thump.connect(coneLp1);
    coneLp1.connect(coneLp2);
    coneLp2.connect(wetGain);
    wetGain.connect(output);
    disposables.push(hp, thump, coneLp1, coneLp2);
  } else if (arch === 'vocal') {
    const isLoFi = unit.modelId.includes('megaphone') || unit.modelId.includes('radio');
    if (isLoFi) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 950 + tone * 1400;
      bp.Q.value = 1.8;
      const shaper = ctx.createWaveShaper();
      shaper.oversample = oversamplingToWebAudio(oversampling);
      shaper.curve = getWaveshaperCurve('silicon', primary * 0.75);
      input.connect(bp);
      bp.connect(shaper);
      shaper.connect(wetGain);
      wetGain.connect(output);
      disposables.push(bp, shaper);
    } else {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 85;
      const air = ctx.createBiquadFilter();
      air.type = 'highshelf';
      air.frequency.value = 6500;
      air.gain.value = (tone - 0.35) * 9;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -28 + (1 - primary) * 18;
      comp.ratio.value = 3.5;
      input.connect(hp);
      hp.connect(comp);
      comp.connect(air);
      air.connect(wetGain);
      wetGain.connect(output);
      disposables.push(hp, comp, air);
    }
  } else if (arch === 'drive' || arch === 'fuzz') {
    const clipMap: SaturationCurveType[] = ['silicon', 'germanium', 'clean'];
    const clipMode = arch === 'fuzz' && mode === 0 ? 'germanium' : clipMap[mode] ?? 'silicon';
    const pre = ctx.createGain();
    pre.gain.value = 1 + primary * (arch === 'fuzz' ? 5.5 : 3.2);
    const shaper = ctx.createWaveShaper();
    shaper.oversample = oversamplingToWebAudio(oversampling);
    shaper.curve = getWaveshaperCurve(clipMode, primary);
    const dc = ctx.createBiquadFilter();
    dc.type = 'highpass';
    dc.frequency.value = 20;
    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.value = 700 + tone * 5800;
    toneFilter.Q.value = arch === 'fuzz' ? 1.4 : 0.85;

    input.connect(pre);
    pre.connect(shaper);
    shaper.connect(dc);
    dc.connect(toneFilter);
    toneFilter.connect(wetGain);
    wetGain.connect(output);
    disposables.push(pre, shaper, dc, toneFilter);
  } else if (arch === 'compressor' || arch === 'gate') {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = arch === 'gate' ? -45 + primary * 30 : -36 + (1 - primary) * 24;
    comp.ratio.value = arch === 'gate' ? 12 : 2 + primary * 10;
    comp.attack.value = 0.003 + tone * 0.04;
    comp.release.value = 0.08 + (1 - tone) * 0.25;
    input.connect(comp);
    comp.connect(wetGain);
    wetGain.connect(output);
    disposables.push(comp);
  } else if (arch === 'tremolo') {
    const amp = ctx.createGain();
    amp.gain.value = 1 - tone * 0.35;
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const waves: OscillatorType[] = ['sine', 'triangle', 'square'];
    lfo.type = waves[mode] ?? 'sine';
    lfo.frequency.value = tempoLfoHz(bpm, primary, true);
    lfoGain.gain.value = tone * 0.42;
    lfo.connect(lfoGain);
    lfoGain.connect(amp.gain);
    lfo.start();
    input.connect(amp);
    amp.connect(wetGain);
    wetGain.connect(output);
    oscToStop.push(lfo);
    disposables.push(amp, lfo, lfoGain);
  } else if (arch === 'modulation') {
    const delay = ctx.createDelay(0.08);
    delay.delayTime.value = 0.008 + primary * 0.012;
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const waves: OscillatorType[] = ['sine', 'triangle', 'square'];
    lfo.type = waves[mode] ?? 'sine';
    lfo.frequency.value = tempoLfoHz(bpm, primary, true) * 0.5;
    lfoGain.gain.value = 0.0015 + tone * 0.0055;
    const fb = ctx.createGain();
    fb.gain.value = Math.min(0.65, level * 0.42);
    const antiAlias = ctx.createBiquadFilter();
    antiAlias.type = 'lowpass';
    antiAlias.frequency.value = oversampling === 'hq4x' ? 16500 : 11800;
    antiAlias.Q.value = 0.707;
    lfo.connect(lfoGain);
    lfoGain.connect(delay.delayTime);
    lfo.start();
    input.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(antiAlias);
    antiAlias.connect(wetGain);
    wetGain.connect(output);
    oscToStop.push(lfo);
    disposables.push(delay, lfo, lfoGain, fb, antiAlias);
  } else if (arch === 'delay') {
    const delay = ctx.createDelay(1.6);
    delay.delayTime.value = tempoDelaySeconds(bpm, primary, mode);
    const fb = ctx.createGain();
    fb.gain.value = Math.min(0.76, level * 0.72);
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 900 + tone * 5500;
    input.connect(delay);
    delay.connect(damp);
    damp.connect(fb);
    fb.connect(delay);
    damp.connect(wetGain);
    wetGain.connect(output);
    disposables.push(delay, fb, damp);
  } else if (arch === 'reverb') {
    const convolver = ctx.createConvolver();
    convolver.buffer = createReverbImpulse(ctx, 0.7 + primary * 1.8, 1.8 + level * 1.8, tone);
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 1400 + tone * 6500;
    input.connect(convolver);
    convolver.connect(damp);
    damp.connect(wetGain);
    wetGain.connect(output);
    disposables.push(convolver, damp);
  } else if (arch === 'filter' || arch === 'eq') {
    const filter = ctx.createBiquadFilter();
    const types: BiquadFilterType[] = ['lowpass', 'bandpass', 'peaking'];
    filter.type = arch === 'eq' ? 'peaking' : types[mode] ?? 'bandpass';
    filter.frequency.value = 220 + primary * 3600;
    filter.Q.value = 0.8 + tone * 6.5;
    filter.gain.value = (primary - 0.5) * 14;
    input.connect(filter);
    filter.connect(wetGain);
    wetGain.connect(output);
    disposables.push(filter);
  } else if (arch === 'misc') {
    if (unit.modelId === 'misc_input_transformer') {
      const lowIron = ctx.createBiquadFilter();
      lowIron.type = 'lowshelf';
      lowIron.frequency.value = mode === 2 ? 95 : mode === 1 ? 130 : 115;
      lowIron.gain.value = 1.5 + primary * 5.5;
      const shaper = ctx.createWaveShaper();
      shaper.oversample = oversamplingToWebAudio(oversampling);
      shaper.curve = getWaveshaperCurve('tube', 0.25 + primary * 0.65);
      const hfRoll = ctx.createBiquadFilter();
      hfRoll.type = 'lowpass';
      hfRoll.frequency.value = 5800 + tone * 11000;
      input.connect(lowIron);
      lowIron.connect(shaper);
      shaper.connect(hfRoll);
      hfRoll.connect(wetGain);
      wetGain.connect(output);
      disposables.push(lowIron, shaper, hfRoll);
    } else if (unit.modelId === 'misc_power_sag') {
      const sagComp = ctx.createDynamicsCompressor();
      sagComp.threshold.value = -36 + primary * 24;
      sagComp.ratio.value = 4 + tone * 10;
      sagComp.attack.value = 0.008 + tone * 0.035;
      sagComp.release.value = 0.09 + (1 - primary) * 0.22;
      const starved = ctx.createWaveShaper();
      starved.oversample = oversamplingToWebAudio(oversampling);
      starved.curve = getWaveshaperCurve(mode === 1 ? 'germanium' : 'tube', 1 - primary * 0.75);
      input.connect(sagComp);
      sagComp.connect(starved);
      starved.connect(wetGain);
      wetGain.connect(output);
      disposables.push(sagComp, starved);
    } else if (unit.modelId === 'misc_capacitor_mod') {
      const couplingHp = ctx.createBiquadFilter();
      couplingHp.type = 'highpass';
      couplingHp.frequency.value = 28 + (1 - primary) * 190;
      const midVoice = ctx.createBiquadFilter();
      midVoice.type = 'peaking';
      midVoice.frequency.value = mode === 2 ? 2900 : mode === 1 ? 1450 : 680;
      midVoice.Q.value = 1.1;
      midVoice.gain.value = (tone - 0.5) * 9.5;
      input.connect(couplingHp);
      couplingHp.connect(midVoice);
      midVoice.connect(wetGain);
      wetGain.connect(output);
      disposables.push(couplingHp, midVoice);
    } else if (unit.modelId === 'misc_ground_hum') {
      const notch1 = ctx.createBiquadFilter();
      notch1.type = 'notch';
      notch1.frequency.value = mode === 1 ? 50 : 60;
      notch1.Q.value = 4 + primary * 16;
      const notch2 = ctx.createBiquadFilter();
      notch2.type = 'notch';
      notch2.frequency.value = mode === 1 ? 100 : 120;
      notch2.Q.value = 5 + primary * 14;
      const subHpf = ctx.createBiquadFilter();
      subHpf.type = 'highpass';
      subHpf.frequency.value = 24 + tone * 65;
      input.connect(notch1);
      notch1.connect(notch2);
      notch2.connect(subHpf);
      subHpf.connect(wetGain);
      wetGain.connect(output);
      disposables.push(notch1, notch2, subHpf);
    } else if (unit.modelId === 'misc_stereo_matrix') {
      const splitter = ctx.createChannelSplitter(2);
      const merger = ctx.createChannelMerger(2);
      const lGain = ctx.createGain();
      const rGain = ctx.createGain();
      const rDelay = ctx.createDelay(0.05);
      lGain.gain.value = 1;
      rGain.gain.value = mode === 1 ? -1 : 1;
      rDelay.delayTime.value = mode === 2 ? 0.004 + primary * 0.018 : primary * 0.006;
      const sideShelf = ctx.createBiquadFilter();
      sideShelf.type = 'highshelf';
      sideShelf.frequency.value = 1800;
      sideShelf.gain.value = (tone - 0.5) * 6;
      input.connect(splitter);
      splitter.connect(lGain, 0);
      splitter.connect(rDelay, 1);
      rDelay.connect(rGain);
      lGain.connect(merger, 0, 0);
      rGain.connect(merger, 0, 1);
      merger.connect(sideShelf);
      sideShelf.connect(wetGain);
      wetGain.connect(output);
      disposables.push(splitter, merger, lGain, rGain, rDelay, sideShelf);
    } else {
      // misc_vacuum_tube_stage
      const pre = ctx.createGain();
      pre.gain.value = 1 + primary * 3.1;
      const shaper = ctx.createWaveShaper();
      shaper.oversample = oversamplingToWebAudio(oversampling);
      shaper.curve = getWaveshaperCurve('tube', 0.25 + primary * 0.7);
      const warmth = ctx.createBiquadFilter();
      warmth.type = 'lowshelf';
      warmth.frequency.value = mode === 2 ? 320 : 210;
      warmth.gain.value = (tone - 0.4) * 6.5;
      const dc = ctx.createBiquadFilter();
      dc.type = 'highpass';
      dc.frequency.value = 20;
      input.connect(pre);
      pre.connect(shaper);
      shaper.connect(warmth);
      warmth.connect(dc);
      dc.connect(wetGain);
      wetGain.connect(output);
      disposables.push(pre, shaper, warmth, dc);
    }
  } else {
    const subShaper = ctx.createWaveShaper();
    subShaper.oversample = oversamplingToWebAudio(oversampling);
    subShaper.curve = getWaveshaperCurve('germanium', 0.5 + primary * 0.5);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 280 + tone * 1400;
    input.connect(subShaper);
    subShaper.connect(lp);
    lp.connect(wetGain);
    wetGain.connect(output);
    disposables.push(subShaper, lp);
  }

  return {
    input,
    output,
    cleanup: () => {
      oscToStop.forEach((o) => {
        try {
          o.stop();
        } catch {
          // ignore
        }
      });
      disposables.forEach((n) => {
        try {
          n.disconnect();
        } catch {
          // ignore
        }
      });
    },
  };
}

export class FrankeinAudioEngine {
  private ctx: AudioContext | null = null;
  private sourceBus: GainNode | null = null;
  private inputGainNode: GainNode | null = null;
  private balancePanner: StereoPannerNode | null = null;
  private dcBlockFilter: BiquadFilterNode | null = null;
  private dcBlockBypassGain: GainNode | null = null;
  private dcBlockActiveGain: GainNode | null = null;
  private preChainBus: GainNode | null = null;
  private dryMasterGain: GainNode | null = null;
  private wetMasterGain: GainNode | null = null;
  private chainInput: GainNode | null = null;
  private chainOutput: GainNode | null = null;
  private chainRebuildGain: GainNode | null = null;
  private preOutputBus: GainNode | null = null;
  private monoBelowBypassGain: GainNode | null = null;
  private monoBelowActiveGain: GainNode | null = null;
  private monoLowFilter: BiquadFilterNode | null = null;
  private monoHighFilter: BiquadFilterNode | null = null;
  private outputTrimNode: GainNode | null = null;
  private limiter: BrickwallLimiter | null = null;
  private analyser: AnalyserNode | null = null;

  private unitNodes: BuiltUnitNode[] = [];
  private chainSignature = '';

  private sourceMode: AudioSourceMode = 'off';
  private synthTimer: number | null = null;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private riffStep = 0;

  private lastPreset: FrankeinBoardPreset | null = null;
  private lastCustomMap: Record<string, CustomPedalDefinition> = {};
  private timeData = new Float32Array(256);
  private smoothedVuDb = -24;
  private lastCpuState = {
    cpuPercent: 24,
    warning: false,
    effectiveOversampling: 'hq4x' as OversamplingMode,
    autoShedActive: false,
  };

  public async ensureStarted(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.initGraph(this.ctx);
      if (this.lastPreset) {
        this.applyRigState(this.lastPreset, this.lastCustomMap, 0.015);
      }
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  private initGraph(ctx: AudioContext): void {
    this.sourceBus = ctx.createGain();
    this.inputGainNode = ctx.createGain();
    this.balancePanner = ctx.createStereoPanner();
    this.dcBlockFilter = ctx.createBiquadFilter();
    this.dcBlockFilter.type = 'highpass';
    this.dcBlockFilter.frequency.value = 20;
    this.dcBlockFilter.Q.value = 0.7071;
    this.dcBlockBypassGain = ctx.createGain();
    this.dcBlockActiveGain = ctx.createGain();
    this.dcBlockBypassGain.gain.value = 0;
    this.dcBlockActiveGain.gain.value = 1;

    this.preChainBus = ctx.createGain();
    this.dryMasterGain = ctx.createGain();
    this.wetMasterGain = ctx.createGain();
    this.chainInput = ctx.createGain();
    this.chainOutput = ctx.createGain();
    this.chainRebuildGain = ctx.createGain();
    this.chainRebuildGain.gain.value = 1;
    this.preOutputBus = ctx.createGain();

    // Mono-Below low-end guard stage (mono-summed lowpass + stereo highpass)
    this.monoBelowBypassGain = ctx.createGain();
    this.monoBelowActiveGain = ctx.createGain();
    this.monoBelowBypassGain.gain.value = 1;
    this.monoBelowActiveGain.gain.value = 0;

    this.monoLowFilter = ctx.createBiquadFilter();
    this.monoLowFilter.type = 'lowpass';
    this.monoLowFilter.frequency.value = 120;
    const monoSum = ctx.createGain();
    monoSum.channelCount = 1;
    monoSum.channelCountMode = 'explicit';
    monoSum.channelInterpretation = 'speakers';

    this.monoHighFilter = ctx.createBiquadFilter();
    this.monoHighFilter.type = 'highpass';
    this.monoHighFilter.frequency.value = 120;

    this.outputTrimNode = ctx.createGain();
    this.limiter = createBrickwallLimiter(ctx, -0.5);

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.timeData = new Float32Array(this.analyser.fftSize);

    // Input -> Trim -> Balance -> Switchable DC Block -> PreChain
    this.sourceBus.connect(this.inputGainNode);
    this.inputGainNode.connect(this.balancePanner);
    this.balancePanner.connect(this.dcBlockBypassGain);
    this.dcBlockBypassGain.connect(this.preChainBus);
    this.balancePanner.connect(this.dcBlockFilter);
    this.dcBlockFilter.connect(this.dcBlockActiveGain);
    this.dcBlockActiveGain.connect(this.preChainBus);

    // Dry / Wet Parallel Split
    this.preChainBus.connect(this.dryMasterGain);
    this.dryMasterGain.connect(this.preOutputBus);

    this.preChainBus.connect(this.chainInput);
    this.chainInput.connect(this.chainOutput);
    this.chainOutput.connect(this.chainRebuildGain);
    this.chainRebuildGain.connect(this.wetMasterGain);
    this.wetMasterGain.connect(this.preOutputBus);

    // Mono-Below Guard Routing -> Output Trim -> Brickwall Limiter -> Analyser -> Dest
    this.preOutputBus.connect(this.monoBelowBypassGain);
    this.monoBelowBypassGain.connect(this.outputTrimNode);

    this.preOutputBus.connect(this.monoLowFilter);
    this.monoLowFilter.connect(monoSum);
    monoSum.connect(this.monoBelowActiveGain);

    this.preOutputBus.connect(this.monoHighFilter);
    this.monoHighFilter.connect(this.monoBelowActiveGain);
    this.monoBelowActiveGain.connect(this.outputTrimNode);

    this.outputTrimNode.connect(this.limiter.input);
    this.limiter.output.connect(this.analyser);
    this.analyser.connect(ctx.destination);
  }

  public applyRigState(
    preset: FrankeinBoardPreset,
    customPedalsById: Record<string, CustomPedalDefinition>,
    smoothingSec = 0.018,
  ): void {
    this.lastPreset = preset;
    this.lastCustomMap = customPedalsById;
    this.lastCpuState = evaluateRigCpuLoad(preset, customPedalsById);

    if (!this.ctx || !this.inputGainNode || !this.outputTrimNode || !this.limiter) {
      return;
    }

    const now = this.ctx.currentTime;
    const tau = Math.max(0.005, smoothingSec);

    this.inputGainNode.gain.setTargetAtTime(dbToLinear(preset.global.inputGainDb), now, tau);
    this.balancePanner?.pan.setTargetAtTime(
      Math.max(-1, Math.min(1, preset.global.lrBalance ?? 0)),
      now,
      tau,
    );

    const dcOn = preset.global.dcBlockEnabled !== false;
    this.dcBlockActiveGain?.gain.setTargetAtTime(dcOn ? 1 : 0, now, tau);
    this.dcBlockBypassGain?.gain.setTargetAtTime(dcOn ? 0 : 1, now, tau);

    const monoHz = preset.global.monoBelowHz ?? 0;
    const monoActive = monoHz > 0;
    if (monoActive && this.monoLowFilter && this.monoHighFilter) {
      this.monoLowFilter.frequency.setTargetAtTime(monoHz, now, tau);
      this.monoHighFilter.frequency.setTargetAtTime(monoHz, now, tau);
    }
    this.monoBelowActiveGain?.gain.setTargetAtTime(monoActive ? 1 : 0, now, tau);
    this.monoBelowBypassGain?.gain.setTargetAtTime(monoActive ? 0 : 1, now, tau);

    this.wetMasterGain?.gain.setTargetAtTime(preset.global.masterMix, now, tau);
    this.dryMasterGain?.gain.setTargetAtTime(1 - preset.global.masterMix, now, tau);
    this.outputTrimNode.gain.setTargetAtTime(dbToLinear(preset.global.outputTrimDb), now, tau);
    this.limiter.setEnabled(
      preset.global.limiterEnabled,
      preset.global.limiterCeilingDb,
      tau,
    );

    this.rebuildChainIfChanged(
      preset.chain,
      this.lastCpuState.effectiveOversampling,
      preset.global.bpm,
    );
  }

  private rebuildChainIfChanged(
    chain: ChainUnitInstance[],
    oversampling: OversamplingMode,
    bpm: number,
  ): void {
    if (!this.ctx || !this.chainInput || !this.chainOutput || !this.chainRebuildGain) return;

    const customSig = Object.values(this.lastCustomMap)
      .map(
        (c) =>
          `${c.id}:${c.engaged}:${c.assignedKnobs
            .map((k) => (k ? `${k.id}-${k.value.toFixed(2)}-${k.depth.toFixed(2)}-${k.waveform}` : '_'))
            .join(',')}:${c.assignedSwitches
            .map((s) => (s ? `${s.id}-${s.activeIndex}` : '_'))
            .join(',')}`,
      )
      .join(';');

    const nextSig = `${oversampling}|${Math.round(bpm)}|${chain
      .map((u) => {
        const cp = u.customParamValues
          ? Object.entries(u.customParamValues)
              .map(([k, v]) => `${k}=${v.toFixed(2)}`)
              .join(',')
          : '';
        const cs = u.customSwitchValues
          ? Object.entries(u.customSwitchValues)
              .map(([k, v]) => `${k}=${v}`)
              .join(',')
          : '';
        return `${u.instanceId}:${u.modelId}:${u.bypassed}:${u.params.primary.toFixed(2)}:${u.params.tone.toFixed(2)}:${u.params.level.toFixed(2)}:${u.params.mix.toFixed(2)}:${u.params.mode}:${cp}:${cs}`;
      })
      .join('|')}|${customSig}`;

    if (this.chainSignature === nextSig) return;
    this.chainSignature = nextSig;

    const now = this.ctx.currentTime;
    this.chainRebuildGain.gain.cancelScheduledValues(now);
    this.chainRebuildGain.gain.setValueAtTime(this.chainRebuildGain.gain.value, now);
    this.chainRebuildGain.gain.linearRampToValueAtTime(0.001, now + 0.01);

    try {
      this.chainInput.disconnect();
    } catch {
      // ignore
    }
    this.unitNodes.forEach((n) => n.cleanup());
    this.unitNodes = [];

    let prev: AudioNode = this.chainInput;
    for (const unit of chain) {
      const node = buildUnitDspNode(
        this.ctx,
        unit,
        oversampling,
        bpm,
        this.lastCustomMap,
      );
      prev.connect(node.input);
      prev = node.output;
      this.unitNodes.push(node);
    }
    prev.connect(this.chainOutput);
    this.chainRebuildGain.gain.linearRampToValueAtTime(1.0, now + 0.028);
  }

  public async setSourceMode(mode: AudioSourceMode): Promise<{ ok: boolean; error?: string }> {
    this.stopSources();
    this.sourceMode = mode;

    if (mode === 'off') return { ok: true };

    const ctx = await this.ensureStarted();
    if (!this.sourceBus) return { ok: false, error: 'Audio engine not initialized.' };

    if (mode === 'mic') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
        this.micStream = stream;
        this.micSource = ctx.createMediaStreamSource(stream);
        this.micSource.connect(this.sourceBus);
        return { ok: true };
      } catch (err) {
        this.sourceMode = 'off';
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Microphone / instrument input permission denied.',
        };
      }
    }

    this.riffStep = 0;
    const scheduleNext = () => {
      if (!this.ctx || !this.sourceBus || this.sourceMode !== mode) return;
      const now = this.ctx.currentTime;
      const bpm = this.lastPreset?.global.bpm ?? 118;
      const beatMs = (60 / Math.max(40, Math.min(240, bpm))) * 1000;

      if (mode === 'guitar') {
        const riffFreqs = [164.81, 196.0, 220.0, 246.94, 220.0, 196.0, 146.83, 164.81];
        const root = riffFreqs[this.riffStep % riffFreqs.length];
        this.riffStep++;
        this.pluckGuitarString(this.ctx, this.sourceBus, root, now, 0.36);
        this.pluckGuitarString(this.ctx, this.sourceBus, root * 1.498, now + 0.015, 0.24);
      } else if (mode === 'bass') {
        const bassFreqs = [55.0, 55.0, 65.41, 73.42, 82.41, 73.42, 65.41, 49.0];
        const freq = bassFreqs[this.riffStep % bassFreqs.length];
        this.riffStep++;
        this.pluckBassNote(this.ctx, this.sourceBus, freq, now);
      } else if (mode === 'vocal') {
        const vocalNotes = [220.0, 261.63, 293.66, 246.94];
        const freq = vocalNotes[this.riffStep % vocalNotes.length];
        this.riffStep++;
        this.singVocalFormant(this.ctx, this.sourceBus, freq, now);
      }

      const nextDelay = mode === 'vocal' ? beatMs * 2 : beatMs;
      this.synthTimer = window.setTimeout(scheduleNext, Math.max(180, nextDelay));
    };

    scheduleNext();
    return { ok: true };
  }

  private pluckGuitarString(ctx: AudioContext, dest: AudioNode, freq: number, time: number, amp: number): void {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 2.002, time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3400, time);
    filter.frequency.exponentialRampToValueAtTime(520, time + 0.38);
    filter.Q.value = 1.6;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(amp, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.44);
    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(env);
    env.connect(dest);
    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + 0.46);
    osc2.stop(time + 0.46);
  }

  private pluckBassNote(ctx: AudioContext, dest: AudioNode, freq: number, time: number): void {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc1.type = 'triangle';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1100, time);
    lp.frequency.exponentialRampToValueAtTime(220, time + 0.32);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.42, time + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.38);
    osc1.connect(lp);
    osc2.connect(lp);
    lp.connect(env);
    env.connect(dest);
    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + 0.4);
    osc2.stop(time + 0.4);
  }

  private singVocalFormant(ctx: AudioContext, dest: AudioNode, freq: number, time: number): void {
    const osc = ctx.createOscillator();
    const f1 = ctx.createBiquadFilter();
    const f2 = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(720, time);
    f1.Q.value = 4.2;
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(1250, time);
    f2.Q.value = 5.0;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.32, time + 0.08);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.88);
    osc.connect(f1);
    osc.connect(f2);
    f1.connect(env);
    f2.connect(env);
    env.connect(dest);
    osc.start(time);
    osc.stop(time + 0.9);
  }

  private stopSources(): void {
    if (this.synthTimer !== null) {
      window.clearTimeout(this.synthTimer);
      this.synthTimer = null;
    }
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // ignore
      }
      this.micSource = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
  }

  public getTelemetry(): EngineTelemetry {
    let peak = 0;
    let rms = 0;

    if (this.analyser && this.ctx && this.ctx.state === 'running' && this.sourceMode !== 'off') {
      this.analyser.getFloatTimeDomainData(this.timeData);
      let sumSq = 0;
      for (let i = 0; i < this.timeData.length; i++) {
        const s = this.timeData[i];
        const a = Math.abs(s);
        if (a > peak) peak = a;
        sumSq += s * s;
      }
      rms = Math.sqrt(sumSq / this.timeData.length);
    }

    const targetDb = rms > 1e-5 ? Math.max(-24, Math.min(3, 20 * Math.log10(rms) + 9)) : -24;
    this.smoothedVuDb =
      targetDb > this.smoothedVuDb
        ? this.smoothedVuDb + (targetDb - this.smoothedVuDb) * 0.35
        : this.smoothedVuDb + (targetDb - this.smoothedVuDb) * 0.14;

    const os = this.lastCpuState.effectiveOversampling;
    const baseLatency = os === 'hq4x' ? 1.4 : 0.7;
    const jitter = this.sourceMode !== 'off' ? Math.sin(performance.now() * 0.004) * 1.5 : 0;
    const cpuPercent = Math.max(6, Math.min(99, Math.round(this.lastCpuState.cpuPercent + jitter)));

    return {
      vuDb: this.smoothedVuDb,
      peakLinear: peak,
      cpuPercent,
      cpuWarning: cpuPercent >= 85,
      effectiveOversampling: os,
      autoShedActive: this.lastCpuState.autoShedActive,
      latencyMs: baseLatency + Math.min(3.5, this.unitNodes.length * 0.11),
      limiterGrDb: this.limiter ? this.limiter.getGainReductionDb() : 0,
      audioRunning: this.sourceMode !== 'off',
      sourceMode: this.sourceMode,
    };
  }

  public dispose(): void {
    this.stopSources();
    this.limiter?.dispose();
    this.unitNodes.forEach((n) => n.cleanup());
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const audioEngine = new FrankeinAudioEngine();
