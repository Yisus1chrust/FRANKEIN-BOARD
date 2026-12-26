import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CATALOG_BY_ID, CatalogModel, ExpandableControlSpec } from './dsp/catalog';
import { evaluateCustomEnclosureCpuBudget } from './dsp/cpuBudget';
import { audioEngine, AudioSourceMode, EngineTelemetry } from './dsp/engine';
import {
  createEmptyCustomPedal,
  DEFAULT_CAP_COLORS,
  resizeKnobSlots,
  resizeSwitchSlots,
} from './state/customPedals';
import { FACTORY_PRESETS } from './state/factoryPresets';
import {
  AssignedEnclosureKnob,
  AssignedEnclosureSwitch,
  BoxStyleId,
  ChainUnitInstance,
  ChassisFinishId,
  CustomPedalDefinition,
  FrankeinBoardPreset,
  GlobalRigParams,
  SelectionTarget,
  WorkspaceView,
} from './state/presetSchema';
import {
  eraseCustomPedalFromStorage,
  erasePresetFromStorage,
  loadActivePresetId,
  loadAllPresets,
  loadCustomPedals,
  saveActivePresetId,
  saveCustomPedalToStorage,
  savePresetToStorage,
} from './state/storage';
import { ComponentPicker } from './ui/ComponentPicker';
import { EnclosureBuilderView } from './ui/EnclosureBuilderView';
import { HelpModal } from './ui/HelpModal';
import { Inspector } from './ui/Inspector';
import { PedalboardView } from './ui/PedalboardView';
import { TopBar } from './ui/TopBar';

const STAGE_W = 1600;
const STAGE_H = 900;

declare global {
  interface Window {
    __JUCE__?: {
      setParameter?: (apvtsId: string, value: number, smoothingMs?: number) => void;
      syncState?: (payload: string) => void;
    };
    __FRANKEIN_NATIVE_METERS__?: { rms: number; peak: number; gr: number; latencyMs: number; t: number };
    __FRANKEIN_WEB__?: {
      applyPreset?: (preset: FrankeinBoardPreset) => void;
      getPreset?: () => FrankeinBoardPreset;
    };
  }
}

function buildApvtsMap(
  rig: FrankeinBoardPreset,
  workbench: CustomPedalDefinition,
): Record<string, number> {
  const map: Record<string, number> = {
    'global.inputGainDb': rig.global.inputGainDb,
    'global.masterMix': rig.global.masterMix,
    'global.outputTrimDb': rig.global.outputTrimDb,
    'global.bpm': rig.global.bpm,
    'global.oversampling': rig.global.oversampling === 'hq4x' ? 1 : 0,
    'global.ecoShedEnabled': rig.global.ecoShedEnabled ? 1 : 0,
    'global.limiterEnabled': rig.global.limiterEnabled ? 1 : 0,
    'global.limiterCeilingDb': rig.global.limiterCeilingDb,
    'global.lrBalance': rig.global.lrBalance,
    'global.dcBlockEnabled': rig.global.dcBlockEnabled ? 1 : 0,
    'global.monoBelowHz': rig.global.monoBelowHz,
    'workbench.engaged': workbench.engaged ? 1 : 0,
  };

  for (let i = 0; i < 6; i++) {
    const knob = workbench.assignedKnobs[i];
    map[`workbench.knob${i}.value`] = knob?.value ?? 0;
    map[`workbench.knob${i}.depth`] = knob?.depth ?? 0;
    map[`workbench.knob${i}.smoothingMs`] = knob?.smoothingMs ?? 18;
  }
  for (let i = 0; i < 3; i++) {
    const sw = workbench.assignedSwitches[i];
    map[`workbench.switch${i}.activeIndex`] = sw?.activeIndex ?? 0;
  }

  rig.chain.forEach((unit, idx) => {
    const base = `chain.${idx}`;
    map[`${base}.bypassed`] = unit.bypassed ? 1 : 0;
    map[`${base}.primary`] = unit.params.primary;
    map[`${base}.tone`] = unit.params.tone;
    map[`${base}.level`] = unit.params.level;
    map[`${base}.mix`] = unit.params.mix;
    map[`${base}.mode`] = unit.params.mode;
  });

  return map;
}

function clonePreset(p: FrankeinBoardPreset): FrankeinBoardPreset {
  return JSON.parse(JSON.stringify(p)) as FrankeinBoardPreset;
}

export default function App() {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [stageScale, setStageScale] = useState(1);

  const [presets, setPresets] = useState<FrankeinBoardPreset[]>(() => loadAllPresets());
  const [rig, setRig] = useState<FrankeinBoardPreset>(() => {
    const all = loadAllPresets();
    const activeId = loadActivePresetId();
    const found = all.find((p) => p.id === activeId) ?? all[0] ?? FACTORY_PRESETS[0];
    return clonePreset(found);
  });

  const [customPedals, setCustomPedals] = useState<CustomPedalDefinition[]>(() =>
    loadCustomPedals(),
  );
  // Builder always starts on a completely EMPTY brushed-metal chassis
  const [workbench, setWorkbench] = useState<CustomPedalDefinition>(() =>
    createEmptyCustomPedal(),
  );

  const [view, setView] = useState<WorkspaceView>('board');
  const [selection, setSelection] = useState<SelectionTarget>(() =>
    rig.chain.length > 0
      ? { type: 'chain-unit', instanceId: rig.chain[0].instanceId }
      : { type: 'none' },
  );
  const [helpOpen, setHelpOpen] = useState(false);
  const [builderSectionOpen, setBuilderSectionOpen] = useState(false);
  const [sourceMode, setSourceMode] = useState<AudioSourceMode>('off');
  const [audioNotice, setAudioNotice] = useState<string | null>(null);
  const [budgetAlert, setBudgetAlert] = useState<string | null>(null);

  const [telemetry, setTelemetry] = useState<EngineTelemetry>(() =>
    audioEngine.getTelemetry(),
  );
  const apvtsPrevRef = useRef<Record<string, number>>({});
  const nativeVuRef = useRef(-24);

  const customPedalsById = useMemo<Record<string, CustomPedalDefinition>>(() => {
    const map: Record<string, CustomPedalDefinition> = {
      ...(rig.embeddedCustomPedals ?? {}),
    };
    for (const cp of customPedals) {
      map[cp.id] = cp;
    }
    map[workbench.id] = workbench;
    return map;
  }, [customPedals, workbench, rig.embeddedCustomPedals]);

  const cpuBudget = useMemo(
    () =>
      evaluateCustomEnclosureCpuBudget(
        workbench,
        rig.global.oversampling,
        rig.global.ecoShedEnabled,
      ),
    [workbench, rig.global.oversampling, rig.global.ecoShedEnabled],
  );

  // Zero-scroll 16:9 aspect-locked ResizeObserver scaling
  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const recalc = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setStageScale(Math.min(w / STAGE_W, h / STAGE_H));
      }
    };
    recalc();
    const ro = new ResizeObserver(recalc);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Push APVTS rig + custom pedal definitions into live Web Audio DSP graph
  useEffect(() => {
    audioEngine.applyRigState(rig, customPedalsById, 0.018);
  }, [rig, customPedalsById]);

  // JUCE bridge sync for host automation + preset recall
  useEffect(() => {
    const map = buildApvtsMap(rig, workbench);
    const bridge = window.__JUCE__;
    if (bridge?.syncState) {
      // Self-contained rig for the native engine: embed every mounted custom pedal definition and
      // resolve each unit's catalog archetype (the native DSP has no copy of the TS catalog).
      const embedded: Record<string, CustomPedalDefinition> = { ...(rig.embeddedCustomPedals ?? {}) };
      for (const unit of rig.chain) {
        if (unit.modelId.startsWith('custom:')) {
          const cid = unit.modelId.slice('custom:'.length);
          if (customPedalsById[cid]) embedded[cid] = customPedalsById[cid];
        }
      }
      const archetypes: Record<string, string> = {};
      const addArch = (id: string) => {
        const m = CATALOG_BY_ID[id];
        if (m) archetypes[id] = m.archetype;
      };
      rig.chain.forEach((u) => addArch(u.modelId));
      Object.values(embedded).forEach((def) => {
        def.assignedKnobs.forEach((k) => k && addArch(k.sourceModelId));
        def.assignedSwitches.forEach((sw) => sw && addArch(sw.sourceModelId));
      });
      const hostRig: FrankeinBoardPreset = {
        ...rig,
        embeddedCustomPedals: Object.keys(embedded).length > 0 ? embedded : rig.embeddedCustomPedals,
      };
      bridge.syncState(JSON.stringify({ rig: hostRig, workbench, apvts: map, archetypes }));
    }
    if (bridge?.setParameter) {
      for (const [id, value] of Object.entries(map)) {
        if (apvtsPrevRef.current[id] !== value) {
          bridge.setParameter(id, value, 18);
        }
      }
    }
    apvtsPrevRef.current = map;
  }, [rig, workbench, customPedalsById]);

  useEffect(() => {
    window.__FRANKEIN_WEB__ = {
      applyPreset: (incoming) => {
        setRig(clonePreset(incoming));
      },
      getPreset: () => rig,
    };
    return () => {
      delete window.__FRANKEIN_WEB__;
    };
  }, [rig]);

  // Poll VU meter, CPU usage, and limiter gain reduction
  useEffect(() => {
    const id = window.setInterval(() => {
      const t = audioEngine.getTelemetry();
      // Inside the JUCE plugin the meters show the native post-DSP output, not browser demo audio.
      const nm = window.__FRANKEIN_NATIVE_METERS__;
      if (nm && Date.now() - nm.t < 1000) {
        const targetDb = nm.rms > 1e-5 ? Math.max(-24, Math.min(3, 20 * Math.log10(nm.rms) + 9)) : -24;
        nativeVuRef.current =
          targetDb > nativeVuRef.current
            ? nativeVuRef.current + (targetDb - nativeVuRef.current) * 0.35
            : nativeVuRef.current + (targetDb - nativeVuRef.current) * 0.14;
        setTelemetry({
          ...t,
          vuDb: nativeVuRef.current,
          peakLinear: nm.peak,
          limiterGrDb: nm.gr,
          latencyMs: nm.latencyMs,
          audioRunning: true,
        });
        return;
      }
      setTelemetry(t);
    }, 65);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      audioEngine.dispose();
    };
  }, []);

  const flashBudgetAlert = useCallback((msg: string) => {
    setBudgetAlert(msg);
    window.setTimeout(() => {
      setBudgetAlert((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  /* ==================== TOP BAR & RIG HANDLERS ==================== */

  const handleSelectAudioSource = async (mode: AudioSourceMode) => {
    setAudioNotice(null);
    const res = await audioEngine.setSourceMode(mode);
    if (res.ok) {
      setSourceMode(mode);
      audioEngine.applyRigState(rig, customPedalsById, 0.018);
    } else {
      setSourceMode('off');
      setAudioNotice(res.error ?? 'Audio input unavailable.');
    }
  };

  const handleUpdateGlobal = (patch: Partial<GlobalRigParams>) => {
    setRig((prev) => ({
      ...prev,
      global: { ...prev.global, ...patch },
    }));
  };

  const handleSelectPreset = (id: string) => {
    const found = presets.find((p) => p.id === id);
    if (!found) return;
    const next = clonePreset(found);
    setRig(next);
    saveActivePresetId(next.id);
    setSelection(
      next.chain.length > 0
        ? { type: 'chain-unit', instanceId: next.chain[0].instanceId }
        : { type: 'none' },
    );
  };

  const handleSavePreset = (name: string) => {
    const isExistingUser = !rig.isFactory && presets.some((p) => p.id === rig.id && !p.isFactory);
    // Embed full APVTS custom pedal definitions for any custom pedals mounted in this rig
    const embedded: Record<string, CustomPedalDefinition> = {};
    for (const unit of rig.chain) {
      if (unit.modelId.startsWith('custom:')) {
        const cid = unit.modelId.slice('custom:'.length);
        const def = customPedalsById[cid];
        if (def) {
          embedded[cid] = JSON.parse(JSON.stringify(def)) as CustomPedalDefinition;
        }
      }
    }

    const nextPreset: FrankeinBoardPreset = {
      ...clonePreset(rig),
      id: isExistingUser ? rig.id : `user_rig_${Date.now()}`,
      name,
      isFactory: false,
      embeddedCustomPedals: Object.keys(embedded).length > 0 ? embedded : undefined,
    };
    const updatedAll = savePresetToStorage(nextPreset);
    setPresets(updatedAll);
    setRig(nextPreset);
  };

  const handleErasePreset = () => {
    if (rig.isFactory) return;
    const updatedAll = erasePresetFromStorage(rig.id);
    setPresets(updatedAll);
    const fallback = clonePreset(updatedAll[0] ?? FACTORY_PRESETS[0]);
    setRig(fallback);
    saveActivePresetId(fallback.id);
    setSelection(
      fallback.chain.length > 0
        ? { type: 'chain-unit', instanceId: fallback.chain[0].instanceId }
        : { type: 'none' },
    );
  };

  const handleSetView = (nextView: WorkspaceView) => {
    setView(nextView);
    if (nextView === 'builder') {
      setSelection({ type: 'none' });
    } else {
      setSelection(
        rig.chain.length > 0
          ? { type: 'chain-unit', instanceId: rig.chain[0].instanceId }
          : { type: 'none' },
      );
    }
  };

  const handleOpenBuilder = (pedalToLoad?: CustomPedalDefinition) => {
    setBuilderSectionOpen(true);
    if (pedalToLoad) {
      setWorkbench(JSON.parse(JSON.stringify(pedalToLoad)) as CustomPedalDefinition);
      const firstKnob = pedalToLoad.assignedKnobs.findIndex(Boolean);
      setSelection(
        firstKnob >= 0 ? { type: 'builder-knob', slotIndex: firstKnob } : { type: 'none' },
      );
    } else {
      setWorkbench(createEmptyCustomPedal());
      setSelection({ type: 'none' });
    }
    setView('builder');
  };

  /* ==================== PEDALBOARD CHAIN HANDLERS ==================== */

  const handleInsertModel = (modelId: string, insertIndex?: number) => {
    const isCustom = modelId.startsWith('custom:');
    const customDef = isCustom ? customPedalsById[modelId.slice('custom:'.length)] : undefined;
    const cat = !isCustom ? CATALOG_BY_ID[modelId] : undefined;

    const initialCustomParams: Record<string, number> | undefined = customDef
      ? Object.fromEntries(
          customDef.assignedKnobs
            .filter((k): k is NonNullable<typeof k> => Boolean(k))
            .map((k) => [k.id, k.value]),
        )
      : undefined;

    const initialCustomSwitches: Record<string, 0 | 1 | 2> | undefined = customDef
      ? Object.fromEntries(
          customDef.assignedSwitches
            .filter((s): s is NonNullable<typeof s> => Boolean(s))
            .map((s) => [s.id, s.activeIndex]),
        )
      : undefined;

    const newUnit: ChainUnitInstance = {
      instanceId: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      modelId,
      bypassed: false,
      params: cat
        ? { ...cat.defaultParams }
        : { primary: 0.6, tone: 0.5, level: 0.78, mix: 1, mode: 0 },
      customParamValues: initialCustomParams,
      customSwitchValues: initialCustomSwitches,
    };

    setRig((prev) => {
      const nextChain = [...prev.chain];
      if (typeof insertIndex === 'number' && insertIndex >= 0 && insertIndex <= nextChain.length) {
        nextChain.splice(insertIndex, 0, newUnit);
      } else {
        nextChain.push(newUnit);
      }
      return { ...prev, chain: nextChain };
    });
    setSelection({ type: 'chain-unit', instanceId: newUnit.instanceId });
  };

  const handleReorderUnits = (fromIndex: number, toIndex: number) => {
    setRig((prev) => {
      if (
        fromIndex < 0 ||
        fromIndex >= prev.chain.length ||
        toIndex < 0 ||
        toIndex >= prev.chain.length ||
        fromIndex === toIndex
      ) {
        return prev;
      }
      const nextChain = [...prev.chain];
      const [moved] = nextChain.splice(fromIndex, 1);
      nextChain.splice(toIndex, 0, moved);
      return { ...prev, chain: nextChain };
    });
  };

  const handleRemoveUnit = (instanceId: string) => {
    setRig((prev) => {
      const nextChain = prev.chain.filter((u) => u.instanceId !== instanceId);
      if (selection.type === 'chain-unit' && selection.instanceId === instanceId) {
        setSelection(
          nextChain.length > 0
            ? { type: 'chain-unit', instanceId: nextChain[0].instanceId }
            : { type: 'none' },
        );
      }
      return { ...prev, chain: nextChain };
    });
  };

  const handleToggleUnitBypass = (instanceId: string) => {
    setRig((prev) => ({
      ...prev,
      chain: prev.chain.map((u) =>
        u.instanceId === instanceId ? { ...u, bypassed: !u.bypassed } : u,
      ),
    }));
  };

  const handleUpdateUnit = (
    instanceId: string,
    updater: (unit: ChainUnitInstance) => ChainUnitInstance,
  ) => {
    setRig((prev) => ({
      ...prev,
      chain: prev.chain.map((u) => (u.instanceId === instanceId ? updater(u) : u)),
    }));
  };

  /* ==================== ENCLOSURE BUILDER HANDLERS ==================== */

  const makeKnobFromPart = (
    slotIndex: number,
    model: CatalogModel,
    part: ExpandableControlSpec,
  ): AssignedEnclosureKnob => {
    const safePedalSlug = (workbench.id || 'custom').replace(/[^a-z0-9_]/gi, '_').toLowerCase();
    const controlKey = part.controlKey === 'mode' ? 'primary' : part.controlKey;
    return {
      id: `kn_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      sourceModelId: model.id,
      sourceModelName: model.shortName,
      controlKey,
      label: part.shortTag,
      subLabel: `(${model.shortName.slice(0, 8).toUpperCase()})`,
      capColor: DEFAULT_CAP_COLORS[slotIndex % DEFAULT_CAP_COLORS.length],
      value: part.defaultValue,
      min: part.min,
      max: part.max,
      curve: part.curve,
      unit: part.unit,
      depth: 0.65,
      smoothingMs: 18,
      waveform: 'sine',
      lfoSync: model.category === 'time' || model.category === 'modulation' ? 'sync' : 'free',
      cpuCost: part.cpuCost,
      dspBinding: {
        apvtsId: `custom.${safePedalSlug}.k${slotIndex}_${controlKey}`,
        sourceModelId: model.id,
        controlKey,
        archetype: model.archetype,
      },
    };
  };

  const makeSwitchFromPart = (
    slotIndex: number,
    model: CatalogModel,
    part: ExpandableControlSpec,
  ): AssignedEnclosureSwitch => {
    const safePedalSlug = (workbench.id || 'custom').replace(/[^a-z0-9_]/gi, '_').toLowerCase();
    return {
      id: `sw_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      sourceModelId: model.id,
      sourceModelName: model.shortName,
      label: part.shortTag,
      options: part.switchOptions ?? model.paramLabels.modeOptions,
      activeIndex: model.defaultParams.mode,
      cpuCost: part.cpuCost,
      dspBinding: {
        apvtsId: `custom.${safePedalSlug}.sw${slotIndex}_mode`,
        sourceModelId: model.id,
        controlKey: 'mode',
        archetype: model.archetype,
      },
    };
  };

  const handleDropKnobPart = (
    slotIndex: number,
    model: CatalogModel,
    part: ExpandableControlSpec,
  ) => {
    const existing = workbench.assignedKnobs[slotIndex];
    const deltaCost = part.cpuCost - (existing ? existing.cpuCost : 0);
    if (deltaCost > 0 && !cpuBudget.canAcceptDrop(deltaCost)) {
      flashBudgetAlert(
        'CPU BUDGET CAP REACHED (100%) — SWITCH TO ECO 2x OR REMOVE A CONTROL FIRST',
      );
      return;
    }
    const assigned = makeKnobFromPart(slotIndex, model, part);
    setWorkbench((prev) => ({
      ...prev,
      assignedKnobs: prev.assignedKnobs.map((item, i) => (i === slotIndex ? assigned : item)),
    }));
    setSelection({ type: 'builder-knob', slotIndex });
  };

  const handleDropSwitchPart = (
    slotIndex: number,
    model: CatalogModel,
    part: ExpandableControlSpec,
  ) => {
    const existing = workbench.assignedSwitches[slotIndex];
    const deltaCost = part.cpuCost - (existing ? existing.cpuCost : 0);
    if (deltaCost > 0 && !cpuBudget.canAcceptDrop(deltaCost)) {
      flashBudgetAlert(
        'CPU BUDGET CAP REACHED (100%) — SWITCH TO ECO 2x OR REMOVE A CONTROL FIRST',
      );
      return;
    }
    const assigned = makeSwitchFromPart(slotIndex, model, part);
    setWorkbench((prev) => ({
      ...prev,
      assignedSwitches: prev.assignedSwitches.map((item, i) =>
        i === slotIndex ? assigned : item,
      ),
    }));
    setSelection({ type: 'builder-switch', slotIndex });
  };

  const handleAssignBuilderPart = (model: CatalogModel, part: ExpandableControlSpec) => {
    if (part.kind === 'knob') {
      const openIdx = workbench.assignedKnobs.findIndex((k) => k === null);
      const targetIdx =
        openIdx >= 0
          ? openIdx
          : selection.type === 'builder-knob'
            ? selection.slotIndex
            : workbench.assignedKnobs.length - 1;
      if (targetIdx < 0) return;
      handleDropKnobPart(targetIdx, model, part);
    } else {
      if (workbench.switchSlotCount === 0) {
        flashBudgetAlert('ADD AT LEAST 1 SWITCH BORE (SW 1–3) IN THE TOOLBAR FIRST');
        return;
      }
      const openIdx = workbench.assignedSwitches.findIndex((s) => s === null);
      const targetIdx =
        openIdx >= 0
          ? openIdx
          : selection.type === 'builder-switch'
            ? selection.slotIndex
            : workbench.assignedSwitches.length - 1;
      if (targetIdx < 0) return;
      handleDropSwitchPart(targetIdx, model, part);
    }
  };

  const handleMoveAssignedKnob = (fromIndex: number, direction: -1 | 1) => {
    const toIndex = fromIndex + direction;
    if (toIndex < 0 || toIndex >= workbench.assignedKnobs.length) return;
    setWorkbench((prev) => {
      const next = [...prev.assignedKnobs];
      const temp = next[toIndex];
      next[toIndex] = next[fromIndex];
      next[fromIndex] = temp;
      return { ...prev, assignedKnobs: next };
    });
    if (selection.type === 'builder-knob' && selection.slotIndex === fromIndex) {
      setSelection({ type: 'builder-knob', slotIndex: toIndex });
    }
  };

  const handleRemoveAssignedKnob = (slotIndex: number) => {
    setWorkbench((prev) => ({
      ...prev,
      assignedKnobs: prev.assignedKnobs.map((item, i) => (i === slotIndex ? null : item)),
    }));
    if (selection.type === 'builder-knob' && selection.slotIndex === slotIndex) {
      setSelection({ type: 'none' });
    }
  };

  const handleMoveAssignedSwitch = (fromIndex: number, direction: -1 | 1) => {
    const toIndex = fromIndex + direction;
    if (toIndex < 0 || toIndex >= workbench.assignedSwitches.length) return;
    setWorkbench((prev) => {
      const next = [...prev.assignedSwitches];
      const temp = next[toIndex];
      next[toIndex] = next[fromIndex];
      next[fromIndex] = temp;
      return { ...prev, assignedSwitches: next };
    });
    if (selection.type === 'builder-switch' && selection.slotIndex === fromIndex) {
      setSelection({ type: 'builder-switch', slotIndex: toIndex });
    }
  };

  const handleRemoveAssignedSwitch = (slotIndex: number) => {
    setWorkbench((prev) => ({
      ...prev,
      assignedSwitches: prev.assignedSwitches.map((item, i) => (i === slotIndex ? null : item)),
    }));
    if (selection.type === 'builder-switch' && selection.slotIndex === slotIndex) {
      setSelection({ type: 'none' });
    }
  };

  const handleSaveCustomPedal = (): CustomPedalDefinition => {
    const cleaned: CustomPedalDefinition = {
      ...workbench,
      name: workbench.name.trim() || `CUSTOM PEDAL ${customPedals.length + 1}`,
      updatedAt: Date.now(),
    };
    const updated = saveCustomPedalToStorage(cleaned);
    setCustomPedals(updated);
    setWorkbench(cleaned);
    return cleaned;
  };

  const handleAddCurrentCustomToBoard = () => {
    const saved = handleSaveCustomPedal();
    handleInsertModel(`custom:${saved.id}`);
    setView('board');
  };

  const handleEraseCustomPedal = (pedalId: string) => {
    const updated = eraseCustomPedalFromStorage(pedalId);
    setCustomPedals(updated);
    setRig((prev) => ({
      ...prev,
      chain: prev.chain.filter((u) => u.modelId !== `custom:${pedalId}`),
    }));
    if (workbench.id === pedalId) {
      setWorkbench(createEmptyCustomPedal());
      setSelection({ type: 'none' });
    }
  };

  const selectedUnit = useMemo(() => {
    if (selection.type !== 'chain-unit') return null;
    return rig.chain.find((u) => u.instanceId === selection.instanceId) ?? null;
  }, [rig.chain, selection]);

  const canErasePreset = !rig.isFactory;
  const isWorkbenchSaved = customPedals.some((c) => c.id === workbench.id);

  const builderAssignedCount =
    workbench.assignedKnobs.filter(Boolean).length +
    workbench.assignedSwitches.filter(Boolean).length;

  return (
    <div
      ref={viewportRef}
      className="w-screen h-screen overflow-hidden chassis-bg flex items-center justify-center select-none"
    >
      {/* Zero-scroll Aspect-Locked 16:9 (1600x900) Studio Hardware Console Stage with Oiled Walnut Side Cheeks */}
      <div
        style={{
          width: STAGE_W,
          height: STAGE_H,
          transform: `scale(${stageScale})`,
          transformOrigin: 'center center',
        }}
        className="flex chassis-bg border border-[#4a3929] shadow-[0_34px_96px_rgba(0,0,0,0.92)] overflow-hidden shrink-0"
      >
        {/* Left Oiled Studio Walnut Cheek */}
        <div aria-hidden="true" className="w-[10px] h-full walnut-cheek shrink-0" />

        {/* Inner Slate & Champagne Console Core */}
        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          <TopBar
            view={view}
            preset={rig}
            presets={presets}
            canErasePreset={canErasePreset}
            limiterEnabled={rig.global.limiterEnabled}
            limiterCeilingDb={rig.global.limiterCeilingDb}
            limiterGrDb={telemetry.limiterGrDb}
            vuDb={telemetry.vuDb}
            cpuPercent={telemetry.cpuPercent}
            cpuWarning={telemetry.cpuWarning}
            onSelectPreset={handleSelectPreset}
            onSavePreset={handleSavePreset}
            onErasePreset={handleErasePreset}
            onUpdateGlobal={handleUpdateGlobal}
            onToggleLimiter={() =>
              handleUpdateGlobal({ limiterEnabled: !rig.global.limiterEnabled })
            }
            onOpenHelp={() => setHelpOpen(true)}
            onSetView={(next) => {
              if (next === 'builder') {
                handleOpenBuilder();
              } else {
                handleSetView('board');
              }
            }}
          />

          {/* Inline non-blocking Audio Permission Notice if Live Mic denied */}
          {audioNotice && (
            <div className="px-4 py-1 bg-[#3a1b1e] border-b border-red-400/50 flex items-center justify-between text-[10px] font-mono text-red-100 shrink-0">
              <span>AUDIO INPUT NOTICE: {audioNotice}</span>
              <button
                type="button"
                onClick={() => setAudioNotice(null)}
                className="px-2 py-0.5 rounded bg-black/40 hover:bg-black/60 text-red-200 cursor-pointer"
              >
                DISMISS
              </button>
            </div>
          )}

          {/* Main 3-Column Console Body */}
          <main className="flex-1 p-2.5 flex gap-2.5 min-h-0 overflow-hidden">
            <ComponentPicker
              view={view}
              customPedals={customPedals}
              activeWorkbenchId={workbench.id}
              onInsertModel={(modelId) => handleInsertModel(modelId)}
              onAssignBuilderPart={handleAssignBuilderPart}
              onLoadCustomPedalInBuilder={(pedal) => handleOpenBuilder(pedal)}
              onNewEmptyCustomPedal={() => {
                setWorkbench(createEmptyCustomPedal());
                setSelection({ type: 'none' });
              }}
              onEraseCustomPedal={handleEraseCustomPedal}
            />

            <div className="flex-1 min-w-0 h-full">
              {view === 'board' ? (
                <PedalboardView
                  chain={rig.chain}
                  customPedalsById={customPedalsById}
                  selection={selection}
                  sourceMode={sourceMode}
                  limiterEnabled={rig.global.limiterEnabled}
                  monoBelowHz={rig.global.monoBelowHz}
                  onSelect={setSelection}
                  onToggleUnitBypass={handleToggleUnitBypass}
                  onInsertModel={handleInsertModel}
                  onReorderUnits={handleReorderUnits}
                  onRemoveUnit={handleRemoveUnit}
                  onOpenBuilder={() => handleOpenBuilder()}
                />
              ) : (
                <EnclosureBuilderView
                  workbench={workbench}
                  cpuBudget={cpuBudget}
                  selection={selection}
                  isSavedInLibrary={isWorkbenchSaved}
                  budgetAlert={budgetAlert}
                  onSelect={setSelection}
                  onUpdateWorkbench={setWorkbench}
                  onSetFinish={(finish: ChassisFinishId) =>
                    setWorkbench((prev) => ({ ...prev, chassisFinish: finish }))
                  }
                  onSetBoxStyle={(box: BoxStyleId) =>
                    setWorkbench((prev) => ({ ...prev, boxStyle: box }))
                  }
                  onSetKnobSlotCount={(count) =>
                    setWorkbench((prev) => resizeKnobSlots(prev, count))
                  }
                  onSetSwitchSlotCount={(count) =>
                    setWorkbench((prev) => resizeSwitchSlots(prev, count))
                  }
                  onDropKnobPart={handleDropKnobPart}
                  onDropSwitchPart={handleDropSwitchPart}
                  onSaveCustomPedal={handleSaveCustomPedal}
                  onEraseCustomPedal={() => handleEraseCustomPedal(workbench.id)}
                  onNewEmpty={() => {
                    setWorkbench(createEmptyCustomPedal());
                    setSelection({ type: 'none' });
                  }}
                  onAddCurrentToBoard={handleAddCurrentCustomToBoard}
                />
              )}
            </div>

            <Inspector
              view={view}
              selection={selection}
              selectedUnit={selectedUnit}
              global={rig.global}
              limiterGrDb={telemetry.limiterGrDb}
              sourceMode={sourceMode}
              customPedals={customPedals}
              customPedalsById={customPedalsById}
              workbench={workbench}
              cpuBudget={cpuBudget}
              oversampling={rig.global.oversampling}
              ecoShedEnabled={rig.global.ecoShedEnabled}
              builderSectionOpen={builderSectionOpen}
              onToggleBuilderSection={() => setBuilderSectionOpen((prev) => !prev)}
              onSelect={setSelection}
              onUpdateGlobal={handleUpdateGlobal}
              onSelectAudioSource={handleSelectAudioSource}
              onUpdateUnit={handleUpdateUnit}
              onRemoveUnit={handleRemoveUnit}
              onInsertModel={(modelId) => handleInsertModel(modelId)}
              onUpdateWorkbench={setWorkbench}
              onSetFinish={(finish: ChassisFinishId) =>
                setWorkbench((prev) => ({ ...prev, chassisFinish: finish }))
              }
              onSetBoxStyle={(box: BoxStyleId) =>
                setWorkbench((prev) => ({ ...prev, boxStyle: box }))
              }
              onSaveCustomPedal={handleSaveCustomPedal}
              onEraseCustomPedal={handleEraseCustomPedal}
              onNewEmptyCustomPedal={() => {
                setWorkbench(createEmptyCustomPedal());
                setSelection({ type: 'none' });
              }}
              onMoveAssignedKnob={handleMoveAssignedKnob}
              onRemoveAssignedKnob={handleRemoveAssignedKnob}
              onMoveAssignedSwitch={handleMoveAssignedSwitch}
              onRemoveAssignedSwitch={handleRemoveAssignedSwitch}
              onToggleEcoShed={() =>
                handleUpdateGlobal({ ecoShedEnabled: !rig.global.ecoShedEnabled })
              }
              onOpenBuilder={handleOpenBuilder}
            />
          </main>

          {/* Bottom Single-Line Hardware Status Readout */}
          <footer className="h-[30px] px-4 border-t border-[#3a332b] bg-gradient-to-b from-[#171c24] to-[#0f1319] flex items-center justify-between text-[10px] font-mono tracking-[0.08em] text-slate-400 uppercase shrink-0">
            <div className="flex items-center gap-3 truncate">
              <span className="text-[#f2d79c] font-semibold">
                {view === 'board'
                  ? `PEDALBOARD RIG • ${rig.chain.filter((u) => !u.bypassed).length}/${rig.chain.length} UNITS ACTIVE`
                  : `ENCLOSURE BUILDER • ${builderAssignedCount} CONTROLS ASSIGNED • ${workbench.boxStyle}`}
              </span>
              <span>•</span>
              <span>LATENCY: {telemetry.latencyMs.toFixed(1)}MS</span>
              <span>•</span>
              <span>
                OVERSAMPLING:{' '}
                {telemetry.effectiveOversampling === 'hq4x' ? 'HQ 4x' : 'ECO 2x'}
                {telemetry.autoShedActive ? ' (AUTO-SHED)' : ''}
              </span>
              <span>•</span>
              <span>TEMPO: {rig.global.bpm} BPM</span>
              <span>•</span>
              <span className="text-slate-200 truncate">PRESET: {rig.name}</span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span>{rig.global.dcBlockEnabled ? 'DC-BLK' : 'DC-RAW'}</span>
              {rig.global.monoBelowHz > 0 && (
                <>
                  <span>•</span>
                  <span className="text-sky-300">MONO &lt;{rig.global.monoBelowHz}HZ</span>
                </>
              )}
              <span>•</span>
              <span
                className={
                  rig.global.limiterEnabled ? 'text-emerald-300' : 'text-slate-500'
                }
              >
                LIMITER:{' '}
                {rig.global.limiterEnabled
                  ? `ACTIVE (${rig.global.limiterCeilingDb.toFixed(1)} dBFS)`
                  : 'BYPASSED'}
              </span>
            </div>
          </footer>
        </div>

        {/* Right Oiled Studio Walnut Cheek */}
        <div aria-hidden="true" className="w-[10px] h-full walnut-cheek shrink-0" />
      </div>

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
