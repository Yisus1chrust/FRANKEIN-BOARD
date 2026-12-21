export type OversamplingMode = 'eco2x' | 'hq4x';
export type LfoWaveform = 'sine' | 'triangle' | 'square';
export type LfoSyncMode = 'sync' | 'free';
export type WorkspaceView = 'board' | 'builder';
export type ParameterCurve = 'linear' | 'log' | 'exp' | 'step';

export type ChassisFinishId =
  | 'raw-aluminum'
  | 'powder-charcoal'
  | 'powder-oxblood'
  | 'powder-green'
  | 'powder-cobalt'
  | 'powder-cream'
  | 'relic-patina';

export type BoxStyleId = '1590B' | '1590BB' | '1590XX';

export type KnobCapColor = 'red' | 'brown' | 'charcoal' | 'blue' | 'cream' | 'gold';

export interface CustomControlDspBinding {
  apvtsId: string;
  sourceModelId: string;
  controlKey: 'primary' | 'tone' | 'level' | 'mix' | 'mode';
  archetype: string;
}

export interface ChainUnitInstance {
  instanceId: string;
  modelId: string; // Any CatalogModel ID (pickup, tube, amp, cab, vocal, misc, fx) or 'custom:<id>'
  bypassed: boolean;
  params: {
    primary: number; // 0..1
    tone: number;    // 0..1
    level: number;   // 0..1
    mix: number;     // 0..1
    mode: 0 | 1 | 2;
  };
  /** Per-instance live overrides for mounted custom pedal controls (keyed by knob.id / switch.id) */
  customParamValues?: Record<string, number>;
  customSwitchValues?: Record<string, 0 | 1 | 2>;
}

export interface AssignedEnclosureKnob {
  id: string;
  sourceModelId: string;
  sourceModelName: string;
  controlKey: 'primary' | 'tone' | 'level' | 'mix';
  label: string;
  subLabel: string;
  capColor: KnobCapColor;
  value: number;       // 0..1 normalized
  min: number;         // Physical APVTS range min
  max: number;         // Physical APVTS range max
  curve: ParameterCurve;
  unit: string;        // '%', 'dB', 'Hz', 'ms', 'V'
  depth: number;       // 0..1
  smoothingMs: number; // 5..50 ms setTargetAtTime
  waveform: LfoWaveform;
  lfoSync: LfoSyncMode;
  cpuCost: number;
  dspBinding: CustomControlDspBinding;
}

export interface AssignedEnclosureSwitch {
  id: string;
  sourceModelId: string;
  sourceModelName: string;
  label: string;
  options: [string, string, string];
  activeIndex: 0 | 1 | 2;
  cpuCost: number;
  dspBinding: CustomControlDspBinding;
}

export interface CustomPedalDefinition {
  id: string;
  name: string;
  chassisFinish: ChassisFinishId;
  boxStyle: BoxStyleId;
  knobSlotCount: 2 | 3 | 4 | 6;
  switchSlotCount: 0 | 1 | 2 | 3;
  engaged: boolean;
  assignedKnobs: (AssignedEnclosureKnob | null)[];
  assignedSwitches: (AssignedEnclosureSwitch | null)[];
  updatedAt: number;
}

export interface GlobalRigParams {
  inputGainDb: number;      // -24..+24 dB
  lrBalance: number;        // -1 (L) .. 0 (C) .. +1 (R)
  dcBlockEnabled: boolean;  // 20 Hz DC blocking HPF
  monoBelowHz: number;      // 0 (Off), 80, 120, 180, 250 Hz low-end mono guard
  masterMix: number;        // 0..1
  outputTrimDb: number;     // -24..+12 dB
  bpm: number;              // 40..240 BPM
  oversampling: OversamplingMode;
  ecoShedEnabled: boolean;
  limiterEnabled: boolean;
  limiterCeilingDb: number; // -6.0..-0.1 dBFS (-0.5 default)
  stereoMode: boolean;
}

/**
 * Deterministic APVTS-compatible root rig state schema (v3.0.0).
 * Only INPUT & OUTPUT collars are fixed; `chain[]` holds all freely insertable/draggable units.
 * `embeddedCustomPedals` persists full parameter descriptors for mounted custom pedals 1:1 for JUCE 8 APVTS.
 */
export interface FrankeinBoardPreset {
  schemaVersion: '3.0.0';
  id: string;
  name: string;
  isFactory?: boolean;
  global: GlobalRigParams;
  chain: ChainUnitInstance[];
  embeddedCustomPedals?: Record<string, CustomPedalDefinition>;
}

export type SelectionTarget =
  | { type: 'chain-unit'; instanceId: string }
  | { type: 'io-input' }
  | { type: 'io-output' }
  | { type: 'builder-knob'; slotIndex: number }
  | { type: 'builder-switch'; slotIndex: number }
  | { type: 'none' };

export const CHASSIS_FINISHES: {
  id: ChassisFinishId;
  name: string;
  swatch: string;
  isLightSurface: boolean;
}[] = [
  { id: 'raw-aluminum', name: 'Raw Aluminum', swatch: '#c5ccd4', isLightSurface: true },
  { id: 'powder-charcoal', name: 'Anodized Slate', swatch: '#282f3a', isLightSurface: false },
  { id: 'powder-oxblood', name: 'Oxblood Red', swatch: '#762426', isLightSurface: false },
  { id: 'powder-green', name: 'British Green', swatch: '#265c34', isLightSurface: false },
  { id: 'powder-cobalt', name: 'Cobalt Steel', swatch: '#1e426b', isLightSurface: false },
  { id: 'powder-cream', name: 'Vintage Cream', swatch: '#dfd6c2', isLightSurface: true },
  { id: 'relic-patina', name: 'Relic Patina', swatch: '#8b7a5e', isLightSurface: true },
];

export function formatKnobPhysicalValue(
  norm: number,
  min: number,
  max: number,
  curve: ParameterCurve,
  unit: string,
): string {
  const n = Math.max(0, Math.min(1, norm));
  let mapped = min + n * (max - min);
  if (curve === 'log' && min > 0 && max > min) {
    mapped = min * Math.pow(max / min, n);
  } else if (curve === 'exp') {
    mapped = min + Math.pow(n, 2.1) * (max - min);
  } else if (curve === 'step') {
    mapped = Math.round(mapped);
  }

  if (unit === 'Hz' && mapped >= 1000) {
    return `${(mapped / 1000).toFixed(2)}kHz`;
  }
  if (unit === 'dB') {
    return `${mapped >= 0 ? '+' : ''}${mapped.toFixed(1)}dB`;
  }
  if (unit === 'V') {
    return `${mapped.toFixed(1)}V`;
  }
  if (unit === 'ms') {
    return `${Math.round(mapped)}ms`;
  }
  return `${Math.round(mapped)}${unit}`;
}
