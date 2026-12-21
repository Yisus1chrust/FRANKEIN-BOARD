import { CATALOG_BY_ID } from '../dsp/catalog';
import {
  AssignedEnclosureKnob,
  AssignedEnclosureSwitch,
  CustomPedalDefinition,
  KnobCapColor,
} from './presetSchema';

const CUSTOM_PEDALS_KEY = 'frankeinboard.apvts.custom_pedals.v3';

export const DEFAULT_CAP_COLORS: KnobCapColor[] = [
  'red',
  'brown',
  'charcoal',
  'blue',
  'cream',
  'gold',
];

/**
 * Starts completely EMPTY (zero pre-loaded knobs, zero switches, blank name).
 */
export function createEmptyCustomPedal(
  id = `custom_enclosure_${Date.now()}`,
  name = '',
): CustomPedalDefinition {
  return {
    id,
    name,
    chassisFinish: 'raw-aluminum',
    boxStyle: '1590BB',
    knobSlotCount: 4,
    switchSlotCount: 2,
    engaged: true,
    assignedKnobs: [null, null, null, null],
    assignedSwitches: [null, null],
    updatedAt: Date.now(),
  };
}

/**
 * Example saved custom pedal with full APVTS parameter descriptors (id, label, min/max, curve,
 * unit, switch options, DSP binding) so it inspects and maps 1:1 to JUCE 8 APVTS.
 */
export function createSampleCustomPedal(): CustomPedalDefinition {
  const knobs: (AssignedEnclosureKnob | null)[] = [
    {
      id: 'k_od_drive',
      sourceModelId: 'drv_od808',
      sourceModelName: 'Overdrive 808',
      controlKey: 'primary',
      label: 'DRIVE',
      subLabel: '(OD 808)',
      capColor: 'red',
      value: 0.64,
      min: 0,
      max: 100,
      curve: 'exp',
      unit: '%',
      depth: 0.72,
      smoothingMs: 18,
      waveform: 'sine',
      lfoSync: 'free',
      cpuCost: 13,
      dspBinding: {
        apvtsId: 'custom.franken_fuzz_delay.k0_drive',
        sourceModelId: 'drv_od808',
        controlKey: 'primary',
        archetype: 'drive',
      },
    },
    {
      id: 'k_fuzz_tone',
      sourceModelId: 'drv_tube_fuzz',
      sourceModelName: 'Tube Fuzz',
      controlKey: 'tone',
      label: 'BIAS TONE',
      subLabel: '(FUZZ)',
      capColor: 'brown',
      value: 0.5,
      min: 200,
      max: 9500,
      curve: 'log',
      unit: 'Hz',
      depth: 0.6,
      smoothingMs: 20,
      waveform: 'triangle',
      lfoSync: 'free',
      cpuCost: 10,
      dspBinding: {
        apvtsId: 'custom.franken_fuzz_delay.k1_bias_tone',
        sourceModelId: 'drv_tube_fuzz',
        controlKey: 'tone',
        archetype: 'fuzz',
      },
    },
    {
      id: 'k_tape_time',
      sourceModelId: 'time_tape_echo',
      sourceModelName: 'Tape Echo',
      controlKey: 'primary',
      label: 'DELAY',
      subLabel: '(TAPE)',
      capColor: 'charcoal',
      value: 0.42,
      min: 40,
      max: 1200,
      curve: 'log',
      unit: 'ms',
      depth: 0.55,
      smoothingMs: 22,
      waveform: 'sine',
      lfoSync: 'sync',
      cpuCost: 13,
      dspBinding: {
        apvtsId: 'custom.franken_fuzz_delay.k2_delay',
        sourceModelId: 'time_tape_echo',
        controlKey: 'primary',
        archetype: 'delay',
      },
    },
    {
      id: 'k_trem_rate',
      sourceModelId: 'mod_tremolo',
      sourceModelName: 'Optical Tremolo',
      controlKey: 'primary',
      label: 'RATE',
      subLabel: '(TREM)',
      capColor: 'blue',
      value: 0.54,
      min: 0.4,
      max: 14,
      curve: 'exp',
      unit: 'Hz',
      depth: 0.65,
      smoothingMs: 16,
      waveform: 'sine',
      lfoSync: 'sync',
      cpuCost: 8,
      dspBinding: {
        apvtsId: 'custom.franken_fuzz_delay.k3_rate',
        sourceModelId: 'mod_tremolo',
        controlKey: 'primary',
        archetype: 'tremolo',
      },
    },
  ];
  const switches: (AssignedEnclosureSwitch | null)[] = [
    {
      id: 'sw_od_clip',
      sourceModelId: 'drv_od808',
      sourceModelName: 'Overdrive 808',
      label: 'CLIP MODE',
      options: ['Silicon', 'Germanium', 'Clean'],
      activeIndex: 0,
      cpuCost: 8,
      dspBinding: {
        apvtsId: 'custom.franken_fuzz_delay.sw0_clip',
        sourceModelId: 'drv_od808',
        controlKey: 'mode',
        archetype: 'drive',
      },
    },
    {
      id: 'sw_tube_bias',
      sourceModelId: 'misc_vacuum_tube_stage',
      sourceModelName: 'Vacuum Tube Stage',
      label: 'VALVE BIAS',
      options: ['12AX7', '12AU7', 'EF86'],
      activeIndex: 0,
      cpuCost: 9,
      dspBinding: {
        apvtsId: 'custom.franken_fuzz_delay.sw1_valve',
        sourceModelId: 'misc_vacuum_tube_stage',
        controlKey: 'mode',
        archetype: 'misc',
      },
    },
  ];

  return {
    id: 'custom_franken_fuzz_delay',
    name: 'FRANKEN-FUZZ DELAY',
    chassisFinish: 'raw-aluminum',
    boxStyle: '1590BB',
    knobSlotCount: 4,
    switchSlotCount: 2,
    engaged: true,
    assignedKnobs: knobs,
    assignedSwitches: switches,
    updatedAt: Date.now(),
  };
}

/** Backfills full APVTS metadata on previously stored v3 custom pedals cleanly. */
export function normalizeCustomPedal(raw: CustomPedalDefinition): CustomPedalDefinition {
  const safeSlug = (raw.id || 'custom').replace(/[^a-z0-9_]/gi, '_').toLowerCase();
  return {
    ...raw,
    assignedKnobs: raw.assignedKnobs.map((k, idx) => {
      if (!k) return null;
      const src = CATALOG_BY_ID[k.sourceModelId];
      return {
        ...k,
        min: typeof k.min === 'number' ? k.min : 0,
        max: typeof k.max === 'number' ? k.max : 100,
        curve: k.curve ?? 'linear',
        unit: typeof k.unit === 'string' ? k.unit : '%',
        dspBinding: k.dspBinding ?? {
          apvtsId: `custom.${safeSlug}.k${idx}_${k.controlKey}`,
          sourceModelId: k.sourceModelId,
          controlKey: k.controlKey,
          archetype: src?.archetype ?? 'drive',
        },
      };
    }),
    assignedSwitches: raw.assignedSwitches.map((s, idx) => {
      if (!s) return null;
      const src = CATALOG_BY_ID[s.sourceModelId];
      return {
        ...s,
        dspBinding: s.dspBinding ?? {
          apvtsId: `custom.${safeSlug}.sw${idx}_mode`,
          sourceModelId: s.sourceModelId,
          controlKey: 'mode',
          archetype: src?.archetype ?? 'drive',
        },
      };
    }),
  };
}

export function resizeKnobSlots(
  pedal: CustomPedalDefinition,
  nextCount: 2 | 3 | 4 | 6,
): CustomPedalDefinition {
  const nextArr: (AssignedEnclosureKnob | null)[] = Array.from(
    { length: nextCount },
    (_, i) => pedal.assignedKnobs[i] ?? null,
  );
  return { ...pedal, knobSlotCount: nextCount, assignedKnobs: nextArr };
}

export function resizeSwitchSlots(
  pedal: CustomPedalDefinition,
  nextCount: 0 | 1 | 2 | 3,
): CustomPedalDefinition {
  const nextArr: (AssignedEnclosureSwitch | null)[] = Array.from(
    { length: nextCount },
    (_, i) => pedal.assignedSwitches[i] ?? null,
  );
  return { ...pedal, switchSlotCount: nextCount, assignedSwitches: nextArr };
}

export function loadCustomPedals(): CustomPedalDefinition[] {
  if (typeof window === 'undefined') return [createSampleCustomPedal()];
  const raw = window.localStorage.getItem(CUSTOM_PEDALS_KEY);
  if (!raw) return [createSampleCustomPedal()];
  try {
    const parsed = JSON.parse(raw) as CustomPedalDefinition[];
    if (!Array.isArray(parsed)) return [createSampleCustomPedal()];
    return parsed
      .filter(
        (c) =>
          c &&
          typeof c.id === 'string' &&
          Array.isArray(c.assignedKnobs) &&
          Array.isArray(c.assignedSwitches),
      )
      .map(normalizeCustomPedal);
  } catch {
    return [createSampleCustomPedal()];
  }
}

export function saveCustomPedalToStorage(
  pedal: CustomPedalDefinition,
): CustomPedalDefinition[] {
  const existing = loadCustomPedals();
  const clean: CustomPedalDefinition = normalizeCustomPedal({
    ...pedal,
    updatedAt: Date.now(),
  });
  const idx = existing.findIndex((c) => c.id === clean.id);
  const next =
    idx >= 0 ? existing.map((c, i) => (i === idx ? clean : c)) : [...existing, clean];
  window.localStorage.setItem(CUSTOM_PEDALS_KEY, JSON.stringify(next));
  return next;
}

export function eraseCustomPedalFromStorage(pedalId: string): CustomPedalDefinition[] {
  const existing = loadCustomPedals();
  const next = existing.filter((c) => c.id !== pedalId);
  window.localStorage.setItem(CUSTOM_PEDALS_KEY, JSON.stringify(next));
  return next;
}
