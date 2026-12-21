import React, { useState } from 'react';
import { CATALOG_BY_ID } from '../dsp/catalog';
import { CpuBudgetReport } from '../dsp/cpuBudget';
import { AudioSourceMode } from '../dsp/engine';
import {
  BoxStyleId,
  ChainUnitInstance,
  CHASSIS_FINISHES,
  ChassisFinishId,
  CustomPedalDefinition,
  formatKnobPhysicalValue,
  GlobalRigParams,
  KnobCapColor,
  LfoWaveform,
  OversamplingMode,
  ParameterCurve,
  SelectionTarget,
  WorkspaceView,
} from '../state/presetSchema';
import {
  ChromeToggleSwitch,
  HardwareKnob,
  JewelLed,
  RackScrew,
} from './HardwareControls';

interface InspectorProps {
  view: WorkspaceView;
  selection: SelectionTarget;
  selectedUnit: ChainUnitInstance | null;
  global: GlobalRigParams;
  limiterGrDb: number;
  sourceMode: AudioSourceMode;
  customPedals: CustomPedalDefinition[];
  customPedalsById: Record<string, CustomPedalDefinition>;
  workbench: CustomPedalDefinition;
  cpuBudget: CpuBudgetReport;
  oversampling: OversamplingMode;
  ecoShedEnabled: boolean;
  builderSectionOpen: boolean;
  onToggleBuilderSection: () => void;
  onSelect: (target: SelectionTarget) => void;
  onUpdateGlobal: (patch: Partial<GlobalRigParams>) => void;
  onSelectAudioSource: (mode: AudioSourceMode) => void;
  onUpdateUnit: (
    instanceId: string,
    updater: (unit: ChainUnitInstance) => ChainUnitInstance,
  ) => void;
  onRemoveUnit: (instanceId: string) => void;
  onInsertModel: (modelId: string) => void;
  onUpdateWorkbench: (
    updater: (prev: CustomPedalDefinition) => CustomPedalDefinition,
  ) => void;
  onSetFinish: (finish: ChassisFinishId) => void;
  onSetBoxStyle: (box: BoxStyleId) => void;
  onSaveCustomPedal: () => void;
  onEraseCustomPedal: (pedalId: string) => void;
  onNewEmptyCustomPedal: () => void;
  onMoveAssignedKnob: (fromIndex: number, direction: -1 | 1) => void;
  onRemoveAssignedKnob: (slotIndex: number) => void;
  onMoveAssignedSwitch: (fromIndex: number, direction: -1 | 1) => void;
  onRemoveAssignedSwitch: (slotIndex: number) => void;
  onToggleEcoShed: () => void;
  onOpenBuilder: (pedalToLoad?: CustomPedalDefinition) => void;
}

const CAP_SWATCHES: { id: KnobCapColor; hex: string; label: string }[] = [
  { id: 'red', hex: '#9a2323', label: 'Oxblood Red' },
  { id: 'brown', hex: '#6f4222', label: 'Bakelite Brown' },
  { id: 'charcoal', hex: '#2a303a', label: 'Charcoal' },
  { id: 'blue', hex: '#225285', label: 'Cobalt Blue' },
  { id: 'cream', hex: '#dfd6c2', label: 'Vintage Cream' },
  { id: 'gold', hex: '#c29335', label: 'Brass Gold' },
];

const WAVEFORMS: LfoWaveform[] = ['sine', 'triangle', 'square'];
const CURVES: ParameterCurve[] = ['linear', 'log', 'exp'];
const MONO_OPTIONS: GlobalRigParams['monoBelowHz'][] = [0, 80, 120, 180, 250];
const BOX_STYLES: BoxStyleId[] = ['1590B', '1590BB', '1590XX'];

export function Inspector({
  view,
  selection,
  selectedUnit,
  global,
  limiterGrDb,
  sourceMode,
  customPedals,
  customPedalsById,
  workbench,
  cpuBudget,
  oversampling,
  ecoShedEnabled,
  builderSectionOpen,
  onToggleBuilderSection,
  onSelect,
  onUpdateGlobal,
  onSelectAudioSource,
  onUpdateUnit,
  onRemoveUnit,
  onInsertModel,
  onUpdateWorkbench,
  onSetFinish,
  onSetBoxStyle,
  onSaveCustomPedal,
  onEraseCustomPedal,
  onNewEmptyCustomPedal,
  onMoveAssignedKnob,
  onRemoveAssignedKnob,
  onMoveAssignedSwitch,
  onRemoveAssignedSwitch,
  onToggleEcoShed,
  onOpenBuilder,
}: InspectorProps) {
  if (view === 'builder') {
    return (
      <BuilderInspector
        selection={selection}
        workbench={workbench}
        cpuBudget={cpuBudget}
        oversampling={oversampling}
        ecoShedEnabled={ecoShedEnabled}
        onSelect={onSelect}
        onUpdateWorkbench={onUpdateWorkbench}
        onMoveAssignedKnob={onMoveAssignedKnob}
        onRemoveAssignedKnob={onRemoveAssignedKnob}
        onMoveAssignedSwitch={onMoveAssignedSwitch}
        onRemoveAssignedSwitch={onRemoveAssignedSwitch}
        onToggleEcoShed={onToggleEcoShed}
      />
    );
  }

  /* ==================== BOARD VIEW INSPECTOR ==================== */
  const isIoInput = selection.type === 'io-input';
  const isIoOutput = selection.type === 'io-output';
  const isIoSelected = isIoInput || isIoOutput;

  const isCustomUnit = !isIoSelected && (selectedUnit?.modelId.startsWith('custom:') ?? false);
  const customDef =
    isCustomUnit && selectedUnit
      ? customPedalsById[selectedUnit.modelId.slice('custom:'.length)]
      : undefined;
  const catModel =
    !isIoSelected && selectedUnit && !isCustomUnit
      ? CATALOG_BY_ID[selectedUnit.modelId]
      : undefined;

  const assignedCustomKnobs = customDef
    ? customDef.assignedKnobs.filter((k): k is NonNullable<typeof k> => Boolean(k))
    : [];
  const assignedCustomSwitches = customDef
    ? customDef.assignedSwitches.filter((s): s is NonNullable<typeof s> => Boolean(s))
    : [];

  const workbenchKnobCount = workbench.assignedKnobs.filter(Boolean).length;
  const workbenchSwitchCount = workbench.assignedSwitches.filter(Boolean).length;
  const isWorkbenchSaved = customPedals.some((c) => c.id === workbench.id);

  // I/O normalized knob values
  const inNorm = (global.inputGainDb + 24) / 48;
  const balNorm = (global.lrBalance + 1) / 2;
  const outNorm = (global.outputTrimDb + 24) / 36;
  const ceilNorm = (global.limiterCeilingDb + 6) / 5.9;
  const grBarPct = Math.min(100, Math.abs(Math.min(0, limiterGrDb)) * 8.5);

  const headerTitle = isIoInput
    ? 'INPUT COLLAR • I/O & SAFETY'
    : isIoOutput
      ? 'OUTPUT COLLAR • I/O & SAFETY'
      : isCustomUnit
        ? 'CUSTOM PEDAL INSPECTOR'
        : 'SELECTED RIG UNIT';

  return (
    <aside className="w-[314px] h-full flex flex-col rack-panel rounded-md border border-[#3a332b] overflow-hidden shrink-0">
      <div className="px-3.5 py-2 border-b border-[#3a332b] bg-gradient-to-b from-[#28303d] to-[#1a202a] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <RackScrew />
          <h2 className="font-display text-[12.5px] font-bold tracking-[0.14em] uppercase text-[#f2d79c] truncate">
            {headerTitle}
          </h2>
        </div>
        <RackScrew />
      </div>

      {/* Main Scroll-Contained Slot Inspector Body */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {isIoSelected ? (
          /* ==================== INLINE MASTER I/O & SAFETY INSPECTOR (EXACT PEDAL SLOT LAYOUT) ==================== */
          <div className="flex-1 p-3 flex flex-col justify-between gap-2 overflow-y-auto hw-scroll min-h-0">
            {/* Header Slot matching Pedal Header */}
            <div className="text-center pb-2 border-b border-[#2c3442]">
              <div className="flex items-center justify-center gap-1.5 mb-1">
                <button
                  type="button"
                  onClick={() => onSelect({ type: 'io-input' })}
                  className={`px-2.5 py-0.5 rounded border text-[8.5px] font-mono font-bold uppercase tracking-wider cursor-pointer ${
                    isIoInput
                      ? 'bg-[#362a19] border-[#f2d79c]/85 text-[#f7e2b5]'
                      : 'bg-[#161b24] border-[#2e3746] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  IN COLLAR
                </button>
                <button
                  type="button"
                  onClick={() => onSelect({ type: 'io-output' })}
                  className={`px-2.5 py-0.5 rounded border text-[8.5px] font-mono font-bold uppercase tracking-wider cursor-pointer ${
                    isIoOutput
                      ? 'bg-[#362a19] border-[#f2d79c]/85 text-[#f7e2b5]'
                      : 'bg-[#161b24] border-[#2e3746] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  OUT COLLAR
                </button>
              </div>
              <div className="font-display text-[20px] font-bold tracking-[0.08em] uppercase text-[#f7f4ec] leading-tight">
                {isIoInput ? 'INPUT STAGE & ROUTING' : 'OUTPUT STAGE & LIMITER'}
              </div>
              <p className="text-[9px] text-slate-400 leading-snug mt-0.5">
                {isIoInput
                  ? 'Input trim, stereo L/R balance, 20 Hz DC blocker, and live rig audition source.'
                  : 'Output trim, low-end Mono-Below guard, and -0.5 dBFS brickwall safety ceiling.'}
              </p>
            </div>

            {/* Exact 2x2 Machined Knob Grid (same slot cadence as Stock Pedals) */}
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-2.5 place-items-center py-0.5">
              <div
                className={`p-1.5 rounded border w-full flex justify-center ${
                  isIoInput
                    ? 'bg-[#211d15]/60 border-[#d7b16a]/45'
                    : 'bg-transparent border-transparent'
                }`}
              >
                <HardwareKnob
                  variant="machined"
                  size={56}
                  value={inNorm}
                  defaultValue={0.5}
                  label="INPUT TRIM"
                  readout={`${global.inputGainDb >= 0 ? '+' : ''}${global.inputGainDb.toFixed(1)}dB`}
                  onChange={(v) =>
                    onUpdateGlobal({ inputGainDb: Number((-24 + v * 48).toFixed(1)) })
                  }
                />
              </div>

              <div
                className={`p-1.5 rounded border w-full flex justify-center ${
                  isIoInput
                    ? 'bg-[#211d15]/60 border-[#d7b16a]/45'
                    : 'bg-transparent border-transparent'
                }`}
              >
                <HardwareKnob
                  variant="machined"
                  size={56}
                  value={balNorm}
                  defaultValue={0.5}
                  label="L / R BALANCE"
                  minLabel="L"
                  maxLabel="R"
                  readout={
                    Math.abs(global.lrBalance) < 0.03
                      ? 'CENTER'
                      : global.lrBalance < 0
                        ? `L ${Math.round(Math.abs(global.lrBalance) * 100)}%`
                        : `R ${Math.round(global.lrBalance * 100)}%`
                  }
                  onChange={(v) =>
                    onUpdateGlobal({ lrBalance: Number((-1 + v * 2).toFixed(2)) })
                  }
                />
              </div>

              <div
                className={`p-1.5 rounded border w-full flex justify-center ${
                  isIoOutput
                    ? 'bg-[#211d15]/60 border-[#d7b16a]/45'
                    : 'bg-transparent border-transparent'
                }`}
              >
                <HardwareKnob
                  variant="machined"
                  size={56}
                  value={outNorm}
                  defaultValue={24 / 36}
                  label="OUTPUT TRIM"
                  readout={`${global.outputTrimDb >= 0 ? '+' : ''}${global.outputTrimDb.toFixed(1)}dB`}
                  onChange={(v) =>
                    onUpdateGlobal({ outputTrimDb: Number((-24 + v * 36).toFixed(1)) })
                  }
                />
              </div>

              <div
                className={`p-1.5 rounded border w-full flex justify-center ${
                  isIoOutput
                    ? 'bg-[#211d15]/60 border-[#d7b16a]/45'
                    : 'bg-transparent border-transparent'
                }`}
              >
                <HardwareKnob
                  variant="machined"
                  size={56}
                  value={ceilNorm}
                  defaultValue={5.5 / 5.9}
                  label="LIMIT CEILING"
                  readout={`${global.limiterCeilingDb.toFixed(1)}dB`}
                  onChange={(v) =>
                    onUpdateGlobal({ limiterCeilingDb: Number((-6 + v * 5.9).toFixed(1)) })
                  }
                />
              </div>
            </div>

            {/* DC Block + Brickwall Limiter Jewel Toggles + Live GR Bar */}
            <div className="rounded bezel-recess border border-[#2f3848] p-2 space-y-2">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdateGlobal({ dcBlockEnabled: !global.dcBlockEnabled })}
                  className={`py-1.5 px-2 rounded border flex items-center justify-center gap-1.5 text-[8.5px] font-mono font-bold uppercase cursor-pointer ${
                    global.dcBlockEnabled
                      ? 'bg-emerald-950/55 border-emerald-400/65 text-emerald-200'
                      : 'bg-[#171c25] border-[#333c4b] text-slate-400'
                  }`}
                >
                  <JewelLed active={global.dcBlockEnabled} color="emerald" size={7} />
                  <span>DC BLOCK {global.dcBlockEnabled ? 'ON' : 'OFF'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onUpdateGlobal({ limiterEnabled: !global.limiterEnabled })}
                  className={`py-1.5 px-2 rounded border flex items-center justify-center gap-1.5 text-[8.5px] font-mono font-bold uppercase cursor-pointer ${
                    global.limiterEnabled
                      ? 'bg-[#182922] border-emerald-400/65 text-emerald-200'
                      : 'bg-[#171c25] border-[#333c4b] text-slate-400'
                  }`}
                >
                  <JewelLed
                    active={global.limiterEnabled}
                    color={limiterGrDb < -0.4 ? 'red' : 'emerald'}
                    size={7}
                  />
                  <span>LIMITER {global.limiterEnabled ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              {/* Brickwall Gain Reduction Bar */}
              <div>
                <div className="flex items-center justify-between text-[8px] font-mono uppercase mb-1">
                  <span className="text-slate-400">BRICKWALL GAIN REDUCTION</span>
                  <span
                    className={`font-bold tabular-nums ${
                      limiterGrDb < -1 ? 'text-amber-300' : 'text-emerald-300'
                    }`}
                  >
                    {limiterGrDb.toFixed(1)} dB
                  </span>
                </div>
                <div className="h-2 rounded-[2px] bg-[#080b10] border border-[#2d3645] overflow-hidden flex justify-end">
                  <div
                    style={{ width: `${grBarPct}%` }}
                    className="h-full bg-gradient-to-l from-emerald-400 via-amber-400 to-red-500 transition-all duration-75"
                  />
                </div>
              </div>

              {/* Mono-Below Guard */}
              <div>
                <div className="flex items-center justify-between text-[8px] font-mono uppercase mb-1">
                  <span className="text-slate-400">MONO-BELOW GUARD</span>
                  <span className="text-sky-300 font-bold">
                    {global.monoBelowHz === 0 ? 'OFF' : `< ${global.monoBelowHz} HZ`}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {MONO_OPTIONS.map((hz) => (
                    <button
                      key={hz}
                      type="button"
                      onClick={() => onUpdateGlobal({ monoBelowHz: hz })}
                      className={`py-1 rounded border text-[8px] font-mono font-bold uppercase cursor-pointer ${
                        global.monoBelowHz === hz
                          ? 'bg-[#2a3848] border-sky-400/75 text-sky-200'
                          : 'bg-[#141922] border-[#2c3545] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {hz === 0 ? 'OFF' : hz}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Live Rig Audition Source Strip */}
            <div className="rounded bezel-recess border border-[#2f3848] p-2">
              <div className="flex items-center justify-between text-[8px] font-mono uppercase mb-1">
                <span className="text-slate-400">LIVE SIGNAL AUDITION</span>
                <span className="text-[#f2d79c] font-bold">{sourceMode.toUpperCase()}</span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: 'off', label: 'MUTE' },
                    { id: 'guitar', label: 'RIFF' },
                    { id: 'bass', label: 'BASS' },
                    { id: 'mic', label: 'MIC' },
                  ] as const
                ).map((src) => (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => onSelectAudioSource(src.id)}
                    className={`py-1 rounded border text-[8.5px] font-mono font-bold uppercase cursor-pointer ${
                      sourceMode === src.id
                        ? 'bg-[#362c1c] border-[#f2d79c]/80 text-[#f8e6bd]'
                        : 'bg-[#141922] border-[#2c3545] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {src.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : !selectedUnit ? (
          <div className="flex-1 p-5 flex flex-col items-center justify-center text-center gap-2.5">
            <span className="font-display text-[15px] font-bold tracking-[0.12em] uppercase text-slate-300">
              NO UNIT SELECTED
            </span>
            <p className="text-[10.5px] text-slate-400 leading-relaxed">
              Click any unit on the serpentine board—or click the left INPUT or right OUTPUT collar—to inspect and shape its hardware controls here.
            </p>
          </div>
        ) : isCustomUnit && customDef ? (
          <div className="flex-1 p-3 flex flex-col justify-between gap-2 overflow-y-auto hw-scroll min-h-0">
            <div className="text-center pb-1.5 border-b border-[#2e3645]">
              <div className="text-[8.5px] font-mono tracking-[0.16em] text-[#e6c47e] uppercase">
                CUSTOM OBJECT • {customDef.boxStyle} • {assignedCustomKnobs.length} KNOBS /{' '}
                {assignedCustomSwitches.length} SW
              </div>
              <div className="font-display text-[20px] font-bold tracking-[0.08em] uppercase text-[#f7f0e2] leading-tight mt-0.5 truncate">
                {customDef.name || 'CUSTOM PEDAL'}
              </div>
            </div>

            {assignedCustomKnobs.length > 0 ? (
              <div className="rounded bezel-recess border border-[#303948] p-2">
                <div className="text-[8px] font-mono uppercase tracking-[0.16em] text-slate-400 mb-2 text-center">
                  ASSIGNED ENCLOSURE KNOBS (APVTS 1:1)
                </div>
                <div className="grid grid-cols-2 gap-x-2 gap-y-2.5 place-items-center">
                  {assignedCustomKnobs.map((k) => {
                    const currentVal =
                      selectedUnit.customParamValues &&
                      typeof selectedUnit.customParamValues[k.id] === 'number'
                        ? selectedUnit.customParamValues[k.id]
                        : k.value;
                    return (
                      <HardwareKnob
                        key={k.id}
                        variant="fluted"
                        flutedColor={k.capColor}
                        size={54}
                        value={currentVal}
                        defaultValue={k.value}
                        label={k.label}
                        subLabel={k.subLabel}
                        readout={formatKnobPhysicalValue(
                          currentVal,
                          k.min,
                          k.max,
                          k.curve,
                          k.unit,
                        )}
                        onChange={(v) =>
                          onUpdateUnit(selectedUnit.instanceId, (u) => ({
                            ...u,
                            customParamValues: {
                              ...(u.customParamValues ?? {}),
                              [k.id]: v,
                            },
                          }))
                        }
                      />
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="rounded bezel-recess border border-[#2d3645] p-2.5 text-center text-[9.5px] font-mono text-slate-400">
                No knobs assigned to this enclosure yet. Click EDIT ENCLOSURE to add controls.
              </div>
            )}

            {assignedCustomSwitches.length > 0 && (
              <div className="rounded bezel-recess border border-[#303948] p-2">
                <div className="text-[8px] font-mono uppercase tracking-[0.16em] text-slate-400 mb-1.5 text-center">
                  ASSIGNED HARDWARE SWITCHES
                </div>
                <div className="flex flex-wrap items-start justify-around gap-2.5">
                  {assignedCustomSwitches.map((sw) => {
                    const currentIdx =
                      selectedUnit.customSwitchValues &&
                      typeof selectedUnit.customSwitchValues[sw.id] === 'number'
                        ? selectedUnit.customSwitchValues[sw.id]
                        : sw.activeIndex;
                    return (
                      <ChromeToggleSwitch
                        key={sw.id}
                        title={sw.label}
                        options={sw.options}
                        activeIndex={currentIdx}
                        onChange={(nextIdx) =>
                          onUpdateUnit(selectedUnit.instanceId, (u) => ({
                            ...u,
                            customSwitchValues: {
                              ...(u.customSwitchValues ?? {}),
                              [sw.id]: nextIdx as 0 | 1 | 2,
                            },
                          }))
                        }
                      />
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 place-items-center py-1 border-t border-[#293140]">
              <HardwareKnob
                variant="machined"
                size={48}
                value={selectedUnit.params.level}
                defaultValue={0.78}
                label="PEDAL OUTPUT"
                readout={`${Math.round(selectedUnit.params.level * 100)}%`}
                onChange={(v) =>
                  onUpdateUnit(selectedUnit.instanceId, (u) => ({
                    ...u,
                    params: { ...u.params, level: v },
                  }))
                }
              />
              <HardwareKnob
                variant="machined"
                size={48}
                value={selectedUnit.params.mix}
                defaultValue={1}
                label="DRY / WET MIX"
                readout={`${Math.round(selectedUnit.params.mix * 100)}%`}
                onChange={(v) =>
                  onUpdateUnit(selectedUnit.instanceId, (u) => ({
                    ...u,
                    params: { ...u.params, mix: v },
                  }))
                }
              />
            </div>

            <div className="space-y-1.5 pt-1 border-t border-[#293140]">
              <button
                type="button"
                onClick={() => onOpenBuilder(customDef)}
                className="w-full py-1.5 rounded hw-btn-amber border border-amber-400/45 font-display text-[10.5px] font-bold tracking-[0.14em] uppercase text-amber-100 cursor-pointer"
              >
                EDIT ENCLOSURE IN BUILDER
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateUnit(selectedUnit.instanceId, (u) => ({
                      ...u,
                      bypassed: !u.bypassed,
                    }))
                  }
                  className={`py-1.5 rounded border flex items-center justify-center gap-2 text-[9.5px] font-display font-bold tracking-[0.12em] uppercase cursor-pointer ${
                    !selectedUnit.bypassed
                      ? 'bg-[#36181a] border-red-400/75 text-red-100'
                      : 'hw-btn border-[#3d4656] text-slate-300'
                  }`}
                >
                  <JewelLed active={!selectedUnit.bypassed} color="red" size={8} />
                  {!selectedUnit.bypassed ? 'ACTIVE' : 'BYPASSED'}
                </button>

                <button
                  type="button"
                  onClick={() => onRemoveUnit(selectedUnit.instanceId)}
                  className="py-1.5 rounded hw-btn border border-[#4f2e34] text-[9.5px] font-display font-bold tracking-[0.12em] uppercase text-red-300 hover:border-red-400/70 cursor-pointer"
                >
                  REMOVE
                </button>
              </div>
            </div>
          </div>
        ) : catModel ? (
          <div className="flex-1 p-3 flex flex-col justify-between gap-1.5 overflow-y-auto hw-scroll min-h-0">
            <div className="text-center pb-1.5 border-b border-[#28303e]">
              <div className="text-[8.5px] font-mono tracking-[0.16em] text-amber-300/85 uppercase">
                {catModel.category} • ~{catModel.cpuWeight.toFixed(1)}% CPU
              </div>
              <div className="font-display text-[21px] font-bold tracking-[0.08em] uppercase text-[#f7f4ec] leading-tight mt-0.5 truncate">
                {catModel.name}
              </div>
              <p className="text-[9.5px] text-slate-400 leading-snug mt-0.5 line-clamp-2">
                {catModel.description}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-x-2.5 gap-y-2.5 place-items-center py-0.5">
              <HardwareKnob
                variant="machined"
                size={60}
                value={selectedUnit.params.primary}
                defaultValue={catModel.defaultParams.primary}
                label={catModel.paramLabels.primary}
                readout={`${Math.round(selectedUnit.params.primary * 100)}%`}
                onChange={(v) =>
                  onUpdateUnit(selectedUnit.instanceId, (u) => ({
                    ...u,
                    params: { ...u.params, primary: v },
                  }))
                }
              />
              <HardwareKnob
                variant="machined"
                size={60}
                value={selectedUnit.params.tone}
                defaultValue={catModel.defaultParams.tone}
                label={catModel.paramLabels.tone}
                minLabel="dark"
                maxLabel="bright"
                readout={`${Math.round(selectedUnit.params.tone * 100)}%`}
                onChange={(v) =>
                  onUpdateUnit(selectedUnit.instanceId, (u) => ({
                    ...u,
                    params: { ...u.params, tone: v },
                  }))
                }
              />
              <HardwareKnob
                variant="machined"
                size={58}
                value={selectedUnit.params.level}
                defaultValue={catModel.defaultParams.level}
                label={catModel.paramLabels.level}
                readout={`${Math.round(selectedUnit.params.level * 100)}%`}
                onChange={(v) =>
                  onUpdateUnit(selectedUnit.instanceId, (u) => ({
                    ...u,
                    params: { ...u.params, level: v },
                  }))
                }
              />
              <div className="flex flex-col items-center justify-center">
                <ChromeToggleSwitch
                  title={catModel.paramLabels.modeTitle}
                  options={catModel.paramLabels.modeOptions}
                  activeIndex={selectedUnit.params.mode}
                  onChange={(idx) =>
                    onUpdateUnit(selectedUnit.instanceId, (u) => ({
                      ...u,
                      params: { ...u.params, mode: idx as 0 | 1 | 2 },
                    }))
                  }
                />
              </div>
            </div>

            <div className="flex items-center justify-around py-1.5 border-t border-[#262e3c]">
              <div className="flex flex-col items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateUnit(selectedUnit.instanceId, (u) => ({
                      ...u,
                      bypassed: !u.bypassed,
                    }))
                  }
                  aria-label="Toggle Active / Bypass"
                  className={`w-11 h-11 rounded-full border-2 flex items-center justify-center cursor-pointer transition-all ${
                    !selectedUnit.bypassed
                      ? 'bg-[radial-gradient(circle_at_35%_30%,#fecaca_0%,#ef4444_45%,#7f1d1d_100%)] border-[#f87171] shadow-[0_0_18px_rgba(239,68,68,0.68),inset_0_2px_4px_rgba(255,255,255,0.45)]'
                      : 'bg-[radial-gradient(circle_at_35%_30%,#4b3033_0%,#251517_100%)] border-[#523d42] shadow-inner'
                  }`}
                >
                  <span className="w-3.5 h-2.5 rounded-full bg-white/30 -mt-2.5 -ml-2 blur-[0.5px]" />
                </button>
                <span className="text-[8.5px] font-mono font-bold tracking-wider uppercase text-slate-300">
                  {!selectedUnit.bypassed ? 'ACTIVE' : 'BYPASSED'}
                </span>
              </div>

              <HardwareKnob
                variant="machined"
                size={52}
                value={selectedUnit.params.mix}
                defaultValue={catModel.defaultParams.mix}
                label={catModel.paramLabels.mix}
                readout={`${Math.round(selectedUnit.params.mix * 100)}%`}
                onChange={(v) =>
                  onUpdateUnit(selectedUnit.instanceId, (u) => ({
                    ...u,
                    params: { ...u.params, mix: v },
                  }))
                }
              />
            </div>

            <div className="pt-1 border-t border-[#262e3c]">
              <button
                type="button"
                onClick={() => onRemoveUnit(selectedUnit.instanceId)}
                className="w-full py-1.5 rounded hw-btn border border-[#4e2d33] text-[9.5px] font-display font-bold tracking-[0.12em] uppercase text-red-300 hover:border-red-400/75 cursor-pointer"
              >
                REMOVE UNIT FROM BOARD
              </button>
            </div>
          </div>
        ) : null}

        {/* ==================== COLLAPSIBLE CUSTOM PEDAL BUILDER SECTION (COLLAPSED BY DEFAULT) ==================== */}
        <div className="border-t border-[#473b2d] bg-[#141922] shrink-0">
          <button
            type="button"
            onClick={onToggleBuilderSection}
            aria-expanded={builderSectionOpen}
            className="w-full px-3 py-2 bg-gradient-to-b from-[#252b36] to-[#191f28] hover:from-[#2d3542] flex items-center justify-between gap-2 cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[10px] font-mono text-[#f2d79c]">
                {builderSectionOpen ? '▾' : '▸'}
              </span>
              <span className="font-display text-[11px] font-bold tracking-[0.14em] uppercase text-[#f2d79c] truncate">
                CUSTOM PEDAL BUILDER
              </span>
            </div>
            <span className="text-[8px] font-mono text-slate-400 uppercase whitespace-nowrap">
              {workbenchKnobCount}K/{workbenchSwitchCount}SW • {customPedals.length} SAVED
            </span>
          </button>

          {builderSectionOpen && (
            <div className="p-2.5 border-t border-[#2b3342] bg-[#11151d] space-y-2 max-h-[272px] overflow-y-auto hw-scroll">
              {/* Name + New Blank Shell */}
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={workbench.name}
                  maxLength={24}
                  placeholder="Custom pedal name..."
                  onChange={(e) =>
                    onUpdateWorkbench((prev) => ({ ...prev, name: e.target.value }))
                  }
                  className="flex-1 h-[24px] px-2 rounded lcd-recess border border-[#3a4354] text-[10px] font-mono uppercase text-amber-200 focus:outline-none focus:border-amber-400/75 min-w-0"
                />
                <button
                  type="button"
                  onClick={onNewEmptyCustomPedal}
                  title="Start a new empty brushed-metal shell"
                  className="h-[24px] px-2 rounded hw-btn border border-[#3e485a] text-[8.5px] font-mono font-bold uppercase text-slate-200 cursor-pointer shrink-0"
                >
                  NEW
                </button>
              </div>

              {/* Finish Swatches & Box Style */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {CHASSIS_FINISHES.map((fin) => (
                    <button
                      key={fin.id}
                      type="button"
                      title={fin.name}
                      style={{ backgroundColor: fin.swatch }}
                      onClick={() => onSetFinish(fin.id)}
                      className={`w-3.5 h-3.5 rounded-full border cursor-pointer ${
                        workbench.chassisFinish === fin.id
                          ? 'border-amber-300 ring-1 ring-amber-400 scale-110'
                          : 'border-black/70 opacity-85 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  {BOX_STYLES.map((box) => (
                    <button
                      key={box}
                      type="button"
                      onClick={() => onSetBoxStyle(box)}
                      className={`px-1.5 py-0.5 rounded border text-[8px] font-mono font-bold cursor-pointer ${
                        workbench.boxStyle === box
                          ? 'bg-[#362c1c] border-[#f2d79c]/75 text-[#f7e2b5]'
                          : 'bg-[#181e28] border-[#2e3746] text-slate-400'
                      }`}
                    >
                      {box}
                    </button>
                  ))}
                </div>
              </div>

              {/* Mini CPU Budget & Saved Custom Pedals */}
              <div className="rounded bezel-recess border border-[#2a3342] p-1.5 space-y-1">
                <div className="flex items-center justify-between text-[8px] font-mono uppercase">
                  <span className="text-slate-400">ENCLOSURE CPU BUDGET</span>
                  <span
                    className={
                      cpuBudget.level === 'critical'
                        ? 'text-red-400 font-bold'
                        : cpuBudget.level === 'warning'
                          ? 'text-amber-300 font-bold'
                          : 'text-emerald-300 font-bold'
                    }
                  >
                    {cpuBudget.percent}% / 100%
                  </span>
                </div>
                <div className="h-1.5 rounded bg-[#080b10] overflow-hidden">
                  <div
                    style={{ width: `${cpuBudget.clampedPercent}%` }}
                    className={`h-full ${
                      cpuBudget.level === 'critical'
                        ? 'bg-red-500'
                        : cpuBudget.level === 'warning'
                          ? 'bg-amber-400'
                          : 'bg-emerald-500'
                    }`}
                  />
                </div>
              </div>

              {customPedals.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[7.5px] font-mono uppercase tracking-wider text-slate-400">
                    SAVED CUSTOM PEDALS ({customPedals.length})
                  </div>
                  <div className="max-h-[68px] overflow-y-auto hw-scroll space-y-1">
                    {customPedals.map((cp) => (
                      <div
                        key={cp.id}
                        className={`flex items-center justify-between gap-1 px-1.5 py-1 rounded border text-[9px] font-mono ${
                          workbench.id === cp.id
                            ? 'bg-[#2a2417] border-[#d7b16a]/70 text-amber-100'
                            : 'bg-[#161c26] border-[#2a3343] text-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onOpenBuilder(cp)}
                          className="flex-1 text-left truncate cursor-pointer hover:text-amber-200"
                          title="Edit in full Custom Pedal Builder"
                        >
                          {cp.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => onInsertModel(`custom:${cp.id}`)}
                          title="Mount custom pedal onto the serpentine board"
                          className="px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/45 text-[7.5px] text-emerald-200 cursor-pointer"
                        >
                          +BOARD
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Actions: Open Full Workbench, Save, Erase */}
              <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => onOpenBuilder(workbench)}
                  className="col-span-2 py-1.5 rounded hw-btn-amber border border-amber-400/50 text-[9px] font-display font-bold tracking-[0.1em] uppercase text-amber-100 cursor-pointer"
                >
                  OPEN WORKBENCH
                </button>
                <button
                  type="button"
                  onClick={onSaveCustomPedal}
                  className="py-1.5 rounded hw-btn-green border border-emerald-400/45 text-[9px] font-display font-bold tracking-[0.08em] uppercase text-emerald-100 cursor-pointer"
                >
                  SAVE
                </button>
                <button
                  type="button"
                  disabled={!isWorkbenchSaved}
                  onClick={() => onEraseCustomPedal(workbench.id)}
                  className={`py-1.5 rounded hw-btn border border-[#4f2e34] text-[9px] font-display font-bold tracking-[0.08em] uppercase ${
                    isWorkbenchSaved
                      ? 'text-red-300 cursor-pointer'
                      : 'text-slate-600 opacity-45 cursor-not-allowed'
                  }`}
                >
                  ERASE
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

/* ==================== BUILDER VIEW INSPECTOR ==================== */

function BuilderInspector({
  selection,
  workbench,
  cpuBudget,
  oversampling,
  ecoShedEnabled,
  onSelect,
  onUpdateWorkbench,
  onMoveAssignedKnob,
  onRemoveAssignedKnob,
  onMoveAssignedSwitch,
  onRemoveAssignedSwitch,
  onToggleEcoShed,
}: {
  selection: SelectionTarget;
  workbench: CustomPedalDefinition;
  cpuBudget: CpuBudgetReport;
  oversampling: OversamplingMode;
  ecoShedEnabled: boolean;
  onSelect: (target: SelectionTarget) => void;
  onUpdateWorkbench: (
    updater: (prev: CustomPedalDefinition) => CustomPedalDefinition,
  ) => void;
  onMoveAssignedKnob: (fromIndex: number, direction: -1 | 1) => void;
  onRemoveAssignedKnob: (slotIndex: number) => void;
  onMoveAssignedSwitch: (fromIndex: number, direction: -1 | 1) => void;
  onRemoveAssignedSwitch: (slotIndex: number) => void;
  onToggleEcoShed: () => void;
}) {
  const [slotsOpen, setSlotsOpen] = useState(true);

  const selectedKnob =
    selection.type === 'builder-knob'
      ? workbench.assignedKnobs[selection.slotIndex] ?? null
      : null;
  const selectedSwitch =
    selection.type === 'builder-switch'
      ? workbench.assignedSwitches[selection.slotIndex] ?? null
      : null;

  const placedKnobs = workbench.assignedKnobs
    .map((k, idx) => (k ? { knob: k, idx } : null))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const placedSwitches = workbench.assignedSwitches
    .map((s, idx) => (s ? { sw: s, idx } : null))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return (
    <aside className="w-[314px] h-full flex flex-col rack-panel rounded-md border border-[#3a332b] overflow-hidden shrink-0">
      <div className="px-3.5 py-2 border-b border-[#3a332b] bg-gradient-to-b from-[#28303d] to-[#1a202a] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <RackScrew />
          <h2 className="font-display text-[13px] font-bold tracking-[0.14em] uppercase text-[#f2d79c]">
            BUILDER INSPECTOR &amp; CPU
          </h2>
        </div>
        <RackScrew />
      </div>

      <div className="flex-1 p-3 flex flex-col gap-2.5 overflow-y-auto hw-scroll min-h-0">
        {/* 1. WEIGHTED CPU BUDGET METER */}
        <div
          className={`p-2.5 rounded border ${
            cpuBudget.level === 'critical'
              ? 'bg-[#2a1417] border-red-500/75'
              : cpuBudget.level === 'warning'
                ? 'bg-[#292214] border-amber-400/70'
                : 'bezel-recess border-[#2e3746]'
          }`}
        >
          <div className="flex items-center justify-between text-[9px] font-mono uppercase mb-1.5">
            <span className="text-slate-300 font-bold tracking-wider">WEIGHTED CPU BUDGET</span>
            <span
              className={`font-bold tabular-nums text-[11px] ${
                cpuBudget.level === 'critical'
                  ? 'text-red-400'
                  : cpuBudget.level === 'warning'
                    ? 'text-amber-300'
                    : 'text-emerald-300'
              }`}
            >
              {cpuBudget.percent}% / 100%
            </span>
          </div>

          <div className="relative h-3 rounded-[3px] bg-[#080b10] border border-[#2d3645] overflow-hidden">
            <div
              style={{ width: `${cpuBudget.clampedPercent}%` }}
              className={`h-full transition-all duration-200 ${
                cpuBudget.level === 'critical'
                  ? 'bg-gradient-to-r from-amber-500 via-red-500 to-red-400'
                  : cpuBudget.level === 'warning'
                    ? 'bg-gradient-to-r from-emerald-500 via-amber-400 to-amber-300'
                    : 'bg-gradient-to-r from-emerald-600 to-emerald-400'
              }`}
            />
            <span
              aria-hidden="true"
              style={{ left: '75%' }}
              className="absolute inset-y-0 w-[1.5px] bg-amber-300/80"
            />
            <span
              aria-hidden="true"
              style={{ left: '85%' }}
              className="absolute inset-y-0 w-[1.5px] bg-red-400"
            />
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-1 text-[8px] font-mono uppercase">
            <span className="text-slate-400">
              {cpuBudget.autoShedActive
                ? 'AUTO-SHED -> ECO 2x'
                : cpuBudget.percent >= 100
                  ? 'BUDGET FULL — DROPS BLOCKED'
                  : cpuBudget.level === 'warning'
                    ? 'WARN 75–85% THRESHOLD'
                    : `SHARED: ${oversampling === 'hq4x' ? 'HQ 4x' : 'ECO 2x'}`}
            </span>
            <button
              type="button"
              onClick={onToggleEcoShed}
              className={`px-1.5 py-0.5 rounded border text-[8px] font-bold cursor-pointer ${
                ecoShedEnabled
                  ? 'bg-emerald-950/60 border-emerald-500/60 text-emerald-300'
                  : 'bg-[#171c25] border-[#374152] text-slate-400'
              }`}
            >
              SHED: {ecoShedEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        {/* 2. COLLAPSIBLE LIVE ASSIGNED CONTROLS LIST */}
        <div className="rounded bezel-recess border border-[#2c3545] overflow-hidden">
          <button
            type="button"
            onClick={() => setSlotsOpen((prev) => !prev)}
            aria-expanded={slotsOpen}
            className="w-full px-2.5 py-1.5 bg-[#171d27] hover:bg-[#1e2633] flex items-center justify-between text-[8.5px] font-mono uppercase tracking-wider text-slate-300 cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <span className="text-[#f2d79c]">{slotsOpen ? '▾' : '▸'}</span>
              <span>ASSIGNED CONTROLS ({placedKnobs.length + placedSwitches.length})</span>
            </span>
            <span className="text-slate-500">REORDER / REMOVE</span>
          </button>

          {slotsOpen && (
            <div className="p-2 border-t border-[#252d3b]">
              {placedKnobs.length === 0 && placedSwitches.length === 0 ? (
                <div className="py-2 text-center text-[9.5px] font-mono text-slate-500">
                  Chassis is empty. Expand any block on the left and drag knobs or switches onto bores.
                </div>
              ) : (
                <div className="max-h-[142px] overflow-y-auto hw-scroll space-y-1 pr-0.5">
                  {placedKnobs.map(({ knob, idx }) => {
                    const active = selection.type === 'builder-knob' && selection.slotIndex === idx;
                    return (
                      <div
                        key={`ak_${idx}`}
                        className={`flex items-center justify-between gap-1 px-1.5 py-1 rounded border text-[9.5px] font-mono ${
                          active
                            ? 'bg-[#2a2417] border-amber-400/75 text-amber-100'
                            : 'bg-[#151a23] border-[#293242] text-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelect({ type: 'builder-knob', slotIndex: idx })}
                          className="flex-1 text-left truncate cursor-pointer"
                        >
                          <span className="text-amber-300/90 mr-1">K{idx + 1}</span>
                          {knob.label} <span className="text-slate-400">{knob.subLabel}</span>
                        </button>
                        <span className="text-[8px] text-slate-400 tabular-nums">{knob.cpuCost}%</span>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onMoveAssignedKnob(idx, -1)}
                          title="Move Left / Up"
                          className="w-4 h-4 rounded bg-[#222936] text-[9px] disabled:opacity-30 cursor-pointer flex items-center justify-center"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          disabled={idx === workbench.assignedKnobs.length - 1}
                          onClick={() => onMoveAssignedKnob(idx, 1)}
                          title="Move Right / Down"
                          className="w-4 h-4 rounded bg-[#222936] text-[9px] disabled:opacity-30 cursor-pointer flex items-center justify-center"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveAssignedKnob(idx)}
                          title="Remove Knob"
                          className="w-4 h-4 rounded bg-[#2c191c] text-red-300 hover:bg-red-900/70 text-[10px] cursor-pointer flex items-center justify-center"
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}

                  {placedSwitches.map(({ sw, idx }) => {
                    const active = selection.type === 'builder-switch' && selection.slotIndex === idx;
                    return (
                      <div
                        key={`asw_${idx}`}
                        className={`flex items-center justify-between gap-1 px-1.5 py-1 rounded border text-[9.5px] font-mono ${
                          active
                            ? 'bg-[#2a2417] border-amber-400/75 text-amber-100'
                            : 'bg-[#151a23] border-[#293242] text-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelect({ type: 'builder-switch', slotIndex: idx })}
                          className="flex-1 text-left truncate cursor-pointer"
                        >
                          <span className="text-emerald-300/90 mr-1">SW{idx + 1}</span>
                          {sw.label}
                        </button>
                        <span className="text-[8px] text-slate-400 tabular-nums">{sw.cpuCost}%</span>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onMoveAssignedSwitch(idx, -1)}
                          title="Move Left"
                          className="w-4 h-4 rounded bg-[#222936] text-[9px] disabled:opacity-30 cursor-pointer flex items-center justify-center"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          disabled={idx === workbench.assignedSwitches.length - 1}
                          onClick={() => onMoveAssignedSwitch(idx, 1)}
                          title="Move Right"
                          className="w-4 h-4 rounded bg-[#222936] text-[9px] disabled:opacity-30 cursor-pointer flex items-center justify-center"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveAssignedSwitch(idx)}
                          title="Remove Switch"
                          className="w-4 h-4 rounded bg-[#2c191c] text-red-300 hover:bg-red-900/70 text-[10px] cursor-pointer flex items-center justify-center"
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 3. SELECTED CONTROL TUNING */}
        {selectedKnob && selection.type === 'builder-knob' ? (
          <div className="flex-1 flex flex-col justify-between gap-2 pt-1 border-t border-[#28303e]">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[8px] font-mono uppercase tracking-wider text-[#d8b778] truncate">
                  SLOT K{selection.slotIndex + 1} • {selectedKnob.sourceModelName}
                </div>
                <div className="font-display text-[17px] font-bold uppercase tracking-wider text-slate-100 truncate leading-tight">
                  {selectedKnob.label}
                </div>
                <div className="text-[7.5px] font-mono text-slate-400 truncate">
                  APVTS: {selectedKnob.dspBinding.apvtsId} • {selectedKnob.min}–{selectedKnob.max}
                  {selectedKnob.unit ? ` ${selectedKnob.unit}` : ''}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {CAP_SWATCHES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    title={c.label}
                    style={{ backgroundColor: c.hex }}
                    onClick={() =>
                      onUpdateWorkbench((prev) => ({
                        ...prev,
                        assignedKnobs: prev.assignedKnobs.map((item, i) =>
                          i === selection.slotIndex && item
                            ? { ...item, capColor: c.id }
                            : item,
                        ),
                      }))
                    }
                    className={`w-3.5 h-3.5 rounded-full cursor-pointer border ${
                      selectedKnob.capColor === c.id
                        ? 'border-amber-300 ring-1 ring-amber-400 scale-110'
                        : 'border-black/70'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 place-items-center">
              <HardwareKnob
                variant="machined"
                size={54}
                value={selectedKnob.value}
                defaultValue={0.5}
                label="VALUE / RATE"
                readout={formatKnobPhysicalValue(
                  selectedKnob.value,
                  selectedKnob.min,
                  selectedKnob.max,
                  selectedKnob.curve,
                  selectedKnob.unit,
                )}
                onChange={(v) =>
                  onUpdateWorkbench((prev) => ({
                    ...prev,
                    assignedKnobs: prev.assignedKnobs.map((item, i) =>
                      i === selection.slotIndex && item ? { ...item, value: v } : item,
                    ),
                  }))
                }
              />
              <HardwareKnob
                variant="machined"
                size={54}
                value={selectedKnob.depth}
                defaultValue={0.65}
                label="DEPTH / INTENSITY"
                readout={`${Math.round(selectedKnob.depth * 100)}%`}
                onChange={(v) =>
                  onUpdateWorkbench((prev) => ({
                    ...prev,
                    assignedKnobs: prev.assignedKnobs.map((item, i) =>
                      i === selection.slotIndex && item ? { ...item, depth: v } : item,
                    ),
                  }))
                }
              />
              <HardwareKnob
                variant="machined"
                size={52}
                value={(selectedKnob.smoothingMs - 5) / 45}
                defaultValue={15 / 45}
                label="SMOOTHING"
                readout={`${Math.round(selectedKnob.smoothingMs)}ms`}
                onChange={(v) =>
                  onUpdateWorkbench((prev) => ({
                    ...prev,
                    assignedKnobs: prev.assignedKnobs.map((item, i) =>
                      i === selection.slotIndex && item
                        ? { ...item, smoothingMs: Math.round(5 + v * 45) }
                        : item,
                    ),
                  }))
                }
              />
              <div className="flex flex-col items-center gap-2">
                <ChromeToggleSwitch
                  title="WAVEFORM"
                  options={['Sine', 'Tri', 'Sqr']}
                  activeIndex={WAVEFORMS.indexOf(selectedKnob.waveform)}
                  onChange={(idx) =>
                    onUpdateWorkbench((prev) => ({
                      ...prev,
                      assignedKnobs: prev.assignedKnobs.map((item, i) =>
                        i === selection.slotIndex && item
                          ? { ...item, waveform: WAVEFORMS[idx] ?? 'sine' }
                          : item,
                      ),
                    }))
                  }
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-1.5 px-1.5 py-1 rounded bg-[#10141c] border border-[#293242]">
              <span className="text-[8px] font-mono uppercase tracking-wider text-slate-400">
                TAPER CURVE
              </span>
              <div className="flex items-center gap-1">
                {CURVES.map((curve) => {
                  const active = selectedKnob.curve === curve;
                  return (
                    <button
                      key={curve}
                      type="button"
                      onClick={() =>
                        onUpdateWorkbench((prev) => ({
                          ...prev,
                          assignedKnobs: prev.assignedKnobs.map((item, i) =>
                            i === selection.slotIndex && item ? { ...item, curve } : item,
                          ),
                        }))
                      }
                      className={`px-1.5 py-0.5 rounded text-[8px] font-mono font-bold uppercase cursor-pointer border ${
                        active
                          ? 'bg-[#352b1a] border-[#d8b778]/80 text-[#f3dfb4]'
                          : 'bg-[#171d27] border-[#2e3748] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {curve === 'linear' ? 'LIN' : curve.toUpperCase()}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateWorkbench((prev) => ({
                    ...prev,
                    assignedKnobs: prev.assignedKnobs.map((item, i) =>
                      i === selection.slotIndex && item
                        ? { ...item, lfoSync: item.lfoSync === 'sync' ? 'free' : 'sync' }
                        : item,
                    ),
                  }))
                }
                className="flex-1 py-1.5 rounded hw-btn border border-[#3e485b] text-[9.5px] font-mono font-bold uppercase text-amber-200 cursor-pointer"
              >
                LFO: {selectedKnob.lfoSync === 'sync' ? 'TEMPO SYNC' : 'FREE HZ'}
              </button>
              <button
                type="button"
                onClick={() => onRemoveAssignedKnob(selection.slotIndex)}
                className="px-3 py-1.5 rounded hw-btn border border-[#4f2e34] text-[9.5px] font-mono font-bold uppercase text-red-300 cursor-pointer"
              >
                REMOVE
              </button>
            </div>
          </div>
        ) : selectedSwitch && selection.type === 'builder-switch' ? (
          <div className="flex-1 flex flex-col justify-between gap-3 pt-2 border-t border-[#28303e]">
            <div>
              <div className="text-[8px] font-mono uppercase tracking-wider text-emerald-300">
                SLOT SW{selection.slotIndex + 1} • {selectedSwitch.sourceModelName}
              </div>
              <div className="font-display text-[18px] font-bold uppercase tracking-wider text-slate-100">
                {selectedSwitch.label}
              </div>
              <div className="text-[7.5px] font-mono text-slate-400 truncate">
                APVTS: {selectedSwitch.dspBinding.apvtsId}
              </div>
            </div>

            <div className="py-3 flex justify-center">
              <ChromeToggleSwitch
                title="3-WAY POSITION"
                options={selectedSwitch.options}
                activeIndex={selectedSwitch.activeIndex}
                onChange={(idx) =>
                  onUpdateWorkbench((prev) => ({
                    ...prev,
                    assignedSwitches: prev.assignedSwitches.map((item, i) =>
                      i === selection.slotIndex && item
                        ? { ...item, activeIndex: idx as 0 | 1 | 2 }
                        : item,
                    ),
                  }))
                }
              />
            </div>

            <button
              type="button"
              onClick={() => onRemoveAssignedSwitch(selection.slotIndex)}
              className="w-full py-2 rounded hw-btn border border-[#4f2e34] text-[10px] font-display font-bold tracking-[0.12em] uppercase text-red-300 cursor-pointer"
            >
              REMOVE SWITCH
            </button>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center text-center px-3 text-[10px] font-mono text-slate-400 leading-relaxed">
            Click any placed knob or switch on the enclosure (or in the list above) to fine-tune its cap color, taper curve, depth, smoothing, waveform, and sync.
          </div>
        )}
      </div>
    </aside>
  );
}
