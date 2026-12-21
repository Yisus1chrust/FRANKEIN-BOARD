import React, { useEffect } from 'react';

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

export function HelpModal({ open, onClose }: HelpModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[650px] rack-panel rounded-md border border-[#444f62] shadow-[0_24px_60px_rgba(0,0,0,0.85)] overflow-hidden"
      >
        <div className="px-5 py-3 border-b border-[#2f3848] bg-gradient-to-b from-[#262d3a] to-[#1a202a] flex items-center justify-between">
          <div>
            <h2
              id="help-modal-title"
              className="font-display text-[18px] font-bold tracking-[0.14em] uppercase text-amber-200"
            >
              HOW TO USE FRANKEIN-BOARD
            </h2>
            <p className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">
              MODULAR SOUND TECHNOLOGIES // HYBRID RIG &amp; ENCLOSURE BUILDER
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded hw-btn border border-[#4a5568] text-[11px] font-display font-bold tracking-[0.12em] uppercase text-slate-200 cursor-pointer"
          >
            CLOSE
          </button>
        </div>

        <div className="p-5 space-y-3.5 text-[12px] text-slate-200 leading-relaxed">
          <section className="p-3 rounded bezel-recess border border-[#2c3545]">
            <h3 className="font-display text-[13px] font-bold tracking-[0.12em] uppercase text-amber-300 mb-1">
              1. PURPOSE &amp; INLINE I/O INSPECTOR
            </h3>
            <p className="text-slate-300">
              FRANKEIN-BOARD is a real-time Web Audio pedalboard, modular hybrid rig, and custom stompbox enclosure workbench with 103 models across Pickups, Dynamics, Drive, Amps &amp; Cabinets (including Fender Twin Reverb, Vox AC30 Top Boost, Marshall JCM800, Mesa/Boogie Dual Rectifier, Ampeg SVT, and 4x12 V30 / 2x12 Blue Alnico / 1x12 Open-Back / 4x10 &amp; 8x10 Bass cabs), Modulation, Time &amp; Space, Pitch &amp; Filter, VocalFX, and Misc Hardware Mods. Click the left INPUT or right OUTPUT collar to inspect Input/Output Trim, L/R Balance, DC Block, Mono-Below Guard, Brickwall Limiter Ceiling/GR, and live signal audition directly inside the right-hand Inspector.
            </p>
          </section>

          <section className="p-3 rounded bezel-recess border border-[#2c3545]">
            <h3 className="font-display text-[13px] font-bold tracking-[0.12em] uppercase text-amber-300 mb-1">
              2. SERPENTINE MULTI-ROW PEDALBOARD CHAIN
            </h3>
            <p className="text-slate-300">
              Only the INPUT and OUTPUT collars are fixed. Blocks start large for 1–4 units and automatically wrap into a serpentine multi-row snake with braided turnaround cables as you add more modules—packing tightly with zero scrollbars. Drag units to reorder, drop onto REMOVE / TRASH to delete, or click any block to edit it.
            </p>
          </section>

          <section className="p-3 rounded bezel-recess border border-[#2c3545]">
            <h3 className="font-display text-[13px] font-bold tracking-[0.12em] uppercase text-amber-300 mb-1">
              3. KNOBS, TEMPO &amp; FULL CUSTOM PEDAL INSPECTOR
            </h3>
            <p className="text-slate-300">
              Drag any knob vertically (hold Shift for fine tuning), click the dial edge to snap, or double-click to reset. Hovering never changes values. Selecting any mounted Custom Pedal exposes every assigned knob and 3-way switch in the right-hand Inspector with live APVTS parameter bindings.
            </p>
          </section>

          <section className="p-3 rounded bezel-recess border border-[#2c3545]">
            <h3 className="font-display text-[13px] font-bold tracking-[0.12em] uppercase text-amber-300 mb-1">
              4. COLLAPSIBLE CUSTOM PEDAL BUILDER &amp; PRESETS
            </h3>
            <p className="text-slate-300">
              Expand the Custom Pedal Builder section at the bottom of the right Inspector—or click BUILDER in the header—to create or edit a custom enclosure, drag individual knobs and switches from any amp, cab, pickup, or pedal under the weighted CPU budget, and Save or Erase Rig Presets and Custom Pedals in local storage.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
