import React, { useState } from 'react';
import { CATALOG_BY_ID, CatalogModel, ExpandableControlSpec } from '../dsp/catalog';
import { CpuBudgetReport } from '../dsp/cpuBudget';
import {
  BoxStyleId,
  CHASSIS_FINISHES,
  ChassisFinishId,
  CustomPedalDefinition,
  SelectionTarget,
} from '../state/presetSchema';
import {
  ChromeToggleSwitch,
  CornerChassisScrews,
  HardwareKnob,
  JewelLed,
  RackScrew,
} from './HardwareControls';

interface EnclosureBuilderViewProps {
  workbench: CustomPedalDefinition;
  cpuBudget: CpuBudgetReport;
  selection: SelectionTarget;
  isSavedInLibrary: boolean;
  budgetAlert: string | null;
  onSelect: (target: SelectionTarget) => void;
  onUpdateWorkbench: (
    updater: (prev: CustomPedalDefinition) => CustomPedalDefinition,
  ) => void;
  onSetFinish: (finish: ChassisFinishId) => void;
  onSetBoxStyle: (box: BoxStyleId) => void;
  onSetKnobSlotCount: (count: 2 | 3 | 4 | 6) => void;
  onSetSwitchSlotCount: (count: 0 | 1 | 2 | 3) => void;
  onDropKnobPart: (slotIndex: number, model: CatalogModel, part: ExpandableControlSpec) => void;
  onDropSwitchPart: (slotIndex: number, model: CatalogModel, part: ExpandableControlSpec) => void;
  onSaveCustomPedal: () => void;
  onEraseCustomPedal: () => void;
  onNewEmpty: () => void;
  onAddCurrentToBoard: () => void;
}

const FINISH_CLASS: Record<ChassisFinishId, string> = {
  'raw-aluminum': 'finish-raw-aluminum',
  'powder-charcoal': 'finish-powder-charcoal',
  'powder-oxblood': 'finish-powder-oxblood',
  'powder-green': 'finish-powder-green',
  'powder-cobalt': 'finish-powder-cobalt',
  'powder-cream': 'finish-powder-cream',
  'relic-patina': 'finish-relic-patina',
};

const BOX_DIMENSIONS: Record<BoxStyleId, { width: number; minHeight: number; subtitle: string }> = {
  '1590B': { width: 470, minHeight: 416, subtitle: 'COMPACT DIE-CAST' },
  '1590BB': { width: 612, minHeight: 416, subtitle: 'STANDARD WIDE' },
  '1590XX': { width: 736, minHeight: 424, subtitle: 'STUDIO MULTI-BOX' },
};

export function EnclosureBuilderView({
  workbench,
  cpuBudget,
  selection,
  isSavedInLibrary,
  budgetAlert,
  onSelect,
  onUpdateWorkbench,
  onSetFinish,
  onSetBoxStyle,
  onSetKnobSlotCount,
  onSetSwitchSlotCount,
  onDropKnobPart,
  onDropSwitchPart,
  onSaveCustomPedal,
  onEraseCustomPedal,
  onNewEmpty,
  onAddCurrentToBoard,
}: EnclosureBuilderViewProps) {
  const [hoverKnobIdx, setHoverKnobIdx] = useState<number | null>(null);
  const [hoverSwitchIdx, setHoverSwitchIdx] = useState<number | null>(null);
  const [saveFlash, setSaveFlash] = useState(false);

  const finishMeta =
    CHASSIS_FINISHES.find((f) => f.id === workbench.chassisFinish) ?? CHASSIS_FINISHES[0];
  const isLight = finishMeta.isLightSurface;
  const boxSpec = BOX_DIMENSIONS[workbench.boxStyle];

  const assignedKnobList = workbench.assignedKnobs.filter(
    (k): k is NonNullable<typeof k> => Boolean(k),
  );
  const assignedSwitchList = workbench.assignedSwitches.filter(
    (s): s is NonNullable<typeof s> => Boolean(s),
  );

  const routingChainText =
    assignedKnobList.length > 0 || assignedSwitchList.length > 0
      ? [
          ...assignedKnobList.map((k) => `${k.label} (${k.sourceModelName})`),
          ...assignedSwitchList.map((s) => s.label),
        ].join(' → ')
      : 'EMPTY CHASSIS — DRAG INDIVIDUAL KNOBS & SWITCHES FROM LEFT PICKER';

  const handleKnobBoreDrop = (e: React.DragEvent, slotIndex: number) => {
    e.preventDefault();
    e.stopPropagation();
    setHoverKnobIdx(null);
    const raw = e.dataTransfer.getData('application/x-frankein-drag');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as {
        kind: string;
        modelId: string;
        part: ExpandableControlSpec;
      };
      if (payload.kind !== 'builder-knob-part') return;
      const model = CATALOG_BY_ID[payload.modelId];
      if (model && payload.part) {
        onDropKnobPart(slotIndex, model, payload.part);
      }
    } catch {
      // ignore
    }
  };

  const handleSwitchBoreDrop = (e: React.DragEvent, slotIndex: number) => {
    e.preventDefault();
    e.stopPropagation();
    setHoverSwitchIdx(null);
    const raw = e.dataTransfer.getData('application/x-frankein-drag');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as {
        kind: string;
        modelId: string;
        part: ExpandableControlSpec;
      };
      if (payload.kind !== 'builder-switch-part') return;
      const model = CATALOG_BY_ID[payload.modelId];
      if (model && payload.part) {
        onDropSwitchPart(slotIndex, model, payload.part);
      }
    } catch {
      // ignore
    }
  };

  const triggerSave = () => {
    onSaveCustomPedal();
    setSaveFlash(true);
    window.setTimeout(() => setSaveFlash(false), 1100);
  };

  const knobGridCols =
    workbench.knobSlotCount === 6
      ? 'grid-cols-3'
      : workbench.knobSlotCount === 4
        ? 'grid-cols-4'
        : workbench.knobSlotCount === 3
          ? 'grid-cols-3'
          : 'grid-cols-2';

  const knobSize = workbench.knobSlotCount === 6 ? 58 : workbench.boxStyle === '1590B' ? 56 : 68;

  return (
    <section className="h-full flex flex-col rack-panel rounded-md border border-[#2f3746] overflow-hidden min-w-0">
      {/* Top Chassis Customization Toolbar */}
      <div className="px-3.5 py-2 border-b border-[#2b3342] bg-gradient-to-b from-[#252c38] to-[#1a202a] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 shrink-0">
          <RackScrew />
          <h2 className="font-display text-[13px] font-bold tracking-[0.14em] uppercase text-[#eef1f6] whitespace-nowrap">
            CUSTOM ENCLOSURE WORKBENCH
          </h2>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap justify-end">
          {/* Finish Swatches */}
          <div className="flex items-center gap-1 px-2 py-1 rounded bezel-recess border border-[#2e3746]">
            <span className="text-[8px] font-mono text-slate-400 uppercase mr-1">FINISH</span>
            {CHASSIS_FINISHES.map((fin) => {
              const active = workbench.chassisFinish === fin.id;
              return (
                <button
                  key={fin.id}
                  type="button"
                  title={fin.name}
                  onClick={() => onSetFinish(fin.id)}
                  style={{ backgroundColor: fin.swatch }}
                  className={`w-4 h-4 rounded-full cursor-pointer transition-transform border ${
                    active
                      ? 'border-amber-300 ring-2 ring-amber-400/70 scale-110'
                      : 'border-black/70 hover:scale-105'
                  }`}
                />
              );
            })}
          </div>

          {/* Box Style */}
          <div className="flex items-center gap-0.5 p-0.5 rounded bezel-recess border border-[#2e3746]">
            {(['1590B', '1590BB', '1590XX'] as BoxStyleId[]).map((box) => (
              <button
                key={box}
                type="button"
                onClick={() => onSetBoxStyle(box)}
                className={`px-1.5 py-0.5 rounded-[2px] text-[8.5px] font-mono font-bold cursor-pointer transition-colors ${
                  workbench.boxStyle === box
                    ? 'bg-[#3b301c] text-amber-200 border border-amber-400/60'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {box}
              </button>
            ))}
          </div>

          {/* Knob Slot Count */}
          <div className="flex items-center gap-0.5 p-0.5 rounded bezel-recess border border-[#2e3746]">
            <span className="text-[8px] font-mono text-slate-400 px-1">KNOBS</span>
            {([2, 3, 4, 6] as (2 | 3 | 4 | 6)[]).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onSetKnobSlotCount(n)}
                className={`w-5 py-0.5 rounded-[2px] text-[8.5px] font-mono font-bold cursor-pointer ${
                  workbench.knobSlotCount === n
                    ? 'bg-[#2a384a] text-amber-200 border border-amber-400/55'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {n}
              </button>
            ))}
          </div>

          {/* Switch Slot Count */}
          <div className="flex items-center gap-0.5 p-0.5 rounded bezel-recess border border-[#2e3746]">
            <span className="text-[8px] font-mono text-slate-400 px-1">SW</span>
            {([0, 1, 2, 3] as (0 | 1 | 2 | 3)[]).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onSetSwitchSlotCount(n)}
                className={`w-5 py-0.5 rounded-[2px] text-[8.5px] font-mono font-bold cursor-pointer ${
                  workbench.switchSlotCount === n
                    ? 'bg-[#2a384a] text-amber-200 border border-amber-400/55'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {n}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onNewEmpty}
            title="Reset to a blank empty metal chassis"
            className="px-2 py-1 rounded hw-btn border border-[#3e485a] text-[8.5px] font-mono font-bold uppercase text-slate-200 hover:text-amber-200 cursor-pointer"
          >
            NEW EMPTY
          </button>
        </div>
      </div>

      {/* Main Enclosure Bench Area */}
      <div className="flex-1 p-4 flex flex-col items-center justify-center relative min-h-0 overflow-hidden bg-[radial-gradient(ellipse_75%_65%_at_50%_45%,#1c2330_0%,#0e1219_100%)]">
        {/* Inline CPU Budget Warning / Hard-Block Banner */}
        {budgetAlert && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 rounded bg-[#3b1518] border border-red-400/80 text-[10px] font-mono font-bold text-red-100 shadow-[0_8px_20px_rgba(0,0,0,0.65)]">
            {budgetAlert}
          </div>
        )}

        {/* Background extruded mounting rail accents */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-10 top-6 h-4 pedal-rail rounded-sm opacity-45"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-10 bottom-6 h-4 pedal-rail rounded-sm opacity-45"
        />

        {/* Physical Enclosure with Side 1/4" TRS Jacks */}
        <div className="relative flex items-center justify-center">
          {/* Left Side 1/4" IN Barrel Jack */}
          <div className="flex items-center -mr-[2px] z-10">
            <div className="w-3.5 h-11 rounded-l-[3px] bg-gradient-to-b from-[#d9e0e9] via-[#8691a2] to-[#39414e] border border-[#11151c] shadow-md" />
            <div className="w-2.5 h-14 bg-gradient-to-b from-[#eef2f6] via-[#9aa4b4] to-[#4b5463] border-y border-l border-[#181d25]" />
          </div>

          {/* Chamfered Die-Cast Metal Stompbox Chassis */}
          <div
            style={{ width: boxSpec.width, minHeight: boxSpec.minHeight }}
            className={`relative rounded-[18px] ${FINISH_CLASS[workbench.chassisFinish]} aluminum-enclosure micro-grain border-2 border-black/55 px-7 py-5 flex flex-col justify-between transition-all duration-200`}
          >
            {/* 4 Corner Recessed Mounting Screws */}
            <CornerChassisScrews inset={12} size={11} lightSurface={isLight} />

            {/* Side IN / OUT Silkscreen Labels */}
            <span
              className={`absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold tracking-widest ${
                isLight ? 'text-[#252c36]' : 'text-slate-200/80'
              }`}
            >
              IN
            </span>
            <span
              className={`absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold tracking-widest ${
                isLight ? 'text-[#252c36]' : 'text-slate-200/80'
              }`}
            >
              OUT
            </span>

            {/* Engraved Chassis Title Plate */}
            <div className="text-center pb-1">
              <div
                className={`font-display text-[20px] font-bold tracking-[0.16em] uppercase leading-none ${
                  isLight ? 'text-[#1c232d]' : 'text-[#f3efe5]'
                }`}
              >
                {workbench.name.trim() || 'EMPTY CUSTOM ENCLOSURE'}
              </div>
              <div
                className={`text-[8.5px] font-mono uppercase tracking-[0.2em] mt-1 ${
                  isLight ? 'text-[#444e5c]' : 'text-slate-300/75'
                }`}
              >
                {workbench.boxStyle} • {finishMeta.name} • {boxSpec.subtitle}
              </div>
            </div>

            {/* DRAGGABLE KNOB MOUNTING BORES */}
            <div
              className={`grid ${knobGridCols} gap-x-4 gap-y-3 place-items-center my-2 px-3`}
            >
              {workbench.assignedKnobs.map((knob, idx) => {
                const isSelected =
                  selection.type === 'builder-knob' && selection.slotIndex === idx;
                const isHover = hoverKnobIdx === idx;

                return (
                  <div
                    key={`kbore_${idx}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setHoverKnobIdx(idx);
                    }}
                    onDragLeave={() => {
                      if (hoverKnobIdx === idx) setHoverKnobIdx(null);
                    }}
                    onDrop={(e) => handleKnobBoreDrop(e, idx)}
                    onClick={() => onSelect({ type: 'builder-knob', slotIndex: idx })}
                    className={`rounded-xl p-1.5 flex flex-col items-center justify-center transition-all ${
                      isHover
                        ? 'bg-amber-400/25 ring-2 ring-amber-400 scale-105'
                        : isSelected && !knob
                          ? 'ring-2 ring-amber-400/80'
                          : ''
                    }`}
                  >
                    {knob ? (
                      <HardwareKnob
                        variant="fluted"
                        flutedColor={knob.capColor}
                        size={knobSize}
                        value={knob.value}
                        defaultValue={0.5}
                        label={knob.label}
                        subLabel={knob.subLabel}
                        selected={isSelected}
                        lightSurface={isLight}
                        onSelect={() => onSelect({ type: 'builder-knob', slotIndex: idx })}
                        onChange={(v) =>
                          onUpdateWorkbench((prev) => ({
                            ...prev,
                            assignedKnobs: prev.assignedKnobs.map((item, i) =>
                              i === idx && item ? { ...item, value: v } : item,
                            ),
                          }))
                        }
                      />
                    ) : (
                      <div className="flex flex-col items-center">
                        <div
                          style={{ width: knobSize, height: knobSize }}
                          className={`rounded-full border-2 border-dashed flex flex-col items-center justify-center transition-colors ${
                            isLight
                              ? 'border-[#4a5566]/65 bg-black/15 text-[#232b36]'
                              : 'border-slate-400/45 bg-black/35 text-slate-300'
                          }`}
                        >
                          <span className="w-4 h-4 rounded-full bg-[#0c0f14] border border-white/20 shadow-inner mb-0.5" />
                          <span className="text-[7.5px] font-mono font-bold uppercase tracking-wider">
                            DROP KNOB
                          </span>
                        </div>
                        <span
                          className={`mt-1 text-[8.5px] font-mono uppercase tracking-wider ${
                            isLight ? 'text-[#39424f]' : 'text-slate-400'
                          }`}
                        >
                          SLOT K{idx + 1}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* DRAGGABLE MINI-TOGGLE SWITCH BORES */}
            {workbench.switchSlotCount > 0 && (
              <div className="flex items-center justify-center gap-7 my-1">
                {workbench.assignedSwitches.map((sw, idx) => {
                  const isSelected =
                    selection.type === 'builder-switch' && selection.slotIndex === idx;
                  const isHover = hoverSwitchIdx === idx;

                  return (
                    <div
                      key={`swbore_${idx}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setHoverSwitchIdx(idx);
                      }}
                      onDragLeave={() => {
                        if (hoverSwitchIdx === idx) setHoverSwitchIdx(null);
                      }}
                      onDrop={(e) => handleSwitchBoreDrop(e, idx)}
                      onClick={() => onSelect({ type: 'builder-switch', slotIndex: idx })}
                      className={`px-2.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                        isHover
                          ? 'bg-amber-400/25 ring-2 ring-amber-400 scale-105'
                          : isSelected
                            ? 'ring-2 ring-amber-400/90 bg-black/10'
                            : ''
                      }`}
                    >
                      {sw ? (
                        <ChromeToggleSwitch
                          title={sw.label}
                          options={sw.options}
                          activeIndex={sw.activeIndex}
                          lightSurface={isLight}
                          onChange={(nextIdx) => {
                            onSelect({ type: 'builder-switch', slotIndex: idx });
                            onUpdateWorkbench((prev) => ({
                              ...prev,
                              assignedSwitches: prev.assignedSwitches.map((item, i) =>
                                i === idx && item
                                  ? { ...item, activeIndex: nextIdx as 0 | 1 | 2 }
                                  : item,
                              ),
                            }));
                          }}
                        />
                      ) : (
                        <div
                          className={`px-3 py-1.5 rounded-md border border-dashed flex items-center gap-2 ${
                            isLight
                              ? 'border-[#4a5566]/65 bg-black/12 text-[#232b36]'
                              : 'border-slate-400/45 bg-black/30 text-slate-300'
                          }`}
                        >
                          <span className="w-3.5 h-3.5 rounded-full bg-[#0d1117] border border-white/25 shadow-inner" />
                          <span className="text-[8px] font-mono font-bold uppercase tracking-wider whitespace-nowrap">
                            DROP SW {idx + 1}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Bottom Latching Chrome Footswitch + Amber Jewel Pilot Lamp */}
            <div className="pt-1 flex items-center justify-center gap-4">
              <div className="flex flex-col items-center">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateWorkbench((prev) => ({ ...prev, engaged: !prev.engaged }))
                  }
                  aria-label="Toggle Custom Enclosure Bypass"
                  className="w-11 h-11 rounded-full bg-gradient-to-b from-[#edf2f7] via-[#909baa] to-[#3f4857] border-2 border-[#171c24] shadow-[0_6px_12px_rgba(0,0,0,0.68),inset_0_1px_2px_rgba(255,255,255,0.85)] flex items-center justify-center cursor-pointer active:translate-y-[1px]"
                >
                  <span className="w-6 h-6 rounded-full bg-gradient-to-b from-[#ffffff] via-[#c7d0dc] to-[#5e6878] border border-[#3a4250] shadow-inner" />
                </button>
                <span
                  className={`mt-1 text-[8.5px] font-mono font-bold tracking-[0.14em] uppercase ${
                    isLight ? 'text-[#202731]' : 'text-slate-200'
                  }`}
                >
                  BYPASS / ENGAGE
                </span>
              </div>

              <div className="mb-3">
                <JewelLed active={workbench.engaged} color="amber" size={14} />
              </div>
            </div>
          </div>

          {/* Right Side 1/4" OUT Barrel Jack */}
          <div className="flex items-center -ml-[2px] z-10">
            <div className="w-2.5 h-14 bg-gradient-to-b from-[#eef2f6] via-[#9aa4b4] to-[#4b5463] border-y border-r border-[#181d25]" />
            <div className="w-3.5 h-11 rounded-r-[3px] bg-gradient-to-b from-[#d9e0e9] via-[#8691a2] to-[#39414e] border border-[#11151c] shadow-md" />
          </div>
        </div>
      </div>

      {/* Bottom Save / Erase + Internal Routing Bar */}
      <div className="px-4 py-2.5 border-t border-[#2b3342] bg-gradient-to-b from-[#1e2430] to-[#141820] flex flex-col gap-1.5 shrink-0">
        <div className="flex items-center gap-2">
          <label
            htmlFor="custom-pedal-name-input"
            className="text-[10px] font-display font-bold tracking-[0.12em] uppercase text-slate-300 whitespace-nowrap"
          >
            PEDAL NAME:
          </label>
          <input
            id="custom-pedal-name-input"
            type="text"
            value={workbench.name}
            onChange={(e) =>
              onUpdateWorkbench((prev) => ({ ...prev, name: e.target.value.toUpperCase() }))
            }
            maxLength={28}
            placeholder="ENTER CUSTOM PEDAL NAME..."
            className="flex-1 h-[32px] px-3 rounded lcd-recess border border-[#3a4456] text-[12px] font-mono font-semibold uppercase tracking-wider text-amber-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-400/75"
          />

          <button
            type="button"
            onClick={triggerSave}
            className="h-[32px] px-4 rounded hw-btn-green border border-emerald-400/45 text-[10.5px] font-display font-bold tracking-[0.12em] uppercase text-emerald-50 cursor-pointer whitespace-nowrap"
          >
            {saveFlash ? 'SAVED TO CATALOG' : 'SAVE CUSTOM PEDAL'}
          </button>

          <button
            type="button"
            onClick={onAddCurrentToBoard}
            title="Save this custom pedal and insert it straight onto the Pedalboard"
            className="h-[32px] px-3 rounded hw-btn-amber border border-amber-400/45 text-[10.5px] font-display font-bold tracking-[0.1em] uppercase text-amber-100 cursor-pointer whitespace-nowrap"
          >
            + TO BOARD
          </button>

          <button
            type="button"
            onClick={onEraseCustomPedal}
            disabled={!isSavedInLibrary}
            title={
              isSavedInLibrary
                ? 'Erase this custom pedal from localStorage'
                : 'Save the pedal first before erasing'
            }
            className={`h-[32px] px-3 rounded hw-btn border border-[#433238] text-[10px] font-display font-bold tracking-[0.1em] uppercase whitespace-nowrap ${
              isSavedInLibrary
                ? 'text-red-300 hover:border-red-400/70 cursor-pointer'
                : 'text-slate-500 opacity-50 cursor-not-allowed'
            }`}
          >
            ERASE
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 text-[9px] font-mono text-slate-400">
          <span className="truncate">
            <strong className="text-slate-300">INTERNAL ROUTING:</strong> {routingChainText}
          </span>
          <span
            className={`shrink-0 uppercase font-bold ${
              cpuBudget.level === 'critical'
                ? 'text-red-400'
                : cpuBudget.level === 'warning'
                  ? 'text-amber-300'
                  : 'text-emerald-300'
            }`}
          >
            ENCLOSURE DSP: {cpuBudget.percent}% ({cpuBudget.effectiveOversampling === 'hq4x' ? 'HQ 4x' : 'ECO 2x'})
          </span>
        </div>
      </div>
    </section>
  );
}
