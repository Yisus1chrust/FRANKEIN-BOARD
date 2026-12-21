import React, { useCallback, useEffect, useId, useRef, useState } from 'react';

export function BrandEmblem({ size = 50 }: { size?: number }) {
  return (
    <div
      style={{ width: size, height: size }}
      className="relative shrink-0 rounded-full flex items-center justify-center bg-[radial-gradient(circle_at_35%_25%,#2b323e_0%,#12161e_78%)] border border-[#d7b16a]/45 shadow-[inset_0_1px_2px_rgba(255,235,190,0.22),0_4px_12px_rgba(0,0,0,0.7)] p-[3px]"
    >
      <img
        src="/assets/aistudio/MODULAR_SOUND_TECHNOLOGIES_V3.3_LOGO_TBG_9ee45cc0.png"
        alt="Modular Sound Technologies"
        draggable={false}
        className="w-full h-full object-contain mst-logo-champagne select-none"
      />
    </div>
  );
}

export function RackScrew({ className = '' }: { className?: string }) {
  const hasExplicitPos = /\b(absolute|fixed|sticky)\b/.test(className);
  return (
    <span
      aria-hidden="true"
      className={`inline-block w-2.5 h-2.5 rounded-full bg-gradient-to-br from-[#647082] via-[#323a46] to-[#11151b] border border-[#080a0e] shadow-[inset_0_1px_1px_rgba(255,255,255,0.35),0_1px_2px_rgba(0,0,0,0.8)] ${
        hasExplicitPos ? '' : 'relative'
      } ${className}`}
    >
      <span className="absolute inset-x-[2px] top-1/2 -translate-y-1/2 h-[1.2px] bg-[#080a0e] rotate-[34deg]" />
    </span>
  );
}

export function CornerChassisScrews({
  inset = 6,
  size = 9,
  lightSurface = false,
}: {
  inset?: number;
  size?: number;
  lightSurface?: boolean;
}) {
  const corners: Array<{ key: string; style: React.CSSProperties; rot: number }> = [
    { key: 'tl', style: { top: inset, left: inset }, rot: 18 },
    { key: 'tr', style: { top: inset, right: inset }, rot: 54 },
    { key: 'bl', style: { bottom: inset, left: inset }, rot: 72 },
    { key: 'br', style: { bottom: inset, right: inset }, rot: 33 },
  ];

  return (
    <>
      {corners.map(({ key, style, rot }) => (
        <span
          key={key}
          aria-hidden="true"
          style={{
            position: 'absolute',
            width: size,
            height: size,
            ...style,
          }}
          className={`pointer-events-none z-20 rounded-full flex items-center justify-center ${
            lightSurface
              ? 'bg-gradient-to-br from-[#9aa3b0] via-[#5e6775] to-[#2b313b] border border-black/65 shadow-[inset_0_1px_1px_rgba(255,255,255,0.55),0_1px_2px_rgba(0,0,0,0.45)]'
              : 'bg-gradient-to-br from-[#5d6778] via-[#2c333f] to-[#10141a] border border-black/85 shadow-[inset_0_1px_1px_rgba(255,255,255,0.32),0_1px_2px_rgba(0,0,0,0.85)]'
          }`}
        >
          {/* Recessed Phillips cross drive */}
          <span
            style={{ transform: `rotate(${rot}deg)` }}
            className="relative w-[68%] h-[68%] block"
          >
            <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1.2px] rounded-full bg-[#07090d]/90" />
            <span className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[1.2px] rounded-full bg-[#07090d]/90" />
          </span>
        </span>
      ))}
    </>
  );
}

export function JewelLed({
  active,
  color = 'amber',
  size = 12,
  label,
}: {
  active: boolean;
  color?: 'amber' | 'red' | 'emerald';
  size?: number;
  label?: string;
}) {
  const styles = {
    amber: active
      ? 'bg-[radial-gradient(circle_at_35%_30%,#fef9c3_0%,#f59e0b_48%,#92400e_100%)] shadow-[0_0_10px_#f59e0b,0_0_20px_rgba(245,158,11,0.55)]'
      : 'bg-[radial-gradient(circle_at_35%_30%,#4a3e2e_0%,#251e16_100%)]',
    red: active
      ? 'bg-[radial-gradient(circle_at_35%_30%,#fecaca_0%,#ef4444_48%,#7f1d1d_100%)] shadow-[0_0_10px_#ef4444,0_0_20px_rgba(239,68,68,0.55)]'
      : 'bg-[radial-gradient(circle_at_35%_30%,#4a2a2a_0%,#241212_100%)]',
    emerald: active
      ? 'bg-[radial-gradient(circle_at_35%_30%,#d1fae5_0%,#10b981_48%,#065f46_100%)] shadow-[0_0_10px_#10b981,0_0_18px_rgba(16,185,129,0.5)]'
      : 'bg-[radial-gradient(circle_at_35%_30%,#243a31_0%,#12201a_100%)]',
  };

  return (
    <span
      aria-label={label}
      style={{ width: size + 4, height: size + 4 }}
      className="inline-flex items-center justify-center rounded-full bg-gradient-to-b from-[#697383] via-[#2b313c] to-[#12161d] p-[2px] shadow-[inset_0_1px_1px_rgba(255,255,255,0.35),0_2px_4px_rgba(0,0,0,0.7)] shrink-0"
    >
      <span
        style={{ width: size, height: size }}
        className={`relative rounded-full transition-all duration-150 ${styles[color]}`}
      >
        {/* Faceted specular glint */}
        <span className="absolute top-[18%] left-[22%] w-[32%] h-[26%] rounded-full bg-white/55 blur-[0.4px]" />
      </span>
    </span>
  );
}

export type KnobVariant = 'neve' | 'machined' | 'fluted';
export type FlutedColor = 'red' | 'brown' | 'charcoal' | 'blue' | 'cream' | 'gold';

interface HardwareKnobProps {
  value: number; // 0..1 normalized
  defaultValue?: number;
  onChange: (nextValue: number) => void;
  onSelect?: () => void;
  size?: number;
  variant?: KnobVariant;
  flutedColor?: FlutedColor;
  label?: string;
  subLabel?: string;
  readout?: string;
  minLabel?: string;
  maxLabel?: string;
  selected?: boolean;
  disabled?: boolean;
  lightSurface?: boolean;
}

const MIN_ANGLE = -135;
const MAX_ANGLE = 135;

const FLUTED_PALETTE: Record<
  FlutedColor,
  { outer: string; mid: string; highlight: string; capTop: string; capBottom: string; indicator: string }
> = {
  red: {
    outer: '#4a0f0f',
    mid: '#871c1c',
    highlight: '#c8423f',
    capTop: '#a82a27',
    capBottom: '#5c1212',
    indicator: '#f8fafc',
  },
  brown: {
    outer: '#361f0f',
    mid: '#683d1f',
    highlight: '#a06438',
    capTop: '#7d4a26',
    capBottom: '#432512',
    indicator: '#f8fafc',
  },
  charcoal: {
    outer: '#111419',
    mid: '#2c313b',
    highlight: '#596373',
    capTop: '#3c434f',
    capBottom: '#1a1e24',
    indicator: '#f8fafc',
  },
  blue: {
    outer: '#0e253d',
    mid: '#1c4a78',
    highlight: '#4786c7',
    capTop: '#2a639c',
    capBottom: '#133150',
    indicator: '#f8fafc',
  },
  cream: {
    outer: '#6e6453',
    mid: '#c4b89f',
    highlight: '#faf4e6',
    capTop: '#ebe3cf',
    capBottom: '#b0a389',
    indicator: '#181c22',
  },
  gold: {
    outer: '#523b10',
    mid: '#9e7625',
    highlight: '#f7d983',
    capTop: '#d4a644',
    capBottom: '#785716',
    indicator: '#181410',
  },
};

/**
 * Precision Neve / Universal Audio inspired rotary potentiometer:
 * - Pointer-capture drag with immediate release on pointerup/pointercancel/lostpointercapture/blur
 * - Click-to-snap angle around dial (when drag movement < 3px)
 * - Double-click resets to defaultValue
 * - Zero hover-to-change triggers
 */
export function HardwareKnob({
  value,
  defaultValue = 0.5,
  onChange,
  onSelect,
  size = 54,
  variant = 'machined',
  flutedColor = 'charcoal',
  label,
  subLabel,
  readout,
  minLabel,
  maxLabel,
  selected = false,
  disabled = false,
  lightSurface = false,
}: HardwareKnobProps) {
  const uid = useId().replace(/:/g, '');
  const knobRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    startVal: number;
    moved: boolean;
  } | null>(null);
  const [dragging, setDragging] = useState(false);

  const clamped = Math.max(0, Math.min(1, value));
  const angle = MIN_ANGLE + clamped * (MAX_ANGLE - MIN_ANGLE);

  const releaseDrag = useCallback(() => {
    const state = dragRef.current;
    if (!state) return;
    if (knobRef.current && knobRef.current.hasPointerCapture(state.pointerId)) {
      try {
        knobRef.current.releasePointerCapture(state.pointerId);
      } catch {
        // ignore
      }
    }
    dragRef.current = null;
    setDragging(false);
  }, []);

  useEffect(() => {
    if (!dragging) return;
    const handleWindowBlur = () => releaseDrag();
    window.addEventListener('blur', handleWindowBlur);
    return () => window.removeEventListener('blur', handleWindowBlur);
  }, [dragging, releaseDrag]);

  const computeClickSnapValue = (clientX: number, clientY: number): number | null => {
    const el = knobRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    if (Math.hypot(dx, dy) < rect.width * 0.14) return null;
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg > 180) deg -= 360;
    const clampedDeg = Math.max(MIN_ANGLE, Math.min(MAX_ANGLE, deg));
    return (clampedDeg - MIN_ANGLE) / (MAX_ANGLE - MIN_ANGLE);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onSelect?.();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startVal: clamped,
      moved: false,
    };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state || !state.active || state.pointerId !== e.pointerId) return;
    const dy = state.startY - e.clientY;
    const dx = e.clientX - state.startX;
    if (!state.moved && Math.hypot(dx, dy) >= 3) {
      state.moved = true;
    }
    if (state.moved) {
      const sensitivity = e.shiftKey ? 360 : 140;
      const next = Math.max(0, Math.min(1, state.startVal + dy / sensitivity));
      onChange(next);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (state && state.pointerId === e.pointerId && !state.moved) {
      const snapped = computeClickSnapValue(e.clientX, e.clientY);
      if (snapped !== null) {
        onChange(snapped);
      }
    }
    releaseDrag();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const step = e.shiftKey ? 0.01 : 0.05;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      onChange(Math.min(1, clamped + step));
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      onChange(Math.max(0, clamped - step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(1);
    }
  };

  const ticks = Array.from({ length: 11 }, (_, idx) => {
    const tAngle = MIN_ANGLE + (idx / 10) * (MAX_ANGLE - MIN_ANGLE);
    const rad = ((tAngle - 90) * Math.PI) / 180;
    const rOuter = size * 0.49;
    const rInner = size * (idx % 5 === 0 ? 0.4 : 0.425);
    const cx = size / 2;
    const cy = size / 2;
    return {
      x1: cx + Math.cos(rad) * rInner,
      y1: cy + Math.sin(rad) * rInner,
      x2: cx + Math.cos(rad) * rOuter,
      y2: cy + Math.sin(rad) * rOuter,
      lit: idx / 10 <= clamped + 0.01,
    };
  });

  const fluted = FLUTED_PALETTE[flutedColor];
  const radius = size * 0.345;
  const cx = size / 2;
  const cy = size / 2;

  return (
    <div className="flex flex-col items-center select-none">
      <div
        ref={knobRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label || 'Control Knob'}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped * 100)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={releaseDrag}
        onLostPointerCapture={releaseDrag}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (!disabled) onChange(defaultValue);
        }}
        onKeyDown={handleKeyDown}
        style={{ width: size, height: size }}
        className={`relative rounded-full touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80 ${
          disabled ? 'opacity-45 cursor-not-allowed' : dragging ? 'cursor-grabbing' : 'cursor-ns-resize'
        } ${
          selected
            ? 'ring-2 ring-amber-400/90 shadow-[0_0_16px_rgba(251,191,36,0.45)]'
            : ''
        }`}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="overflow-visible">
          <defs>
            <linearGradient id={`machCap_${uid}`} x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stopColor="#eef2f6" />
              <stop offset="38%" stopColor="#a7b1bf" />
              <stop offset="72%" stopColor="#5d6776" />
              <stop offset="100%" stopColor="#2c323c" />
            </linearGradient>
            <radialGradient id={`neveCap_${uid}`} cx="38%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#465060" />
              <stop offset="55%" stopColor="#212731" />
              <stop offset="100%" stopColor="#10141a" />
            </radialGradient>
            <linearGradient id={`flutedCap_${uid}`} x1="20%" y1="10%" x2="80%" y2="90%">
              <stop offset="0%" stopColor={fluted.capTop} />
              <stop offset="100%" stopColor={fluted.capBottom} />
            </linearGradient>
          </defs>

          {/* Dial tick marks */}
          {ticks.map((t, idx) => (
            <line
              key={idx}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={
                lightSurface
                  ? t.lit
                    ? '#181e26'
                    : '#626c7a'
                  : t.lit
                    ? '#fbbf24'
                    : '#4a5464'
              }
              strokeWidth={idx % 5 === 0 ? 1.6 : 1.05}
              strokeLinecap="round"
            />
          ))}

          {/* Multi-layer grounded contact shadow */}
          <ellipse
            cx={cx}
            cy={cy + 3.2}
            rx={radius + 2.4}
            ry={radius + 1.8}
            fill="rgba(0,0,0,0.58)"
          />
          <circle
            cx={cx}
            cy={cy + 1.4}
            r={radius + 1.4}
            fill="rgba(0,0,0,0.45)"
          />

          {variant === 'fluted' ? (
            <g transform={`rotate(${angle} ${cx} ${cy})`}>
              {/* Skirt bevel */}
              <circle
                cx={cx}
                cy={cy}
                r={radius + 2}
                fill={fluted.outer}
                stroke="rgba(0,0,0,0.75)"
                strokeWidth="1.2"
              />
              {/* 6-flute Davies 1510 bakelite ribs */}
              {[0, 60, 120, 180, 240, 300].map((deg) => {
                const rad = (deg * Math.PI) / 180;
                const fx = cx + Math.cos(rad) * (radius * 0.78);
                const fy = cy + Math.sin(rad) * (radius * 0.78);
                return (
                  <circle
                    key={deg}
                    cx={fx}
                    cy={fy}
                    r={radius * 0.34}
                    fill={fluted.mid}
                    stroke={fluted.outer}
                    strokeWidth="0.95"
                  />
                );
              })}
              {/* Sculpted glossy top cap */}
              <circle
                cx={cx}
                cy={cy}
                r={radius * 0.74}
                fill={`url(#flutedCap_${uid})`}
                stroke={fluted.highlight}
                strokeWidth="1.15"
              />
              <circle
                cx={cx}
                cy={cy}
                r={radius * 0.54}
                fill="none"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="0.8"
              />
              {/* Crisp engraved indicator bar */}
              <line
                x1={cx}
                y1={cy - radius * 0.14}
                x2={cx}
                y2={cy - radius * 0.96}
                stroke={fluted.indicator}
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </g>
          ) : variant === 'neve' ? (
            <g transform={`rotate(${angle} ${cx} ${cy})`}>
              {/* Knurled Neve perimeter */}
              <circle
                cx={cx}
                cy={cy}
                r={radius + 1.8}
                fill="#14181f"
                stroke="#4d586a"
                strokeWidth="1.8"
                strokeDasharray="2.2 1.6"
              />
              <circle
                cx={cx}
                cy={cy}
                r={radius * 0.84}
                fill={`url(#neveCap_${uid})`}
                stroke="#647287"
                strokeWidth="0.95"
              />
              <circle
                cx={cx}
                cy={cy}
                r={radius * 0.45}
                fill="#1d232c"
                stroke="rgba(255,255,255,0.15)"
                strokeWidth="0.7"
              />
              <line
                x1={cx}
                y1={cy - radius * 0.14}
                x2={cx}
                y2={cy - radius * 0.88}
                stroke="#fbbf24"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </g>
          ) : (
            <g transform={`rotate(${angle} ${cx} ${cy})`}>
              {/* Universal Audio / Neve machined aluminum knurled collar */}
              <circle
                cx={cx}
                cy={cy}
                r={radius + 2}
                fill="#12161d"
                stroke="#455061"
                strokeWidth="1.6"
                strokeDasharray="2.6 1.5"
              />
              <circle
                cx={cx}
                cy={cy}
                r={radius * 0.86}
                fill={`url(#machCap_${uid})`}
                stroke="#f1f5f9"
                strokeOpacity="0.45"
                strokeWidth="1"
              />
              <circle
                cx={cx}
                cy={cy}
                r={radius * 0.64}
                fill="none"
                stroke="rgba(15,20,28,0.28)"
                strokeWidth="0.8"
              />
              {/* Machined black notch indicator */}
              <line
                x1={cx}
                y1={cy - radius * 0.14}
                x2={cx}
                y2={cy - radius * 0.86}
                stroke="#0f131a"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </g>
          )}
        </svg>
      </div>

      {(minLabel || maxLabel) && (
        <div className="flex items-center justify-between w-full px-0.5 -mt-1 text-[9px] text-slate-400">
          <span>{minLabel}</span>
          <span>{maxLabel}</span>
        </div>
      )}

      {label && (
        <span
          className={`mt-1 text-[10px] font-semibold tracking-wider uppercase text-center leading-tight whitespace-nowrap ${
            lightSurface ? 'text-[#1c222b]' : 'text-[#dce2ec]'
          }`}
        >
          {label}
        </span>
      )}
      {subLabel && (
        <span
          className={`text-[9px] font-medium tracking-wide uppercase leading-tight whitespace-nowrap ${
            lightSurface ? 'text-[#39414f]' : 'text-slate-400'
          }`}
        >
          {subLabel}
        </span>
      )}
      {readout && (
        <span
          className={`text-[9px] font-mono tabular-nums leading-tight mt-0.5 ${
            lightSurface ? 'text-[#28303b]' : 'text-amber-300/90'
          }`}
        >
          {readout}
        </span>
      )}
    </div>
  );
}

interface ChromeToggleProps {
  options: string[];
  activeIndex: number;
  onChange: (nextIndex: number) => void;
  title?: string;
  lightSurface?: boolean;
}

export function ChromeToggleSwitch({
  options,
  activeIndex,
  onChange,
  title,
  lightSurface = false,
}: ChromeToggleProps) {
  const count = options.length;
  const safeIdx = Math.max(0, Math.min(count - 1, activeIndex));
  const batOffsetY =
    count === 3 ? (safeIdx === 0 ? -7 : safeIdx === 1 ? 0 : 7) : safeIdx === 0 ? -6 : 6;

  return (
    <div className="flex flex-col items-center select-none">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onChange((safeIdx + 1) % count);
          }}
          aria-label={title || 'Hardware Toggle Switch'}
          className="relative w-7 h-7 rounded-full bg-gradient-to-b from-[#e2e8f0] via-[#8f99a8] to-[#464f5e] border border-[#1a2028] shadow-[0_3px_7px_rgba(0,0,0,0.6),inset_0_1px_1px_rgba(255,255,255,0.75)] flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        >
          <span className="w-4 h-4 rounded-full bg-[#14181f] border border-[#566070] shadow-inner flex items-center justify-center">
            <span
              style={{ transform: `translateY(${batOffsetY}px)` }}
              className="w-2.5 h-3.5 rounded-full bg-gradient-to-b from-[#ffffff] via-[#c2cbd8] to-[#566070] shadow-[0_2px_4px_rgba(0,0,0,0.78)] transition-transform duration-150"
            />
          </span>
        </button>

        <div className="flex flex-col gap-0.5 text-left">
          {options.map((opt, idx) => (
            <button
              key={opt}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange(idx);
              }}
              className={`text-[9px] leading-tight tracking-wide cursor-pointer text-left transition-colors ${
                idx === safeIdx
                  ? lightSurface
                    ? 'font-bold text-[#12161c]'
                    : 'font-bold text-amber-300'
                  : lightSurface
                    ? 'font-medium text-[#4e5765] hover:text-[#1b212a]'
                    : 'font-medium text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      {title && (
        <span
          className={`mt-1 text-[9.5px] font-semibold tracking-wider uppercase whitespace-nowrap ${
            lightSurface ? 'text-[#202731]' : 'text-slate-300'
          }`}
        >
          {title}
        </span>
      )}
    </div>
  );
}

export function AnalogVuMeter({ vuDb }: { vuDb: number }) {
  const norm = Math.max(0, Math.min(1, (vuDb + 24) / 27));
  const needleDeg = -44 + norm * 88;
  const hot = vuDb > -1.5;

  return (
    <div className="relative w-[96px] h-[54px] rounded bezel-recess p-[3px] border border-[#3a4250] shrink-0">
      <div
        className="relative w-full h-full rounded-[2px] overflow-hidden shadow-[inset_0_2px_6px_rgba(92,58,12,0.55)]"
        style={{
          background:
            'radial-gradient(ellipse 88% 95% at 50% 100%, #ffebb3 0%, #f5c668 55%, #b57e2d 100%)',
        }}
      >
        <svg viewBox="0 0 90 48" className="w-full h-full">
          <path d="M 10 35 A 42 42 0 0 1 65 16" fill="none" stroke="#2a2216" strokeWidth="1.4" />
          <path d="M 65 16 A 42 42 0 0 1 80 35" fill="none" stroke="#b91c1c" strokeWidth="2.4" />
          <text x="11" y="21" fontSize="5.5" fill="#2a2216" fontWeight="700" fontFamily="monospace">
            -20
          </text>
          <text x="31" y="14" fontSize="5.5" fill="#2a2216" fontWeight="700" fontFamily="monospace">
            -7
          </text>
          <text x="53" y="13" fontSize="5.5" fill="#2a2216" fontWeight="700" fontFamily="monospace">
            0
          </text>
          <text x="70" y="21" fontSize="5.5" fill="#991b1b" fontWeight="700" fontFamily="monospace">
            +3
          </text>
          <text
            x="45"
            y="34"
            textAnchor="middle"
            fontSize="8.5"
            fill="#2b2013"
            fontWeight="700"
            letterSpacing="0.8"
          >
            VU
          </text>
          <g transform={`rotate(${needleDeg} 45 50)`}>
            <line
              x1="45"
              y1="50"
              x2="45"
              y2="9"
              stroke={hot ? '#991b1b' : '#181410'}
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </g>
          <circle cx="45" cy="48" r="5" fill="#181c23" />
        </svg>
        {/* Subtle glass sheen */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[42%] bg-gradient-to-b from-white/25 to-transparent" />
      </div>
    </div>
  );
}

interface CpuUsageMeterProps {
  cpuPercent: number;
  warning: boolean;
  ecoShedEnabled: boolean;
  onToggleEcoShed: () => void;
}

export function CpuUsageMeter({
  cpuPercent,
  warning,
  ecoShedEnabled,
  onToggleEcoShed,
}: CpuUsageMeterProps) {
  const segments = 10;
  const litCount = Math.max(1, Math.round((cpuPercent / 100) * segments));

  return (
    <button
      type="button"
      onClick={onToggleEcoShed}
      title="Click to toggle Eco CPU Shed Mode (auto-drops to 2x oversampling >=85%)"
      className={`flex items-center gap-1.5 px-2 py-1 rounded border transition-colors cursor-pointer shrink-0 ${
        warning
          ? 'bg-[#2a1416] border-red-500/80 shadow-[0_0_12px_rgba(239,68,68,0.35)]'
          : 'bezel-recess border-[#313946] hover:border-[#4b5668]'
      }`}
    >
      <div className="relative flex flex-col-reverse gap-[2px] w-3 h-[42px] bg-[#080a0e] p-[2px] rounded-[2px] border border-[#28303c]">
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-[15%] h-[1px] bg-red-400/90 z-10"
        />
        {Array.from({ length: segments }, (_, i) => {
          const isLit = i < litCount;
          const pct = ((i + 1) / segments) * 100;
          const color =
            pct >= 85
              ? isLit
                ? 'bg-red-500 shadow-[0_0_5px_#ef4444]'
                : 'bg-red-950/50'
              : pct >= 60
                ? isLit
                  ? 'bg-amber-400 shadow-[0_0_4px_#fbbf24]'
                  : 'bg-amber-950/45'
                : isLit
                  ? 'bg-emerald-400 shadow-[0_0_4px_#34d399]'
                  : 'bg-emerald-950/45';
          return <span key={i} className={`w-full flex-1 rounded-[1px] ${color}`} />;
        })}
      </div>

      <div className="flex flex-col items-start text-left leading-tight">
        <span className="text-[8px] font-semibold tracking-wider text-slate-400 uppercase">
          CPU USAGE
        </span>
        <span
          className={`text-[11px] font-mono font-bold tabular-nums ${
            warning ? 'text-red-400' : 'text-amber-300'
          }`}
        >
          CPU: {cpuPercent}%
        </span>
        <span
          className={`text-[7.5px] font-mono uppercase tracking-tight ${
            warning
              ? 'text-red-300'
              : ecoShedEnabled
                ? 'text-emerald-300'
                : 'text-slate-500'
          }`}
        >
          {warning ? 'WARN >=85%' : ecoShedEnabled ? 'ECO SHED ON' : '85% LIMIT'}
        </span>
      </div>
    </button>
  );
}
