import React, { useRef, useState } from 'react';
import {
  FrankeinBoardPreset,
  GlobalRigParams,
  WorkspaceView,
} from '../state/presetSchema';
import {
  AnalogVuMeter,
  BrandEmblem,
  CpuUsageMeter,
  HardwareKnob,
  JewelLed,
} from './HardwareControls';

interface TopBarProps {
  view: WorkspaceView;
  preset: FrankeinBoardPreset;
  presets: FrankeinBoardPreset[];
  canErasePreset: boolean;
  limiterEnabled: boolean;
  limiterCeilingDb: number;
  limiterGrDb: number;
  vuDb: number;
  cpuPercent: number;
  cpuWarning: boolean;
  onSelectPreset: (id: string) => void;
  onSavePreset: (name: string) => void;
  onErasePreset: () => void;
  onUpdateGlobal: (patch: Partial<GlobalRigParams>) => void;
  onToggleLimiter: () => void;
  onOpenHelp: () => void;
  onSetView: (view: WorkspaceView) => void;
}

export function TopBar({
  view,
  preset,
  presets,
  canErasePreset,
  limiterEnabled,
  limiterCeilingDb,
  limiterGrDb,
  vuDb,
  cpuPercent,
  cpuWarning,
  onSelectPreset,
  onSavePreset,
  onErasePreset,
  onUpdateGlobal,
  onToggleLimiter,
  onOpenHelp,
  onSetView,
}: TopBarProps) {
  const { global } = preset;
  const [savingPreset, setSavingPreset] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [tapPulse, setTapPulse] = useState(false);
  const tapTimesRef = useRef<number[]>([]);

  const gainNorm = (global.inputGainDb + 24) / 48;
  const trimNorm = (global.outputTrimDb + 24) / 36;
  const limiterEngaging = limiterEnabled && limiterGrDb < -0.4;

  const openSavePreset = () => {
    setDraftName(preset.name || 'CUSTOM RIG');
    setSavingPreset(true);
  };

  const commitSavePreset = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftName.trim().toUpperCase();
    if (!cleaned) return;
    onSavePreset(cleaned);
    setSavingPreset(false);
  };

  const handleTapTempo = () => {
    const now = performance.now();
    setTapPulse(true);
    window.setTimeout(() => setTapPulse(false), 120);

    const prev = tapTimesRef.current;
    if (prev.length > 0 && now - prev[prev.length - 1] > 2000) {
      tapTimesRef.current = [now];
      return;
    }

    const updated = [...prev.slice(-4), now];
    tapTimesRef.current = updated;

    if (updated.length >= 2) {
      let sum = 0;
      for (let i = 1; i < updated.length; i++) {
        sum += updated[i] - updated[i - 1];
      }
      const avgMs = sum / (updated.length - 1);
      const computedBpm = Math.round(Math.max(40, Math.min(240, 60000 / avgMs)));
      onUpdateGlobal({ bpm: computedBpm });
    }
  };

  return (
    <header className="w-full h-[90px] px-4 py-2 flex items-center justify-between gap-3 border-b border-[#3a332b] bg-gradient-to-b from-[#262d39] via-[#1c222d] to-[#131720] shadow-[inset_0_1px_0_rgba(242,215,156,0.16),0_8px_22px_rgba(0,0,0,0.62)] shrink-0">
      {/* Brand Lockup with Attached Modular Sound Technologies Emblem */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <BrandEmblem size={54} />

        <div className="h-12 w-[1px] bg-gradient-to-b from-transparent via-[#d7b16a]/40 to-transparent" />

        <div className="flex flex-col justify-center">
          <div className="flex items-baseline gap-2.5">
            <h1 className="font-display text-[32px] font-bold tracking-[0.07em] leading-none text-[#f6eee0] title-glow whitespace-nowrap">
              FRANKEIN-BOARD
            </h1>
          </div>
          <div className="flex items-center gap-2 mt-1">
            <span className="text-[9px] font-display font-bold tracking-[0.2em] text-[#e6c47e] uppercase whitespace-nowrap">
              MODULAR SOUND TECHNOLOGIES
            </span>
            <span className="text-[#695a45] text-[9px]">//</span>
            <span className="text-[8.5px] font-mono tracking-[0.1em] text-slate-400 uppercase whitespace-nowrap">
              HYBRID RIG &amp; ENCLOSURE BUILDER
            </span>
          </div>
        </div>
      </div>

      {/* Center Rig Control Deck: Preset + Save/Erase, Tempo/Tap, Eco/HQ, Limiter */}
      <div className="flex flex-col gap-1.5 w-[440px] shrink-0">
        {/* Top Row: Rig Preset Dropdown + SAVE / ERASE */}
        <div className="flex items-center gap-1.5">
          {savingPreset ? (
            <form onSubmit={commitSavePreset} className="flex items-center gap-1 w-full">
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                maxLength={28}
                autoFocus
                placeholder="Rig preset name..."
                className="flex-1 h-[28px] px-2.5 text-[10.5px] font-mono uppercase rounded lcd-recess border border-amber-500/60 text-amber-200 focus:outline-none"
              />
              <button
                type="submit"
                className="h-[28px] px-2.5 rounded hw-btn-green border border-emerald-500/40 text-[10px] font-semibold uppercase tracking-wider text-emerald-100 cursor-pointer whitespace-nowrap"
              >
                OK
              </button>
              <button
                type="button"
                onClick={() => setSavingPreset(false)}
                className="h-[28px] px-2 rounded hw-btn border border-[#3d4654] text-[10px] font-semibold uppercase text-slate-300 cursor-pointer whitespace-nowrap"
              >
                ESC
              </button>
            </form>
          ) : (
            <>
              <div className="flex items-center flex-1 h-[28px] rounded lcd-recess border border-[#333d4c] px-2 min-w-0">
                <span className="text-[9px] font-mono font-semibold text-slate-400 tracking-wider uppercase mr-1.5 shrink-0">
                  RIG PRESET:
                </span>
                <select
                  aria-label="Select Rig Preset"
                  value={preset.id}
                  onChange={(e) => onSelectPreset(e.target.value)}
                  className="w-full bg-transparent text-[10.5px] font-mono font-semibold text-amber-200 focus:outline-none cursor-pointer truncate"
                >
                  {presets.map((p) => (
                    <option key={p.id} value={p.id} className="bg-[#151a22] text-slate-100">
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={openSavePreset}
                className="h-[28px] px-3 rounded hw-btn-amber border border-amber-400/35 text-[10px] font-display font-bold tracking-[0.09em] uppercase text-amber-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                SAVE
              </button>
              <button
                type="button"
                onClick={onErasePreset}
                disabled={!canErasePreset}
                title={
                  canErasePreset
                    ? 'Erase current user preset from localStorage'
                    : 'Factory presets cannot be erased; save a custom rig preset first'
                }
                className={`h-[28px] px-2.5 rounded hw-btn border border-[#3c4554] text-[10px] font-display font-bold tracking-[0.08em] uppercase whitespace-nowrap shrink-0 ${
                  canErasePreset
                    ? 'text-slate-200 hover:text-red-300 cursor-pointer'
                    : 'text-slate-500 opacity-50 cursor-not-allowed'
                }`}
              >
                ERASE
              </button>
            </>
          )}
        </div>

        {/* Bottom Row: TEMPO / TAP + ECO / HQ + LIMITER (-0.5 dBFS) */}
        <div className="flex items-center gap-1.5">
          {/* TEMPO / TAP */}
          <div className="flex items-center gap-1 h-[30px] px-1.5 rounded bezel-recess border border-[#303948] shrink-0">
            <button
              type="button"
              onClick={() => onUpdateGlobal({ bpm: Math.max(40, global.bpm - 1) })}
              aria-label="Decrease Tempo BPM"
              className="w-4 h-5 rounded bg-[#1d232d] hover:bg-[#2b3443] text-[11px] font-mono text-slate-300 cursor-pointer flex items-center justify-center"
            >
              -
            </button>
            <div className="flex flex-col items-center leading-none px-1">
              <span className="text-[7px] font-mono text-slate-400 uppercase tracking-wider">
                TEMPO
              </span>
              <span className="text-[11px] font-mono font-bold tabular-nums text-amber-200">
                {global.bpm}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onUpdateGlobal({ bpm: Math.min(240, global.bpm + 1) })}
              aria-label="Increase Tempo BPM"
              className="w-4 h-5 rounded bg-[#1d232d] hover:bg-[#2b3443] text-[11px] font-mono text-slate-300 cursor-pointer flex items-center justify-center"
            >
              +
            </button>
            <button
              type="button"
              onClick={handleTapTempo}
              title="Tap repeatedly to sync Delay & Modulation tempo"
              className={`ml-0.5 h-[22px] px-2 rounded border text-[9.5px] font-display font-bold tracking-[0.1em] uppercase cursor-pointer transition-colors ${
                tapPulse
                  ? 'bg-amber-500/80 border-amber-300 text-[#12161d]'
                  : 'hw-btn border-[#434e61] text-amber-200 hover:border-amber-400/60'
              }`}
            >
              TAP
            </button>
          </div>

          {/* ECO / HQ Shared Oversampling Toggle */}
          <div
            className="flex items-center h-[30px] rounded bezel-recess border border-[#303948] p-[2px] shrink-0"
            role="group"
            aria-label="Oversampling Mode"
          >
            <button
              type="button"
              onClick={() => onUpdateGlobal({ oversampling: 'eco2x' })}
              className={`h-full px-2 rounded-[2px] text-[9.5px] font-mono font-bold uppercase tracking-wider cursor-pointer transition-colors whitespace-nowrap ${
                global.oversampling === 'eco2x'
                  ? 'bg-[#2c3a2f] text-emerald-200 border border-emerald-400/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              ECO 2x
            </button>
            <button
              type="button"
              onClick={() => onUpdateGlobal({ oversampling: 'hq4x' })}
              className={`h-full px-2 rounded-[2px] text-[9.5px] font-mono font-bold uppercase tracking-wider cursor-pointer transition-colors whitespace-nowrap ${
                global.oversampling === 'hq4x'
                  ? 'bg-[#3d301d] text-amber-200 border border-amber-400/60'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              HQ 4x
            </button>
          </div>

          {/* LIMITER (-0.5 dBFS) Guard Button */}
          <button
            type="button"
            onClick={onToggleLimiter}
            title="Toggle Master Brickwall Output Limiter (-0.5 dBFS ceiling)"
            className={`flex-1 h-[30px] px-2 rounded border flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              limiterEnabled
                ? limiterEngaging
                  ? 'bg-[#361b1b] border-red-400/70 text-red-200'
                  : 'bg-[#172821] border-emerald-500/50 text-emerald-200'
                : 'bezel-recess border-[#333c4b] text-slate-400'
            }`}
          >
            <JewelLed
              active={limiterEnabled}
              color={limiterEngaging ? 'red' : 'emerald'}
              size={7}
            />
            <span className="text-[9.5px] font-mono font-bold tracking-wider uppercase">
              LIMITER {limiterEnabled ? `${limiterCeilingDb.toFixed(1)}dB` : 'OFF'}
            </span>
          </button>
        </div>
      </div>

      {/* Global Neve Console Knobs + VU + CPU Meter */}
      <div className="flex items-center gap-2.5 px-2.5 py-1.5 rounded bezel-recess border border-[#2f3847] shrink-0">
        <div className="flex flex-col items-center">
          <span className="text-[7.5px] font-mono tracking-[0.16em] text-slate-400 uppercase mb-0.5">
            GLOBAL
          </span>
          <div className="flex items-start gap-2">
            <HardwareKnob
              variant="neve"
              size={38}
              value={gainNorm}
              defaultValue={0.5}
              label="INPUT GAIN"
              readout={`${global.inputGainDb >= 0 ? '+' : ''}${global.inputGainDb.toFixed(1)}dB`}
              onChange={(v) =>
                onUpdateGlobal({ inputGainDb: Number((-24 + v * 48).toFixed(1)) })
              }
            />
            <HardwareKnob
              variant="neve"
              size={38}
              value={global.masterMix}
              defaultValue={1}
              label="MASTER MIX"
              readout={`${Math.round(global.masterMix * 100)}%`}
              onChange={(v) => onUpdateGlobal({ masterMix: v })}
            />
            <HardwareKnob
              variant="neve"
              size={38}
              value={trimNorm}
              defaultValue={24 / 36}
              label="OUTPUT TRIM"
              readout={`${global.outputTrimDb >= 0 ? '+' : ''}${global.outputTrimDb.toFixed(1)}dB`}
              onChange={(v) =>
                onUpdateGlobal({ outputTrimDb: Number((-24 + v * 36).toFixed(1)) })
              }
            />
          </div>
        </div>

        <div className="h-14 w-[1px] bg-[#2a323f]" />

        <AnalogVuMeter vuDb={vuDb} />

        <CpuUsageMeter
          cpuPercent={cpuPercent}
          warning={cpuWarning}
          ecoShedEnabled={global.ecoShedEnabled}
          onToggleEcoShed={() =>
            onUpdateGlobal({ ecoShedEnabled: !global.ecoShedEnabled })
          }
        />
      </div>

      {/* Far Right: "?" Help Modal Trigger + BUILDER / BOARD View Switch */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenHelp}
          title="How To Use FRANKEIN-BOARD"
          className="w-[34px] h-[44px] rounded hw-btn border border-amber-400/45 text-[16px] font-display font-bold text-amber-200 cursor-pointer flex items-center justify-center"
        >
          ?
        </button>

        {view === 'board' ? (
          <button
            type="button"
            onClick={() => onSetView('builder')}
            className="h-[44px] px-4 rounded hw-btn-amber border border-amber-400/50 text-center cursor-pointer leading-tight flex flex-col items-center justify-center"
          >
            <span className="font-display text-[13px] font-bold tracking-[0.12em] text-amber-50 uppercase whitespace-nowrap">
              BUILDER
            </span>
            <span className="text-[7.5px] font-mono tracking-wider text-amber-200/85 uppercase whitespace-nowrap">
              CUSTOM PEDAL
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onSetView('board')}
            className="h-[44px] px-4 rounded hw-btn border border-amber-400/50 text-center cursor-pointer flex items-center justify-center"
          >
            <span className="font-display text-[13px] font-bold tracking-[0.14em] text-amber-200 uppercase whitespace-nowrap">
              BOARD
            </span>
          </button>
        )}
      </div>
    </header>
  );
}
