import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CATALOG_BY_ID } from '../dsp/catalog';
import { AudioSourceMode } from '../dsp/engine';
import {
  ChainUnitInstance,
  CHASSIS_FINISHES,
  CustomPedalDefinition,
  SelectionTarget,
} from '../state/presetSchema';
import { CornerChassisScrews, JewelLed, RackScrew } from './HardwareControls';

interface PedalboardViewProps {
  chain: ChainUnitInstance[];
  customPedalsById: Record<string, CustomPedalDefinition>;
  selection: SelectionTarget;
  sourceMode: AudioSourceMode;
  limiterEnabled: boolean;
  monoBelowHz: number;
  onSelect: (target: SelectionTarget) => void;
  onToggleUnitBypass: (instanceId: string) => void;
  onInsertModel: (modelId: string, insertIndex?: number) => void;
  onReorderUnits: (fromIndex: number, toIndex: number) => void;
  onRemoveUnit: (instanceId: string) => void;
  onOpenBuilder: () => void;
}

const FINISH_CLASS: Record<string, string> = {
  'raw-aluminum': 'finish-raw-aluminum',
  'powder-charcoal': 'finish-powder-charcoal',
  'powder-oxblood': 'finish-powder-oxblood',
  'powder-green': 'finish-powder-green',
  'powder-cobalt': 'finish-powder-cobalt',
  'powder-cream': 'finish-powder-cream',
  'relic-patina': 'finish-relic-patina',
};

const CAP_HEX: Record<string, string> = {
  red: '#9a2323',
  brown: '#6f4222',
  charcoal: '#292f38',
  blue: '#225285',
  cream: '#dfd6c2',
  gold: '#c29335',
};

// Target vertical portrait stompbox aspect ratio (width / height ≈ 0.64 -> between 3:5 [0.60] and 2:3 [0.667])
const PORTRAIT_ASPECT = 0.64;

interface SlotMetrics {
  boxW: number;
  boxH: number;
  knobSize: number;
  smallKnobSize: number;
  footSize: number;
  ledSize: number;
  screwSize: number;
  screwInset: number;
  titlePx: number;
  subPx: number;
  padPx: number;
  compact: boolean;
  ultraCompact: boolean;
  hero: boolean;
}

type DropTarget =
  | { kind: 'unit'; index: number; side: 'before' | 'after' }
  | { kind: 'open-bay'; slotIndex: number }
  | null;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function computeSlotMetrics(boxW: number, boxH: number): SlotMetrics {
  const knobSize = Math.round(clamp(Math.min(boxW * 0.24, boxH * 0.145), 14, 52));
  const smallKnobSize = Math.round(clamp(knobSize * 0.84, 12, 44));
  const footSize = Math.round(clamp(Math.min(boxW * 0.25, boxH * 0.145), 16, 52));
  const ledSize = Math.round(clamp(boxW * 0.068, 6, 15));
  const screwSize = Math.round(clamp(boxW * 0.055, 6, 12));
  const screwInset = Math.round(clamp(boxW * 0.045, 5, 11));
  const titlePx = Math.round(clamp(Math.min(boxW * 0.105, boxH * 0.065), 8.5, 22));
  const subPx = Math.round(clamp(titlePx * 0.54, 6, 11));
  const padPx = Math.round(clamp(boxW * 0.075, 6, 18));
  const compact = boxW < 150 || boxH < 235;
  const ultraCompact = boxW < 118 || boxH < 185;
  const hero = boxW > 260 && boxH > 380;
  return {
    boxW,
    boxH,
    knobSize,
    smallKnobSize,
    footSize,
    ledSize,
    screwSize,
    screwInset,
    titlePx,
    subPx,
    padPx,
    compact,
    ultraCompact,
    hero,
  };
}

/**
 * Computes the optimal (cols, rows) and portrait stompbox dimensions (boxW, boxH)
 * that maximize portrait card area inside (deckW, deckH) with zero scrollbars and
 * clean unobstructed channels for strict left-to-right patch cables.
 */
function solvePortraitGrid(
  count: number,
  deckW: number,
  deckH: number,
): {
  cols: number;
  rows: number;
  colGap: number;
  rowGap: number;
  padX: number;
  padY: number;
  cellW: number;
  cellH: number;
  boxW: number;
  boxH: number;
} {
  if (count <= 0) {
    return {
      cols: 1,
      rows: 1,
      colGap: 0,
      rowGap: 0,
      padX: 14,
      padY: 12,
      cellW: Math.max(120, deckW - 28),
      cellH: Math.max(120, deckH - 24),
      boxW: 200,
      boxH: 312,
    };
  }

  let bestScore = -1;
  let best = {
    cols: 1,
    rows: 1,
    colGap: 14,
    rowGap: 18,
    padX: 16,
    padY: 12,
    cellW: 200,
    cellH: 312,
    boxW: 200,
    boxH: 312,
  };

  const maxCols = Math.min(count, Math.max(4, Math.ceil(Math.sqrt(count * 2.4))));

  for (let cols = 1; cols <= maxCols; cols++) {
    const rows = Math.ceil(count / cols);
    const colGap = cols <= 1 ? 0 : Math.round(clamp(deckW * 0.016, 12, 20));
    const rowGap = rows <= 1 ? 0 : Math.round(clamp(deckH * 0.032, 16, 26));
    const padX = Math.round(clamp(deckW * 0.02, 12, 22));
    const padY = Math.round(clamp(deckH * 0.018, 10, 18));

    const cellW = (deckW - padX * 2 - colGap * (cols - 1)) / cols;
    const cellH = (deckH - padY * 2 - rowGap * (rows - 1)) / rows;
    if (cellW < 58 || cellH < 92) continue;

    // Portrait card fits inside ~94% of cell while preserving ~2:3 to 3:5 aspect (0.62..0.67)
    const maxW = cellW * 0.94;
    const maxH = cellH * 0.96;

    let boxW: number;
    let boxH: number;
    if (maxW / maxH > PORTRAIT_ASPECT) {
      boxH = maxH;
      boxW = boxH * PORTRAIT_ASPECT;
    } else {
      boxW = maxW;
      boxH = boxW / PORTRAIT_ASPECT;
    }

    // Maximize individual stompbox area; on near-ties, prefer fewer row wraps & cleaner deck fill
    const area = boxW * boxH;
    const emptyCellsPenalty = (cols * rows - count) * 0.008;
    const wrapPenalty = (rows - 1) * 0.012;
    const score = area * (1 - emptyCellsPenalty - wrapPenalty);

    if (score > bestScore) {
      bestScore = score;
      best = {
        cols,
        rows,
        colGap,
        rowGap,
        padX,
        padY,
        cellW,
        cellH,
        boxW: Math.round(boxW),
        boxH: Math.round(boxH),
      };
    }
  }

  return best;
}

// Strict left-to-right placement on EVERY row (0 -> 1 -> 2 ... -> N)
function strictLtrCoords(chainIndex: number, cols: number): { row: number; col: number } {
  return {
    row: Math.floor(chainIndex / cols),
    col: chainIndex % cols,
  };
}

function MiniFaceKnob({
  value,
  size = 24,
  fill = '#181c23',
  lightCap = false,
  label,
}: {
  value: number;
  size?: number;
  fill?: string;
  lightCap?: boolean;
  label?: string;
}) {
  const deg = -135 + Math.max(0, Math.min(1, value)) * 270;
  return (
    <span className="inline-flex flex-col items-center gap-0.5 shrink-0">
      <span
        style={{ width: size, height: size, backgroundColor: fill }}
        className="relative inline-flex items-center justify-center rounded-full border border-black/85 shadow-[0_3px_6px_rgba(0,0,0,0.82),inset_0_1px_1.5px_rgba(255,255,255,0.28)] shrink-0"
      >
        <span
          style={{ transform: `rotate(${deg}deg)` }}
          className="w-full h-full flex items-start justify-center pt-[2px]"
        >
          <span
            style={{ width: Math.max(2, Math.round(size * 0.09)) }}
            className={`h-[38%] rounded-full ${lightCap ? 'bg-[#171b22]' : 'bg-slate-100'}`}
          />
        </span>
      </span>
      {label && (
        <span className="text-[7.5px] font-mono font-bold uppercase tracking-[0.12em] text-white/75 leading-none">
          {label}
        </span>
      )}
    </span>
  );
}

function ChromeFootswitch({ size = 26 }: { size?: number }) {
  return (
    <span
      style={{ width: size, height: size }}
      className="rounded-full bg-gradient-to-b from-[#e4eaf2] via-[#8c97a7] to-[#3a4250] border border-[#141820] shadow-[0_4px_10px_rgba(0,0,0,0.8),inset_0_1px_1.5px_rgba(255,255,255,0.88)] flex items-center justify-center shrink-0"
    >
      <span
        style={{
          width: Math.round(size * 0.56),
          height: Math.round(size * 0.56),
        }}
        className="rounded-full bg-gradient-to-b from-[#ffffff] via-[#bcc5d1] to-[#5d6776] border border-[#3e4654] shadow-inner"
      />
    </span>
  );
}

function EdgeInsertionBar({ side }: { side: 'before' | 'after' }) {
  const isLeft = side === 'before';
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute top-[2%] bottom-[10%] z-30 flex flex-col items-center justify-between ${
        isLeft ? '-left-[9px]' : '-right-[9px]'
      }`}
    >
      <span className="w-[8px] h-[8px] rotate-45 rounded-[1px] bg-amber-300 border border-[#1a1308] shadow-[0_0_10px_rgba(251,191,36,0.95)] shrink-0" />
      <span className="w-[3.5px] flex-1 my-[1px] rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.95),0_0_22px_rgba(245,158,11,0.65)]" />
      <span className="w-[8px] h-[8px] rotate-45 rounded-[1px] bg-amber-300 border border-[#1a1308] shadow-[0_0_10px_rgba(251,191,36,0.95)] shrink-0" />
      <span
        className={`absolute inset-y-1 w-[14px] pointer-events-none ${
          isLeft
            ? 'left-[3px] bg-gradient-to-r from-amber-400/28 to-transparent'
            : 'right-[3px] bg-gradient-to-l from-amber-400/28 to-transparent'
        }`}
      />
    </span>
  );
}

interface GridSlotRect {
  unit: ChainUnitInstance;
  chainIndex: number;
  row: number;
  col: number;
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

export function PedalboardView({
  chain,
  customPedalsById,
  selection,
  sourceMode,
  limiterEnabled,
  monoBelowHz,
  onSelect,
  onToggleUnitBypass,
  onInsertModel,
  onReorderUnits,
  onRemoveUnit,
  onOpenBuilder,
}: PedalboardViewProps) {
  const deckMeasureRef = useRef<HTMLDivElement | null>(null);
  const [deckSize, setDeckSize] = useState({ width: 830, height: 650 });
  const [dropTarget, setDropTarget] = useState<DropTarget>(null);
  const [draggingUnitId, setDraggingUnitId] = useState<string | null>(null);
  const [draggingFromIndex, setDraggingFromIndex] = useState<number | null>(null);
  const [isDeckDragOver, setIsDeckDragOver] = useState(false);
  const [trashHover, setTrashHover] = useState(false);

  // Measure pre-transform layout dimensions inside the 1600x900 stage with ResizeObserver
  useLayoutEffect(() => {
    const el = deckMeasureRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setDeckSize((prev) =>
          Math.abs(prev.width - w) < 0.5 && Math.abs(prev.height - h) < 0.5
            ? prev
            : { width: w, height: h },
        );
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const clearDrag = () => {
      setDraggingUnitId(null);
      setDraggingFromIndex(null);
      setDropTarget(null);
      setIsDeckDragOver(false);
      setTrashHover(false);
    };
    window.addEventListener('dragend', clearDrag);
    return () => window.removeEventListener('dragend', clearDrag);
  }, []);

  const count = chain.length;
  const { cols, rows, colGap, rowGap, padX, padY, cellW, cellH, boxW, boxH } = solvePortraitGrid(
    count,
    deckSize.width,
    deckSize.height,
  );
  const metrics = computeSlotMetrics(boxW, boxH);

  // Strict Left-to-Right pixel rects for every mounted portrait stompbox
  const slotRects: GridSlotRect[] = chain.map((unit, chainIndex) => {
    const { row, col } = strictLtrCoords(chainIndex, cols);
    const cellX = padX + col * (cellW + colGap);
    const cellY = padY + row * (cellH + rowGap);
    const x = cellX + (cellW - boxW) / 2;
    const y = cellY + (cellH - boxH) / 2;
    return {
      unit,
      chainIndex,
      row,
      col,
      x,
      y,
      w: boxW,
      h: boxH,
      cx: x + boxW / 2,
      // Jack vertical alignment centered on the upper-middle of the stompbox enclosure
      cy: y + boxH * 0.44,
    };
  });

  // Trailing open slots in partially filled final row (strict L->R order)
  const totalGridCells = count === 0 ? 0 : cols * rows;
  const openSlots: Array<{ slotIndex: number; row: number; col: number }> = [];
  for (let idx = count; idx < totalGridCells; idx++) {
    const { row, col } = strictLtrCoords(idx, cols);
    openSlots.push({ slotIndex: idx, row, col });
  }

  const cableColors = ['#182332', '#3a1d1d', '#1c2d22', '#342718', '#232833'];

  const isNoOpBoardDrop = (index: number, side: 'before' | 'after'): boolean => {
    if (draggingFromIndex === null) return false;
    const rawInsertion = side === 'before' ? index : index + 1;
    const targetIdx = draggingFromIndex < rawInsertion ? rawInsertion - 1 : rawInsertion;
    return targetIdx === draggingFromIndex;
  };

  const handleDropOnUnitEdge = (
    e: React.DragEvent,
    targetUnitIndex: number,
    side: 'before' | 'after',
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDropTarget(null);
    setIsDeckDragOver(false);
    setTrashHover(false);
    const raw = e.dataTransfer.getData('application/x-frankein-drag');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as {
        kind: string;
        modelId?: string;
        fromIndex?: number;
      };
      const rawInsertion = side === 'before' ? targetUnitIndex : targetUnitIndex + 1;

      if (payload.kind === 'board-unit' && typeof payload.fromIndex === 'number') {
        const toIndex =
          payload.fromIndex < rawInsertion ? rawInsertion - 1 : rawInsertion;
        const clampedTarget = Math.min(chain.length - 1, Math.max(0, toIndex));
        if (payload.fromIndex !== clampedTarget) {
          onReorderUnits(payload.fromIndex, clampedTarget);
        }
      } else if (payload.kind === 'catalog-model' && payload.modelId) {
        const clampedInsert = Math.min(chain.length, Math.max(0, rawInsertion));
        onInsertModel(payload.modelId, clampedInsert);
      }
    } catch {
      // ignore
    }
    setDraggingUnitId(null);
    setDraggingFromIndex(null);
  };

  const handleDropOnOpenBay = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDropTarget(null);
    setIsDeckDragOver(false);
    setTrashHover(false);
    const raw = e.dataTransfer.getData('application/x-frankein-drag');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as {
        kind: string;
        modelId?: string;
        fromIndex?: number;
      };
      if (payload.kind === 'catalog-model' && payload.modelId) {
        onInsertModel(payload.modelId, chain.length);
      } else if (payload.kind === 'board-unit' && typeof payload.fromIndex === 'number') {
        const lastIdx = Math.max(0, chain.length - 1);
        if (payload.fromIndex !== lastIdx) {
          onReorderUnits(payload.fromIndex, lastIdx);
        }
      }
    } catch {
      // ignore
    }
    setDraggingUnitId(null);
    setDraggingFromIndex(null);
  };

  const handleDropOnDeck = (e: React.DragEvent) => {
    e.preventDefault();
    setDropTarget(null);
    setIsDeckDragOver(false);
    setTrashHover(false);
    const raw = e.dataTransfer.getData('application/x-frankein-drag');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as {
        kind: string;
        modelId?: string;
        fromIndex?: number;
      };
      if (payload.kind === 'catalog-model' && payload.modelId) {
        onInsertModel(payload.modelId);
      } else if (payload.kind === 'board-unit' && typeof payload.fromIndex === 'number') {
        onReorderUnits(payload.fromIndex, Math.max(0, chain.length - 1));
      }
    } catch {
      // ignore
    }
    setDraggingUnitId(null);
    setDraggingFromIndex(null);
  };

  const handleTrashDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setTrashHover(false);
    setDropTarget(null);
    setIsDeckDragOver(false);
    const raw = e.dataTransfer.getData('application/x-frankein-drag');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as {
        kind: string;
        instanceId?: string;
      };
      if (payload.kind === 'board-unit' && payload.instanceId) {
        onRemoveUnit(payload.instanceId);
      }
    } catch {
      // ignore
    }
    setDraggingUnitId(null);
    setDraggingFromIndex(null);
  };

  const activeCount = chain.filter((u) => !u.bypassed).length;
  const inputSelected = selection.type === 'io-input';
  const outputSelected = selection.type === 'io-output';

  return (
    <section className="h-full flex flex-col rack-panel rounded-md border border-[#3a332b] overflow-hidden min-w-0">
      {/* Header Bar + Explicit Trash / Remove Drop Zone */}
      <div className="px-3 py-1.5 border-b border-[#3a332b] bg-gradient-to-b from-[#28303d] to-[#1a202a] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <RackScrew />
          <h2 className="font-display text-[13px] font-bold tracking-[0.14em] uppercase text-[#f2d79c] whitespace-nowrap">
            PEDALBOARD RIG SIGNAL CHAIN
          </h2>
          <span className="text-[9px] font-mono text-slate-400 uppercase tracking-wider whitespace-nowrap hidden xl:inline">
            • {count === 0 ? 'READY' : `${cols}×${rows} L→R PORTRAIT GRID`}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setTrashHover(true);
            }}
            onDragLeave={() => setTrashHover(false)}
            onDrop={handleTrashDrop}
            onClick={() => {
              if (selection.type === 'chain-unit') {
                onRemoveUnit(selection.instanceId);
              }
            }}
            title="Drag any unit here to remove it from the board, or click to remove selected unit"
            className={`h-[24px] px-2.5 rounded border flex items-center gap-1.5 text-[9px] font-mono font-bold uppercase tracking-wider transition-all cursor-pointer select-none whitespace-nowrap ${
              trashHover
                ? 'bg-red-900/75 border-red-400 text-red-100 shadow-[0_0_14px_rgba(239,68,68,0.55)] scale-[1.03]'
                : draggingUnitId
                  ? 'bg-red-950/55 border-red-500/70 text-red-200'
                  : selection.type === 'chain-unit'
                    ? 'bg-[#24181b] border-[#59333a] text-red-300/95 hover:border-red-400/70 hover:bg-red-950/60'
                    : 'bezel-recess border-[#2e3645] text-slate-500'
            }`}
          >
            <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M2.5 4.2h11M6 4.2V2.6h4v1.6M4.2 4.2l.7 9.2h6.2l.7-9.2M6.8 6.8v4.2M9.2 6.8v4.2"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>{trashHover ? 'DROP TO REMOVE' : 'REMOVE / TRASH'}</span>
          </div>

          <span className="text-[9px] font-mono text-[#e6c47e] uppercase tracking-wider whitespace-nowrap">
            {activeCount}/{chain.length} ENGAGED
          </span>
          <RackScrew />
        </div>
      </div>

      {/* Main Extruded Aluminum & Walnut Pedalboard Frame */}
      <div
        className="flex-1 flex flex-col min-h-0 overflow-hidden"
        onDragOver={(e) => {
          e.preventDefault();
          if (!isDeckDragOver) setIsDeckDragOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setIsDeckDragOver(false);
            setDropTarget(null);
          }
        }}
        onDrop={handleDropOnDeck}
      >
        <div className="relative flex-1 bg-[radial-gradient(ellipse_85%_75%_at_50%_46%,#181f2a_0%,#0d1117_74%,#080b0f_100%)] shadow-[inset_0_16px_40px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden min-h-0">
          {/* Upper Brushed Extruded Pedaltrain Rail */}
          <div className="h-[16px] pedal-rail border-b border-[#52483c] flex items-center justify-between px-3 shrink-0 z-20">
            <div className="flex items-center gap-2">
              <RackScrew />
              <span className="text-[7px] font-mono tracking-[0.22em] text-[#cbb68e]/80 uppercase">
                MODULAR HYBRID DECK // STRICT LEFT-TO-RIGHT SERIES ROUTING
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[7px] font-mono tracking-[0.18em] text-slate-400 uppercase">
                {rows === 1 ? 'ROW 1 L→R' : `${rows} ROWS • STRICT L→R FLOW`}
              </span>
              <RackScrew />
            </div>
          </div>

          {/* Middle Recessed Deck Area */}
          <div className="relative flex-1 flex items-stretch min-h-0 overflow-hidden">
            {/* Subtle anodized mounting slats behind grid */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-[24%] h-[14px] pedal-rail opacity-35 border-y border-[#3b4454]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-[50%] -translate-y-1/2 h-[14px] pedal-rail opacity-35 border-y border-[#3b4454]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-[22%] h-[14px] pedal-rail opacity-30 border-y border-[#333c4b]"
            />

            {/* SLIM DOCKED LEFT INPUT JACK COLLAR (52px <= 64px) */}
            <button
              type="button"
              onClick={() => onSelect({ type: 'io-input' })}
              title="Select INPUT stage in the right Inspector (Input Trim, L/R Balance, DC Block, Signal Audition)"
              className={`group relative z-20 w-[52px] h-full border-r flex flex-col items-center justify-center gap-2 shrink-0 cursor-pointer transition-all ${
                inputSelected
                  ? 'border-[#f2d79c] bg-gradient-to-r from-[#3a2d1d] via-[#2b2923] to-[#1d222c] shadow-[inset_0_0_22px_rgba(242,215,156,0.22),6px_0_22px_rgba(242,215,156,0.25)]'
                  : 'border-[#4f3d2d] bg-gradient-to-r from-[#28221d] via-[#1e242f] to-[#161b24] hover:from-[#362b21] hover:via-[#262e3c] shadow-[6px_0_18px_rgba(0,0,0,0.7)]'
              }`}
            >
              <span className="absolute inset-y-0 left-0 w-[4px] walnut-cheek" />
              <span
                className={`text-[8.5px] font-display font-bold tracking-[0.16em] uppercase ${
                  inputSelected ? 'text-amber-200' : 'text-[#f2d79c] group-hover:text-amber-200'
                }`}
              >
                INPUT
              </span>
              <div
                className={`w-8 h-8 rounded-full bg-gradient-to-b from-[#e4eaf2] via-[#8893a4] to-[#39414f] border-2 shadow-[0_4px_8px_rgba(0,0,0,0.85)] flex items-center justify-center transition-colors ${
                  inputSelected
                    ? 'border-[#f2d79c] ring-2 ring-[#f2d79c]/45'
                    : 'border-[#11151d] group-hover:border-[#e6c47e]'
                }`}
              >
                <div className="w-3.5 h-3.5 rounded-full bg-[#090c10] border border-[#626e80] shadow-inner" />
              </div>
              <JewelLed
                active={sourceMode !== 'off' || inputSelected}
                color={sourceMode !== 'off' ? 'emerald' : 'amber'}
                size={8}
              />
              <span className="text-[6.5px] font-mono text-[#cbb68e] uppercase tracking-wider">
                {sourceMode === 'off' ? 'IN STAGE' : sourceMode.toUpperCase()}
              </span>
              <div className="absolute right-[-9px] top-1/2 -translate-y-1/2 w-[10px] h-[6px] bg-gradient-to-b from-[#454f5e] via-[#1c222c] to-[#0c0f14] rounded-r border-y border-[#657285] z-10" />
            </button>

            {/* PORTRAIT-OPTIMIZED STRICT L->R CSS GRID DECK (ZERO SCROLLBARS) */}
            <div
              ref={deckMeasureRef}
              className="relative flex-1 h-full min-w-0 min-h-0 overflow-hidden"
            >
              {count === 0 ? (
                <div className="w-full h-full flex items-center justify-center p-3">
                  {isDeckDragOver ? (
                    <div className="relative h-[88%] aspect-[0.64] rounded-xl border border-dashed border-[#4d4336] bg-amber-500/[0.04] flex flex-col items-center justify-center gap-2 px-4 text-center transition-all">
                      <EdgeInsertionBar side="before" />
                      <span className="font-display text-[17px] font-bold tracking-[0.16em] uppercase text-[#f2d79c]">
                        DROP TO MOUNT UNIT 01
                      </span>
                      <span className="text-[10px] font-mono text-amber-200/80 uppercase tracking-widest">
                        FIRST PORTRAIT SLOT
                      </span>
                    </div>
                  ) : (
                    <div className="relative z-10 max-h-[34%] w-full max-w-[460px] flex flex-col items-center justify-center gap-2 px-6 py-4 rounded-lg border-2 border-dashed border-[#4c4234] bg-[#121720]/90 text-center">
                      <span className="font-display text-[14px] font-bold tracking-[0.16em] uppercase text-[#f2d79c]">
                        SIGNAL DECK EMPTY — STRAIGHT WIRE BYPASS
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 leading-snug">
                        Click or drag any Pickup, Misc Mod, Amp, Cab, Vocal FX, Stompbox, or Custom Pedal from the left catalog.
                      </span>
                      <button
                        type="button"
                        onClick={onOpenBuilder}
                        className="mt-0.5 px-3 py-1 rounded hw-btn-amber border border-amber-400/45 text-[9.5px] font-display font-bold tracking-[0.12em] uppercase text-amber-100 cursor-pointer"
                      >
                        OPEN CUSTOM PEDAL BUILDER
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {/* STRICT LEFT-TO-RIGHT PATCH CABLE SVG OVERLAY ALIGNED TO PORTRAIT SLOT JACKS */}
                  <svg
                    width={deckSize.width}
                    height={deckSize.height}
                    viewBox={`0 0 ${deckSize.width} ${deckSize.height}`}
                    className="pointer-events-none absolute inset-0 z-[18] overflow-visible"
                    aria-hidden="true"
                  >
                    <defs>
                      <filter id="ltrCableShadow" x="-15%" y="-15%" width="130%" height="140%">
                        <feDropShadow
                          dx="0"
                          dy="3"
                          stdDeviation="2.4"
                          floodColor="#000000"
                          floodOpacity="0.85"
                        />
                      </filter>
                    </defs>

                    {/* Lead-in cable: INPUT collar (left edge) -> Unit 0 left jack */}
                    {slotRects.length > 0 && (() => {
                      const first = slotRects[0];
                      const inY = deckSize.height / 2;
                      const xTarget = first.x + 1;
                      const yTarget = first.cy;
                      const dIn = `M 0 ${inY} C ${Math.max(8, xTarget * 0.45)} ${inY}, ${Math.max(8, xTarget * 0.55)} ${yTarget}, ${xTarget} ${yTarget}`;
                      return (
                        <g>
                          <path
                            d={dIn}
                            fill="none"
                            stroke="#171d26"
                            strokeWidth="5.4"
                            strokeLinecap="round"
                            filter="url(#ltrCableShadow)"
                          />
                          <path
                            d={dIn}
                            fill="none"
                            stroke="#d4af68"
                            strokeWidth="1.4"
                            strokeDasharray="3 3"
                            opacity="0.85"
                          />
                          <rect
                            x={xTarget - 4}
                            y={yTarget - 6}
                            width="5"
                            height="12"
                            rx="1.5"
                            fill="#c2cbd8"
                            stroke="#141922"
                            strokeWidth="1"
                          />
                        </g>
                      );
                    })()}

                    {/* Inter-unit cables: strictly L->R within rows + clean inter-row turnaround return to next row start */}
                    {slotRects.slice(0, -1).map((curr, i) => {
                      const next = slotRects[i + 1];
                      const jacketColor = cableColors[i % cableColors.length];

                      if (curr.row === next.row) {
                        const x1 = curr.x + curr.w - 1;
                        const x2 = next.x + 1;
                        const y1 = curr.cy;
                        const y2 = next.cy;
                        const midX = (x1 + x2) / 2;
                        const span = Math.max(8, x2 - x1);
                        const dip = Math.min(26, Math.max(10, span * 0.36));
                        const sagY = y1 + (i % 2 === 0 ? dip : -dip);
                        const d = `M ${x1} ${y1} Q ${midX} ${sagY} ${x2} ${y2}`;
                        const arrowY = y1 + (sagY - y1) * 0.52;

                        return (
                          <g key={`c_${curr.unit.instanceId}`}>
                            <rect
                              x={x1 - 1}
                              y={y1 - 6}
                              width="5"
                              height="12"
                              rx="1.5"
                              fill="#b8c2d0"
                              stroke="#161b24"
                              strokeWidth="1"
                            />
                            <rect
                              x={x2 - 4}
                              y={y2 - 6}
                              width="5"
                              height="12"
                              rx="1.5"
                              fill="#b8c2d0"
                              stroke="#161b24"
                              strokeWidth="1"
                            />
                            <path
                              d={d}
                              fill="none"
                              stroke={jacketColor}
                              strokeWidth="5.2"
                              strokeLinecap="round"
                              filter="url(#ltrCableShadow)"
                            />
                            <path
                              d={d}
                              fill="none"
                              stroke="rgba(242,215,156,0.55)"
                              strokeWidth="1.3"
                              strokeDasharray="3 3"
                              strokeLinecap="round"
                            />
                            <polygon
                              points={`${midX - 3},${arrowY - 3} ${midX + 3.5},${arrowY} ${midX - 3},${arrowY + 3}`}
                              fill="#f2d79c"
                            />
                          </g>
                        );
                      }

                      // Clean turn/drop connector: Row r right end -> dedicated inter-row channel -> Row r+1 left start
                      const xOut = curr.x + curr.w - 1;
                      const y1 = curr.cy;
                      const xIn = next.x + 1;
                      const y2 = next.cy;
                      const channelY = (curr.y + curr.h + next.y) / 2;
                      const rightBendX = Math.min(
                        deckSize.width - 5,
                        xOut + Math.max(12, Math.min(28, (deckSize.width - xOut) * 0.6)),
                      );
                      const leftBendX = Math.max(
                        5,
                        xIn - Math.max(12, Math.min(28, xIn * 0.6)),
                      );
                      const dWrap = [
                        `M ${xOut} ${y1}`,
                        `C ${rightBendX} ${y1}, ${rightBendX} ${channelY}, ${xOut - 8} ${channelY}`,
                        `L ${xIn + 8} ${channelY}`,
                        `C ${leftBendX} ${channelY}, ${leftBendX} ${y2}, ${xIn} ${y2}`,
                      ].join(' ');
                      const midChanX = (xOut + xIn) / 2;

                      return (
                        <g key={`wrap_${curr.unit.instanceId}`}>
                          <rect
                            x={xOut - 1}
                            y={y1 - 6}
                            width="5"
                            height="12"
                            rx="1.5"
                            fill="#c2cbd8"
                            stroke="#161b24"
                            strokeWidth="1"
                          />
                          <rect
                            x={xIn - 4}
                            y={y2 - 6}
                            width="5"
                            height="12"
                            rx="1.5"
                            fill="#c2cbd8"
                            stroke="#161b24"
                            strokeWidth="1"
                          />
                          <path
                            d={dWrap}
                            fill="none"
                            stroke="#1b2432"
                            strokeWidth="5.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            filter="url(#ltrCableShadow)"
                          />
                          <path
                            d={dWrap}
                            fill="none"
                            stroke="#dfba72"
                            strokeWidth="1.4"
                            strokeDasharray="4 4"
                            strokeLinecap="round"
                            opacity="0.82"
                          />
                          <circle
                            cx={midChanX}
                            cy={channelY}
                            r="5.5"
                            fill="#141922"
                            stroke="#dfba72"
                            strokeWidth="1"
                          />
                          <polygon
                            points={`${midChanX + 2.2},${channelY - 2.6} ${midChanX - 2.8},${channelY} ${midChanX + 2.2},${channelY + 2.6}`}
                            fill="#f2d79c"
                          />
                        </g>
                      );
                    })}

                    {/* Lead-out cable: Last unit right jack -> OUTPUT collar (right edge) */}
                    {slotRects.length > 0 && (() => {
                      const last = slotRects[slotRects.length - 1];
                      const xStart = last.x + last.w - 1;
                      const yStart = last.cy;
                      const outX = deckSize.width;
                      const outY = deckSize.height / 2;
                      const dOut = `M ${xStart} ${yStart} C ${(xStart + outX) / 2} ${yStart}, ${(xStart + outX) / 2} ${outY}, ${outX} ${outY}`;
                      return (
                        <g>
                          <rect
                            x={xStart - 1}
                            y={yStart - 6}
                            width="5"
                            height="12"
                            rx="1.5"
                            fill="#c2cbd8"
                            stroke="#141922"
                            strokeWidth="1"
                          />
                          <path
                            d={dOut}
                            fill="none"
                            stroke="#171d26"
                            strokeWidth="5.4"
                            strokeLinecap="round"
                            filter="url(#ltrCableShadow)"
                          />
                          <path
                            d={dOut}
                            fill="none"
                            stroke="#d4af68"
                            strokeWidth="1.4"
                            strokeDasharray="3 3"
                            opacity="0.85"
                          />
                        </g>
                      );
                    })()}
                  </svg>

                  {/* PORTRAIT-PACKED CSS GRID WITH EDGE-ONLY DROP INDICATORS */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                      gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
                      gridAutoRows: '1fr',
                      columnGap: `${colGap}px`,
                      rowGap: `${rowGap}px`,
                      padding: `${padY}px ${padX}px`,
                    }}
                    className="relative z-10 w-full h-full overflow-hidden"
                  >
                    {slotRects.map(({ unit, chainIndex, row, col }) => {
                      const isCustom = unit.modelId.startsWith('custom:');
                      const customDef = isCustom
                        ? customPedalsById[unit.modelId.slice('custom:'.length)]
                        : undefined;
                      const cat = !isCustom ? CATALOG_BY_ID[unit.modelId] : undefined;
                      const isSelected =
                        selection.type === 'chain-unit' && selection.instanceId === unit.instanceId;

                      // Directional edge-only indicator (never full-perimeter)
                      const activeEdge: 'before' | 'after' | null =
                        dropTarget &&
                        dropTarget.kind === 'unit' &&
                        dropTarget.index === chainIndex &&
                        !isNoOpBoardDrop(chainIndex, dropTarget.side)
                          ? dropTarget.side
                          : null;

                      // Subtle gap/shift preview along row when hovering target insertion edge
                      let shiftPx = 0;
                      if (
                        dropTarget &&
                        dropTarget.kind === 'unit' &&
                        !isNoOpBoardDrop(dropTarget.index, dropTarget.side)
                      ) {
                        const targetRow = Math.floor(dropTarget.index / cols);
                        if (targetRow === row) {
                          if (dropTarget.index === chainIndex) {
                            shiftPx = dropTarget.side === 'before' ? 5 : -5;
                          } else if (
                            dropTarget.side === 'before' &&
                            chainIndex === dropTarget.index - 1
                          ) {
                            shiftPx = -4;
                          } else if (
                            dropTarget.side === 'after' &&
                            chainIndex === dropTarget.index + 1
                          ) {
                            shiftPx = 4;
                          }
                        }
                      }

                      const isBeingDragged = draggingUnitId === unit.instanceId;

                      return (
                        <div
                          key={unit.instanceId}
                          style={{
                            gridColumn: col + 1,
                            gridRow: row + 1,
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const relX = e.clientX - rect.left;
                            const side: 'before' | 'after' =
                              relX < rect.width * 0.5 ? 'before' : 'after';
                            setDropTarget((prev) =>
                              prev &&
                              prev.kind === 'unit' &&
                              prev.index === chainIndex &&
                              prev.side === side
                                ? prev
                                : { kind: 'unit', index: chainIndex, side },
                            );
                          }}
                          onDragLeave={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                              setDropTarget((prev) =>
                                prev && prev.kind === 'unit' && prev.index === chainIndex
                                  ? null
                                  : prev,
                              );
                            }
                          }}
                          onDrop={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            const side: 'before' | 'after' =
                              e.clientX - rect.left < rect.width * 0.5 ? 'before' : 'after';
                            handleDropOnUnitEdge(e, chainIndex, side);
                          }}
                          className="relative w-full h-full min-w-0 min-h-0 flex items-center justify-center"
                        >
                          <div
                            style={{
                              width: boxW,
                              height: boxH,
                              transform: shiftPx !== 0 ? `translateX(${shiftPx}px)` : undefined,
                            }}
                            draggable
                            onDragStart={(e) => {
                              setDraggingUnitId(unit.instanceId);
                              setDraggingFromIndex(chainIndex);
                              e.dataTransfer.setData(
                                'application/x-frankein-drag',
                                JSON.stringify({
                                  kind: 'board-unit',
                                  instanceId: unit.instanceId,
                                  fromIndex: chainIndex,
                                }),
                              );
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            onClick={() =>
                              onSelect({ type: 'chain-unit', instanceId: unit.instanceId })
                            }
                            className={`relative flex flex-col select-none cursor-grab active:cursor-grabbing transition-transform duration-150 ${
                              isBeingDragged ? 'opacity-55' : ''
                            }`}
                          >
                            {/* EDGE-ONLY INSERTION BAR (NEVER FULL-CARD GLOW) */}
                            {activeEdge && <EdgeInsertionBar side={activeEdge} />}

                            {/* VERTICAL PORTRAIT HARDWARE SILHOUETTE */}
                            <div className="flex-1 min-h-0 w-full flex items-stretch justify-stretch">
                              {isCustom && customDef ? (
                                <CustomBoardStompbox
                                  customDef={customDef}
                                  unit={unit}
                                  bypassed={unit.bypassed}
                                  selected={isSelected}
                                  metrics={metrics}
                                  onToggleBypass={() => onToggleUnitBypass(unit.instanceId)}
                                />
                              ) : cat?.archetype === 'pickup' ? (
                                <PickupSilhouette
                                  name={cat.shortName}
                                  accentColor={cat.accentColor}
                                  bypassed={unit.bypassed}
                                  selected={isSelected}
                                  metrics={metrics}
                                  isSingleCoil={
                                    cat.id.includes('strat') ||
                                    cat.id.includes('tele') ||
                                    cat.id.includes('jazz') ||
                                    cat.id.includes('lip')
                                  }
                                  isMic={cat.id.includes('vocal') || cat.id.includes('ribbon')}
                                />
                              ) : cat?.archetype === 'amp' ? (
                                <AmpHeadSilhouette
                                  name={cat.shortName}
                                  chassisColor={cat.chassisColor}
                                  accentColor={cat.accentColor}
                                  bypassed={unit.bypassed}
                                  selected={isSelected}
                                  params={unit.params}
                                  metrics={metrics}
                                />
                              ) : cat?.archetype === 'cabinet' ? (
                                <CabinetSilhouette
                                  modelId={cat.id}
                                  name={cat.shortName}
                                  chassisColor={cat.chassisColor}
                                  accentColor={cat.accentColor}
                                  bypassed={unit.bypassed}
                                  selected={isSelected}
                                  metrics={metrics}
                                />
                              ) : cat?.archetype === 'misc' || cat?.archetype === 'tube' ? (
                                <MiscHardwareSilhouette
                                  modelId={cat.id}
                                  name={cat.shortName}
                                  accentColor={cat.accentColor}
                                  bypassed={unit.bypassed}
                                  selected={isSelected}
                                  params={unit.params}
                                  metrics={metrics}
                                />
                              ) : (
                                <StockStompboxSilhouette
                                  name={cat?.shortName ?? 'CUSTOM FX'}
                                  category={cat?.category ?? 'drive'}
                                  chassisColor={cat?.chassisColor ?? '#34495e'}
                                  accentColor={cat?.accentColor ?? '#e2e8f0'}
                                  knobColor={cat?.knobColor ?? '#1a1f28'}
                                  bypassed={unit.bypassed}
                                  selected={isSelected}
                                  params={unit.params}
                                  metrics={metrics}
                                  onToggleBypass={() => onToggleUnitBypass(unit.instanceId)}
                                />
                              )}
                            </div>

                            {/* Compact Tactile Order + ON/BYPASS Footer Strip */}
                            <div
                              className={`${
                                metrics.ultraCompact ? 'mt-0.5' : 'mt-1'
                              } shrink-0 flex items-center justify-center`}
                            >
                              <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#10141c]/95 border border-[#342e27] shadow-[inset_0_1px_3px_rgba(0,0,0,0.85)]">
                                <span
                                  style={{
                                    fontSize: metrics.hero ? 9.5 : metrics.ultraCompact ? 6.5 : 7.5,
                                  }}
                                  className="font-mono font-bold text-[#cbb68e]/90 tabular-nums pr-1 border-r border-[#2c3442]"
                                >
                                  {String(chainIndex + 1).padStart(2, '0')}
                                </span>
                                <span
                                  style={{
                                    fontSize: metrics.hero ? 9.5 : metrics.ultraCompact ? 6.5 : 7.5,
                                  }}
                                  className={`font-mono font-bold tracking-wider ${
                                    !unit.bypassed ? 'text-[#f2d79c]' : 'text-slate-500'
                                  }`}
                                >
                                  ON
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleUnitBypass(unit.instanceId);
                                  }}
                                  aria-label={`Toggle ${cat?.name ?? customDef?.name ?? 'unit'} bypass`}
                                  className={`${
                                    metrics.hero
                                      ? 'w-9 h-4'
                                      : metrics.ultraCompact
                                        ? 'w-6 h-3'
                                        : 'w-7 h-3.5'
                                  } rounded-full bg-[#090c11] border border-[#434d5e] p-[2px] flex items-center cursor-pointer shadow-inner`}
                                >
                                  <span
                                    className={`${
                                      metrics.hero
                                        ? 'w-3.5 h-3'
                                        : metrics.ultraCompact
                                          ? 'w-2.5 h-2'
                                          : 'w-3 h-2.5'
                                    } rounded-full transition-transform duration-150 ${
                                      !unit.bypassed
                                        ? 'translate-x-0 bg-gradient-to-b from-[#fae2ac] to-[#c9963a] shadow-[0_0_7px_rgba(242,215,156,0.75)]'
                                        : metrics.hero
                                          ? 'translate-x-[16px] bg-gradient-to-b from-slate-400 to-slate-600'
                                          : metrics.ultraCompact
                                            ? 'translate-x-[9px] bg-gradient-to-b from-slate-400 to-slate-600'
                                            : 'translate-x-[11px] bg-gradient-to-b from-slate-400 to-slate-600'
                                    }`}
                                  />
                                </button>
                                <span
                                  style={{
                                    fontSize: metrics.hero ? 9.5 : metrics.ultraCompact ? 6.5 : 7.5,
                                  }}
                                  className={`font-mono font-bold tracking-wider ${
                                    unit.bypassed ? 'text-slate-300' : 'text-slate-600'
                                  }`}
                                >
                                  BYP
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {/* Subtle Recessed Portrait Trailing Open Bays with Edge-Only Insertion Bar */}
                    {openSlots.map(({ slotIndex, row, col }) => {
                      const isBayActive =
                        dropTarget?.kind === 'open-bay' && dropTarget.slotIndex === slotIndex;
                      return (
                        <div
                          key={`open_${slotIndex}`}
                          style={{
                            gridColumn: col + 1,
                            gridRow: row + 1,
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setDropTarget((prev) =>
                              prev && prev.kind === 'open-bay' && prev.slotIndex === slotIndex
                                ? prev
                                : { kind: 'open-bay', slotIndex },
                            );
                          }}
                          onDragLeave={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                              setDropTarget((prev) =>
                                prev && prev.kind === 'open-bay' && prev.slotIndex === slotIndex
                                  ? null
                                  : prev,
                              );
                            }
                          }}
                          onDrop={handleDropOnOpenBay}
                          className="relative w-full h-full min-w-0 min-h-0 flex items-center justify-center"
                        >
                          <div
                            style={{ width: boxW, height: boxH }}
                            className="relative rounded-[11px] border border-dashed border-[#2b3340]/55 bg-[#0c1017]/38 flex flex-col items-center justify-center gap-1 text-slate-600 transition-colors"
                          >
                            {isBayActive && <EdgeInsertionBar side="before" />}
                            <span className="font-mono text-[8.5px] font-bold tracking-[0.18em] uppercase">
                              SLOT {String(slotIndex + 1).padStart(2, '0')}
                            </span>
                            <span className="font-mono text-[7px] tracking-wider uppercase opacity-75">
                              {isBayActive ? 'APPEND HERE' : 'OPEN BAY'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {/* SLIM DOCKED RIGHT OUTPUT JACK COLLAR (52px <= 64px) */}
            <button
              type="button"
              onClick={() => onSelect({ type: 'io-output' })}
              title="Select OUTPUT stage in the right Inspector (Output Trim, Mono-Below Guard, Brickwall Limiter Ceiling & GR)"
              className={`group relative z-20 w-[52px] h-full border-l flex flex-col items-center justify-center gap-2 shrink-0 cursor-pointer transition-all ${
                outputSelected
                  ? 'border-[#f2d79c] bg-gradient-to-l from-[#3a2d1d] via-[#2b2923] to-[#1d222c] shadow-[inset_0_0_22px_rgba(242,215,156,0.22),-6px_0_22px_rgba(242,215,156,0.25)]'
                  : 'border-[#4f3d2d] bg-gradient-to-l from-[#28221d] via-[#1e242f] to-[#161b24] hover:from-[#362b21] hover:via-[#262e3c] shadow-[-6px_0_18px_rgba(0,0,0,0.7)]'
              }`}
            >
              <span className="absolute inset-y-0 right-0 w-[4px] walnut-cheek" />
              <div className="absolute left-[-9px] top-1/2 -translate-y-1/2 w-[10px] h-[6px] bg-gradient-to-b from-[#454f5e] via-[#1c222c] to-[#0c0f14] rounded-l border-y border-[#657285] z-10" />
              <span
                className={`text-[8.5px] font-display font-bold tracking-[0.16em] uppercase ${
                  outputSelected ? 'text-amber-200' : 'text-[#f2d79c] group-hover:text-amber-200'
                }`}
              >
                OUTPUT
              </span>
              <div
                className={`w-8 h-8 rounded-full bg-gradient-to-b from-[#e4eaf2] via-[#8893a4] to-[#39414f] border-2 shadow-[0_4px_8px_rgba(0,0,0,0.85)] flex items-center justify-center transition-colors ${
                  outputSelected
                    ? 'border-[#f2d79c] ring-2 ring-[#f2d79c]/45'
                    : 'border-[#11151d] group-hover:border-[#e6c47e]'
                }`}
              >
                <div className="w-3.5 h-3.5 rounded-full bg-[#090c10] border border-[#626e80] shadow-inner" />
              </div>
              <JewelLed
                active={limiterEnabled || outputSelected}
                color={limiterEnabled ? 'amber' : 'red'}
                size={8}
              />
              <span className="text-[6.5px] font-mono text-[#cbb68e] uppercase tracking-wider">
                {monoBelowHz > 0 ? `<${monoBelowHz}M` : 'OUT STAGE'}
              </span>
            </button>
          </div>

          {/* Bottom Deck Rail */}
          <div className="h-[16px] pedal-rail border-t border-[#52483c] flex items-center justify-between px-3 shrink-0 z-20">
            <div className="flex items-center gap-2">
              <RackScrew />
              <span className="text-[7px] font-mono text-slate-400 uppercase tracking-wider">
                CLICK INPUT / OUTPUT COLLARS TO EDIT • DRAG TO LEFT OR RIGHT EDGE OF ANY PEDAL TO INSERT
              </span>
            </div>
            <RackScrew />
          </div>
        </div>
      </div>
    </section>
  );
}

/* ================= 1. VERTICAL PORTRAIT DIE-CAST STOMPBOX SILHOUETTE ================= */

function StockStompboxSilhouette({
  name,
  category,
  chassisColor,
  accentColor,
  knobColor,
  bypassed,
  selected,
  params,
  metrics,
  onToggleBypass,
}: {
  name: string;
  category: string;
  chassisColor: string;
  accentColor: string;
  knobColor: string;
  bypassed: boolean;
  selected: boolean;
  params: ChainUnitInstance['params'];
  metrics: SlotMetrics;
  onToggleBypass: () => void;
}) {
  return (
    <div
      style={{ backgroundColor: chassisColor, padding: metrics.padPx }}
      className={`w-full h-full rounded-[12px] stomp-chassis micro-grain border-2 flex flex-col justify-between relative overflow-hidden transition-all ${
        selected
          ? 'border-[#f2d79c] shadow-[0_0_22px_rgba(242,215,156,0.44),0_14px_26px_rgba(0,0,0,0.85)]'
          : 'border-black/70'
      } ${bypassed ? 'opacity-65 saturate-75' : ''}`}
    >
      {/* 4 Recessed Corner Phillips Screws */}
      <CornerChassisScrews inset={metrics.screwInset} size={metrics.screwSize} />

      {/* Upper Control Zone: Knobs stacked in classic portrait triangle / top row */}
      <div className="pt-3 px-1.5 flex flex-col items-center gap-1.5 shrink-0">
        <div className="w-full flex items-center justify-around gap-1">
          <MiniFaceKnob
            value={params.primary}
            size={metrics.knobSize}
            fill={knobColor}
            label={metrics.hero ? 'DRIVE' : undefined}
          />
          <MiniFaceKnob
            value={params.level}
            size={metrics.knobSize}
            fill={knobColor}
            label={metrics.hero ? 'LEVEL' : undefined}
          />
        </div>
        <div className="flex items-center justify-center">
          <MiniFaceKnob
            value={params.tone}
            size={metrics.smallKnobSize}
            fill={knobColor}
            label={metrics.hero ? 'TONE' : undefined}
          />
        </div>
      </div>

      {/* Middle Silk-Screened Nameplate */}
      <div
        className={`mx-auto w-full max-w-[92%] rounded-[5px] bg-black/38 border border-white/15 text-center shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)] flex flex-col items-center justify-center ${
          metrics.ultraCompact ? 'px-1 py-1' : metrics.hero ? 'px-3.5 py-3' : 'px-2 py-1.5'
        }`}
      >
        <div
          style={{ color: accentColor, fontSize: metrics.titlePx }}
          className="font-display font-bold tracking-[0.09em] uppercase leading-tight truncate w-full"
        >
          {name}
        </div>
        {!metrics.ultraCompact && (
          <div
            style={{ fontSize: metrics.subPx }}
            className="font-mono text-white/65 uppercase tracking-[0.16em] mt-0.5 truncate w-full"
          >
            {category}
          </div>
        )}
      </div>

      {/* Lower Zone: Jewel LED stacked directly above Chrome Footswitch */}
      <div className="pb-2 flex flex-col items-center justify-end gap-2 shrink-0">
        <JewelLed
          active={!bypassed}
          color={category === 'vocal' ? 'emerald' : 'red'}
          size={metrics.ledSize}
        />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleBypass();
          }}
          aria-label={`Stomp ${name}`}
          className="cursor-pointer rounded-full"
        >
          <ChromeFootswitch size={metrics.footSize} />
        </button>
      </div>
    </div>
  );
}

/* ================= 2. VERTICAL PORTRAIT CUSTOM ENCLOSURE STOMPBOX ================= */

function CustomBoardStompbox({
  customDef,
  unit,
  bypassed,
  selected,
  metrics,
  onToggleBypass,
}: {
  customDef: CustomPedalDefinition;
  unit: ChainUnitInstance;
  bypassed: boolean;
  selected: boolean;
  metrics: SlotMetrics;
  onToggleBypass: () => void;
}) {
  const finishMeta = CHASSIS_FINISHES.find((f) => f.id === customDef.chassisFinish);
  const lightSurface = finishMeta?.isLightSurface ?? true;
  const finishCls = FINISH_CLASS[customDef.chassisFinish] ?? 'finish-raw-aluminum';
  const knobs = customDef.assignedKnobs.filter((k): k is NonNullable<typeof k> => Boolean(k));
  const switches = customDef.assignedSwitches.filter(
    (s): s is NonNullable<typeof s> => Boolean(s),
  );

  return (
    <div
      style={{ padding: metrics.padPx }}
      className={`w-full h-full rounded-[12px] ${finishCls} aluminum-enclosure micro-grain border-2 flex flex-col justify-between relative overflow-hidden transition-all ${
        selected
          ? 'border-[#f2d79c] shadow-[0_0_22px_rgba(242,215,156,0.48),0_14px_26px_rgba(0,0,0,0.85)]'
          : 'border-black/65'
      } ${bypassed ? 'opacity-65 saturate-75' : ''}`}
    >
      {/* 4 Recessed Corner Phillips Screws */}
      <CornerChassisScrews
        inset={metrics.screwInset}
        size={metrics.screwSize}
        lightSurface={lightSurface}
      />

      {/* Upper Control Zone: Assigned Knobs + Mini Switches */}
      <div className="pt-3 px-1.5 flex flex-col items-center gap-1.5 shrink-0">
        {knobs.length > 0 ? (
          <div className="w-full grid grid-cols-2 gap-x-1 gap-y-1.5 place-items-center">
            {knobs.slice(0, metrics.ultraCompact ? 4 : 6).map((k) => {
              const liveVal =
                unit.customParamValues && typeof unit.customParamValues[k.id] === 'number'
                  ? unit.customParamValues[k.id]
                  : k.value;
              return (
                <MiniFaceKnob
                  key={k.id}
                  value={liveVal}
                  size={Math.round(metrics.knobSize * (knobs.length > 4 ? 0.72 : 0.88))}
                  fill={CAP_HEX[k.capColor] ?? '#292f38'}
                  lightCap={k.capColor === 'cream' || k.capColor === 'gold'}
                  label={metrics.hero ? k.label.slice(0, 7) : undefined}
                />
              );
            })}
          </div>
        ) : (
          <span
            className={`text-[8.5px] font-mono uppercase tracking-widest py-2 ${
              lightSurface ? 'text-slate-700' : 'text-slate-400'
            }`}
          >
            CUSTOM SHELL
          </span>
        )}

        {switches.length > 0 && !metrics.ultraCompact && (
          <div className="flex items-center justify-center gap-2.5 pt-0.5">
            {switches.slice(0, 3).map((sw) => (
              <span
                key={sw.id}
                className="w-2.5 h-2.5 rounded-full bg-gradient-to-b from-slate-100 via-slate-400 to-slate-700 border border-black/80 shadow-sm flex items-center justify-center"
              >
                <span className="w-1 h-2 rounded-full bg-slate-200 -mt-1 border border-black/40" />
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Middle Nameplate */}
      <div
        className={`mx-auto w-full max-w-[92%] rounded-[5px] border text-center ${
          metrics.ultraCompact ? 'px-1 py-1' : metrics.hero ? 'px-3 py-2.5' : 'px-2 py-1.5'
        } ${
          lightSurface
            ? 'bg-black/10 border-black/22 text-[#181d25]'
            : 'bg-black/38 border-white/15 text-amber-100'
        }`}
      >
        <div
          style={{ fontSize: metrics.titlePx }}
          className="font-display font-bold tracking-[0.08em] uppercase leading-tight truncate"
        >
          {customDef.name || 'CUSTOM PEDAL'}
        </div>
        {!metrics.ultraCompact && (
          <div
            style={{ fontSize: metrics.subPx }}
            className={`font-mono uppercase tracking-[0.14em] mt-0.5 truncate ${
              lightSurface ? 'text-[#39424f]' : 'text-slate-300'
            }`}
          >
            {customDef.boxStyle} • {knobs.length}K/{switches.length}SW
          </div>
        )}
      </div>

      {/* Lower Zone: Jewel LED above Chrome Footswitch */}
      <div className="pb-2 flex flex-col items-center justify-end gap-2 shrink-0">
        <JewelLed active={!bypassed && customDef.engaged} color="amber" size={metrics.ledSize} />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleBypass();
          }}
          aria-label={`Stomp ${customDef.name}`}
          className="cursor-pointer rounded-full"
        >
          <ChromeFootswitch size={metrics.footSize} />
        </button>
      </div>
    </div>
  );
}

/* ================= 3. PORTRAIT PICKUP / MIC SILHOUETTE ================= */

function PickupSilhouette({
  name,
  accentColor,
  bypassed,
  selected,
  metrics,
  isSingleCoil,
  isMic,
}: {
  name: string;
  accentColor: string;
  bypassed: boolean;
  selected: boolean;
  metrics: SlotMetrics;
  isSingleCoil: boolean;
  isMic: boolean;
}) {
  const polePx = Math.round(clamp(metrics.boxW * 0.085, 6, 18));
  return (
    <div
      style={{ padding: metrics.padPx }}
      className={`w-full h-full rounded-[12px] bg-gradient-to-b from-[#232833] via-[#171b23] to-[#0f1319] stomp-chassis micro-grain border-2 flex flex-col justify-between items-center relative overflow-hidden transition-all ${
        selected
          ? 'border-[#f2d79c] shadow-[0_0_22px_rgba(242,215,156,0.45),0_14px_26px_rgba(0,0,0,0.85)]'
          : 'border-[#4b5464]'
      } ${bypassed ? 'opacity-60 saturate-50' : ''}`}
    >
      <CornerChassisScrews inset={metrics.screwInset} size={metrics.screwSize} />

      <div className="flex-1 w-full min-h-0 flex items-center justify-center pt-3 pb-1">
        {isMic ? (
          <div className="flex flex-col items-center justify-center h-[88%] aspect-[0.58]">
            <div className="w-full flex-1 rounded-t-[44px] rounded-b-[16px] bg-gradient-to-b from-[#6a7382] via-[#3d4450] to-[#1e232c] border-2 border-black/75 shadow-[0_12px_22px_rgba(0,0,0,0.8)] flex flex-col items-center overflow-hidden">
              <div className="w-full h-[54%] cab-grille bg-[#2c333f] border-b-2 border-[#a5b0c0]/50 flex items-center justify-center">
                <div className="w-[44%] aspect-square rounded-full bg-amber-300/20 border border-amber-300/40" />
              </div>
              <div className="flex-1 w-full flex flex-col items-center justify-center gap-1 bg-gradient-to-r from-[#212731] via-[#343d4c] to-[#191e26]">
                <JewelLed active={!bypassed} color="emerald" size={metrics.ledSize} />
                {!metrics.ultraCompact && (
                  <span className="text-[7px] font-mono text-[#e6c47e] uppercase tracking-widest">
                    48V XLR
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="h-[88%] flex flex-col items-center justify-center">
            <div className="w-7 h-3 rounded-t-full bg-gradient-to-r from-[#c7ccd4] via-[#868f9e] to-[#464e5c] border border-black/80 flex items-center justify-center -mb-1 shadow-md shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-[#e6c47e] border border-black/70" />
            </div>

            <div
              className={`relative z-10 flex-1 ${
                isSingleCoil ? 'rounded-full px-2 py-2.5' : 'rounded-[18px] p-2'
              } bg-gradient-to-b from-[#252a33] via-[#171b22] to-[#0f1318] border-2 border-[#5a6373] shadow-[0_14px_24px_rgba(0,0,0,0.82),inset_0_1px_1px_rgba(255,255,255,0.22)] flex flex-row justify-center gap-1.5`}
            >
              {(isSingleCoil ? [0] : [0, 1]).map((coil) => (
                <div
                  key={coil}
                  style={{
                    backgroundColor: coil === 0 ? '#1b2028' : '#2c2924',
                    paddingLeft: Math.max(4, Math.round(polePx * 0.42)),
                    paddingRight: Math.max(4, Math.round(polePx * 0.42)),
                  }}
                  className="rounded-full border border-white/15 py-2 flex flex-col items-center justify-between shadow-inner"
                >
                  {Array.from({ length: 6 }, (_, i) => (
                    <span
                      key={i}
                      style={{ width: polePx, height: polePx }}
                      className="rounded-full bg-[radial-gradient(circle_at_35%_30%,#ffffff_0%,#b8c2d0_45%,#4b5362_100%)] border border-black/85 shadow-sm"
                    />
                  ))}
                </div>
              ))}
            </div>

            <div className="w-7 h-3 rounded-b-full bg-gradient-to-r from-[#c7ccd4] via-[#868f9e] to-[#464e5c] border border-black/80 flex items-center justify-center -mt-1 shadow-md shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-[#e6c47e] border border-black/70" />
            </div>
          </div>
        )}
      </div>

      <div className="w-full max-w-[92%] mb-1 px-1.5 py-1 rounded bg-[#141820]/95 border border-[#524636] shadow-md text-center shrink-0">
        <div
          style={{ color: accentColor, fontSize: metrics.titlePx }}
          className="font-display font-bold tracking-[0.08em] uppercase truncate leading-tight"
        >
          {name}
        </div>
        {!metrics.ultraCompact && (
          <div
            style={{ fontSize: metrics.subPx }}
            className="font-mono text-slate-400 uppercase tracking-widest"
          >
            {isMic ? 'MIC INPUT' : isSingleCoil ? 'SINGLE-COIL' : 'HUMBUCKER'}
          </div>
        )}
      </div>
    </div>
  );
}

/* ================= 4. PORTRAIT AMP HEAD / COMBO SILHOUETTE ================= */

function AmpHeadSilhouette({
  name,
  chassisColor,
  accentColor,
  bypassed,
  selected,
  params,
  metrics,
}: {
  name: string;
  chassisColor: string;
  accentColor: string;
  bypassed: boolean;
  selected: boolean;
  params: ChainUnitInstance['params'];
  metrics: SlotMetrics;
}) {
  return (
    <div
      className={`w-full h-full flex flex-col items-center transition-all ${
        bypassed ? 'opacity-65 saturate-75' : ''
      }`}
    >
      {!metrics.ultraCompact && (
        <div className="flex items-end mb-[-2px] z-10 shrink-0">
          <span className="w-2.5 h-1.5 rounded-t bg-gradient-to-b from-slate-200 to-slate-500 border border-black/70" />
          <span className="w-12 h-1.5 rounded-t-md bg-gradient-to-b from-[#3d291a] to-[#1e130b] border-x border-t border-[#6e4c32]" />
          <span className="w-2.5 h-1.5 rounded-t bg-gradient-to-b from-slate-200 to-slate-500 border border-black/70" />
        </div>
      )}

      <div
        style={{ backgroundColor: chassisColor, padding: metrics.padPx }}
        className={`flex-1 min-h-0 w-full rounded-[11px] amp-tolex stomp-chassis border-2 flex flex-col justify-between gap-1.5 relative overflow-hidden ${
          selected
            ? 'border-[#f2d79c] shadow-[0_0_22px_rgba(242,215,156,0.48),0_14px_26px_rgba(0,0,0,0.88)]'
            : 'border-[#544c42]'
        }`}
      >
        <CornerChassisScrews inset={metrics.screwInset} size={metrics.screwSize} />

        {/* Brass/Gold Top Control Panel */}
        <div
          style={{
            background: 'linear-gradient(180deg, #e5cb8d 0%, #bd9a52 55%, #8f6f31 100%)',
          }}
          className="mt-2 rounded-[4px] border border-black/80 px-1.5 py-1.5 flex flex-col items-center gap-1 shadow-[inset_0_1px_1px_rgba(255,255,255,0.6)] shrink-0"
        >
          <div className="w-full flex items-center justify-around gap-0.5">
            <MiniFaceKnob value={params.primary} size={metrics.smallKnobSize} fill="#181b21" />
            <MiniFaceKnob value={params.tone} size={metrics.smallKnobSize} fill="#181b21" />
            <MiniFaceKnob value={params.level} size={metrics.smallKnobSize} fill="#181b21" />
          </div>
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-3 rounded-full bg-gradient-to-b from-white to-slate-500 border border-black/75" />
            <JewelLed active={!bypassed} color="red" size={metrics.ledSize} />
          </div>
        </div>

        {/* Lower Woven Grille + Amp Badge */}
        <div className="flex-1 min-h-0 mb-1.5 rounded-[4px] bg-[#0b0e13] cab-grille border border-[#e6c47e]/35 flex flex-col items-center justify-center p-1.5">
          <span
            style={{ color: accentColor, fontSize: metrics.titlePx }}
            className="px-2 py-0.5 rounded bg-black/82 border border-[#e6c47e]/45 font-display font-bold tracking-[0.12em] uppercase truncate max-w-[94%]"
          >
            {name}
          </span>
          {!metrics.ultraCompact && (
            <span
              style={{ fontSize: metrics.subPx }}
              className="mt-1 font-mono text-[#cbb68e]/80 uppercase tracking-[0.18em]"
            >
              VALVE AMP
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/* ================= 5. PORTRAIT SPEAKER CABINET SILHOUETTE ================= */

function CabinetSilhouette({
  modelId,
  name,
  chassisColor,
  accentColor,
  bypassed,
  selected,
  metrics,
}: {
  modelId: string;
  name: string;
  chassisColor: string;
  accentColor: string;
  bypassed: boolean;
  selected: boolean;
  metrics: SlotMetrics;
}) {
  const is1x12 = modelId.includes('1x12');
  const is2x12 = modelId.includes('2x12');
  const is8x10 = modelId.includes('8x10');
  const cones = is1x12 ? 1 : is2x12 ? 2 : is8x10 ? 8 : 4;

  // Vertical-friendly speaker stack layouts (1x1, 1x2 vertical, 2x2, 2x4 Ampeg 8x10 fridge!)
  const gridCols = is1x12 || is2x12 ? 1 : 2;
  const gridRows = is1x12 ? 1 : is2x12 ? 2 : is8x10 ? 4 : 2;
  const coneDiameter = Math.round(
    clamp(
      Math.min(
        (metrics.boxW - metrics.padPx * 3.5) / gridCols - 6,
        (metrics.boxH - metrics.padPx * 4 - 28) / gridRows - 6,
      ),
      18,
      is1x12 ? 190 : is8x10 ? 78 : 122,
    ),
  );

  return (
    <div
      className={`w-full h-full flex flex-col items-center transition-all ${
        bypassed ? 'opacity-65 saturate-75' : ''
      }`}
    >
      <div
        style={{ backgroundColor: chassisColor, padding: metrics.padPx }}
        className={`flex-1 min-h-0 w-full rounded-[11px] amp-tolex stomp-chassis border-2 flex flex-col justify-between relative overflow-hidden ${
          selected
            ? 'border-[#f2d79c] shadow-[0_0_22px_rgba(242,215,156,0.48),0_14px_26px_rgba(0,0,0,0.88)]'
            : 'border-[#544c42]'
        }`}
      >
        <CornerChassisScrews inset={metrics.screwInset} size={metrics.screwSize} />

        <div className="flex-1 min-h-0 my-1.5 rounded-[4px] bg-[#15120f] cab-grille border-2 border-[#e5d8be]/55 p-1.5 flex items-center justify-center relative overflow-hidden shadow-[inset_0_6px_14px_rgba(0,0,0,0.88)]">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${gridCols}, auto)`,
              gap: Math.max(4, Math.round(coneDiameter * 0.1)),
            }}
            className="opacity-60 place-items-center"
          >
            {Array.from({ length: cones }, (_, i) => (
              <div
                key={i}
                style={{ width: coneDiameter, height: coneDiameter }}
                className="rounded-full bg-[radial-gradient(circle,#29303c_22%,#090b0f_58%,transparent_72%)] border border-white/15 flex items-center justify-center"
              >
                <span
                  style={{
                    width: Math.round(coneDiameter * 0.32),
                    height: Math.round(coneDiameter * 0.32),
                  }}
                  className="rounded-full bg-black/75 border border-white/15"
                />
              </div>
            ))}
          </div>

          <div className="absolute z-10 flex flex-col items-center gap-0.5 max-w-[92%]">
            <span
              style={{ color: accentColor, fontSize: metrics.titlePx }}
              className="px-2 py-0.5 rounded bg-black/84 border border-[#e6c47e]/50 font-display font-bold tracking-[0.1em] uppercase truncate max-w-full shadow-md"
            >
              {name}
            </span>
            {!metrics.ultraCompact && (
              <span
                style={{ fontSize: metrics.subPx }}
                className="px-1.5 rounded bg-black/70 font-mono text-[#cbb68e] uppercase tracking-[0.16em]"
              >
                CABINET IR
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ================= 6. PORTRAIT MISC / EXTERNAL-CHARACTER HARDWARE ================= */

function MiscHardwareSilhouette({
  modelId,
  name,
  accentColor,
  bypassed,
  selected,
  params,
  metrics,
}: {
  modelId: string;
  name: string;
  accentColor: string;
  bypassed: boolean;
  selected: boolean;
  params: ChainUnitInstance['params'];
  metrics: SlotMetrics;
}) {
  const glowAlpha = bypassed ? 0.1 : 0.45 + params.primary * 0.52;
  const ringCls = selected
    ? 'border-[#f2d79c] shadow-[0_0_22px_rgba(242,215,156,0.45),0_14px_26px_rgba(0,0,0,0.85)]'
    : 'border-[#545f70]';

  if (modelId === 'misc_vacuum_tube_stage' || modelId.includes('tube')) {
    return (
      <div
        style={{ padding: metrics.padPx }}
        className={`w-full h-full rounded-[12px] bg-gradient-to-b from-[#343c4a] via-[#212732] to-[#13171f] stomp-chassis micro-grain border-2 flex flex-col justify-between gap-1.5 relative overflow-hidden transition-all ${ringCls} ${
          bypassed ? 'opacity-65' : ''
        }`}
      >
        <CornerChassisScrews inset={metrics.screwInset} size={metrics.screwSize} />

        <div className="mt-2.5 flex-1 min-h-0 rounded-md bg-[#0b0e14] border border-slate-600/40 flex items-end justify-center pt-2 overflow-hidden relative shadow-inner">
          <div className="relative h-[88%] aspect-[0.62] rounded-t-full border-2 border-slate-300/40 bg-gradient-to-r from-white/15 via-slate-900/55 to-black/55 overflow-hidden shadow-[inset_0_4px_12px_rgba(255,255,255,0.2),0_0_20px_rgba(245,158,11,0.25)] flex items-end justify-center pb-2">
            <div
              style={{ opacity: glowAlpha }}
              className="absolute inset-x-1 bottom-1 h-[74%] rounded-t-full bg-[radial-gradient(ellipse_at_50%_62%,#fff8d6_0%,#f59e0b_38%,#b45309_72%,transparent_100%)] blur-[2px]"
            />
            <div className="relative z-10 w-[44%] h-[58%] rounded-t border border-slate-400/55 bg-slate-800/75 flex items-center justify-center">
              <span
                style={{ opacity: bypassed ? 0.2 : 0.98 }}
                className="w-[42%] h-[68%] rounded-sm bg-gradient-to-t from-orange-500 via-amber-300 to-yellow-100 shadow-[0_0_12px_#fbbf24]"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-around px-1 shrink-0">
          <MiniFaceKnob value={params.primary} size={metrics.smallKnobSize} fill="#181b21" />
          <JewelLed active={!bypassed} color="amber" size={metrics.ledSize} />
          <MiniFaceKnob value={params.tone} size={metrics.smallKnobSize} fill="#181b21" />
        </div>

        <div className="mb-1.5 px-1.5 py-1 rounded bg-black/45 border border-amber-400/30 text-center shrink-0">
          <div
            style={{ color: accentColor, fontSize: metrics.titlePx }}
            className="font-display font-bold tracking-[0.08em] uppercase truncate leading-tight"
          >
            {name}
          </div>
          {!metrics.ultraCompact && (
            <div
              style={{ fontSize: metrics.subPx }}
              className="font-mono text-slate-400 uppercase tracking-widest"
            >
              GLASS TRIODE
            </div>
          )}
        </div>
      </div>
    );
  }

  if (modelId === 'misc_input_transformer') {
    return (
      <div
        style={{ padding: metrics.padPx }}
        className={`w-full h-full rounded-[12px] bg-gradient-to-b from-[#3a3f4a] via-[#262b34] to-[#161a21] stomp-chassis micro-grain border-2 flex flex-col justify-between gap-1.5 relative overflow-hidden transition-all ${ringCls} ${
          bypassed ? 'opacity-65' : ''
        }`}
      >
        <CornerChassisScrews inset={metrics.screwInset} size={metrics.screwSize} />

        <div className="mt-2.5 flex-1 min-h-0 flex items-center justify-center">
          <div className="w-[82%] h-[86%] rounded-[14px] bg-gradient-to-r from-[#232730] via-[#5c6575] to-[#1a1e26] border-2 border-slate-500/60 flex flex-col items-center justify-center gap-2 shadow-[0_8px_18px_rgba(0,0,0,0.7)] px-2">
            <span className="w-full h-[2px] bg-[#d7b16a]/65" />
            <span
              style={{ fontSize: Math.max(7.5, Math.round(metrics.subPx * 1.1)) }}
              className="px-2 py-0.5 rounded bg-[#14171d] border border-[#d7b16a]/55 font-mono font-bold text-[#f2d79c] tracking-widest"
            >
              MU-IRON
            </span>
            <span className="w-full h-[2px] bg-[#d7b16a]/65" />
          </div>
        </div>

        <div className="flex items-center justify-around px-1 shrink-0">
          <MiniFaceKnob value={params.primary} size={metrics.smallKnobSize} fill="#181b21" />
          <JewelLed active={!bypassed} color="amber" size={metrics.ledSize} />
          <MiniFaceKnob value={params.tone} size={metrics.smallKnobSize} fill="#181b21" />
        </div>

        <div className="mb-1.5 px-1.5 py-1 rounded bg-black/45 border border-[#d7b16a]/30 text-center shrink-0">
          <div
            style={{ color: accentColor, fontSize: metrics.titlePx }}
            className="font-display font-bold tracking-[0.08em] uppercase truncate leading-tight"
          >
            {name}
          </div>
          {!metrics.ultraCompact && (
            <div
              style={{ fontSize: metrics.subPx }}
              className="font-mono text-slate-400 uppercase tracking-widest"
            >
              CORE XFORMER
            </div>
          )}
        </div>
      </div>
    );
  }

  if (modelId === 'misc_power_sag') {
    const volts = (5 + params.primary * 13).toFixed(1);
    const needleDeg = -42 + params.primary * 84;
    return (
      <div
        style={{ padding: metrics.padPx }}
        className={`w-full h-full rounded-[12px] bg-gradient-to-b from-[#4a392b] via-[#31251c] to-[#1c1510] stomp-chassis micro-grain border-2 flex flex-col justify-between gap-1.5 relative overflow-hidden ${ringCls} ${
          bypassed ? 'opacity-65' : ''
        }`}
      >
        <CornerChassisScrews inset={metrics.screwInset} size={metrics.screwSize} />

        <div
          className="mt-2.5 h-[36%] min-h-[46px] rounded-[5px] border-2 border-[#16120e] overflow-hidden relative shadow-[inset_0_2px_7px_rgba(88,52,10,0.65)] shrink-0"
          style={{
            background:
              'radial-gradient(ellipse 90% 95% at 50% 100%, #ffebb3 0%, #eab758 60%, #a26d24 100%)',
          }}
        >
          <svg viewBox="0 0 100 54" preserveAspectRatio="xMidYMid meet" className="w-full h-full">
            <path d="M 12 40 A 44 44 0 0 1 88 40" fill="none" stroke="#2c2114" strokeWidth="1.6" />
            <text x="12" y="24" fontSize="7" fill="#991b1b" fontWeight="700" fontFamily="monospace">5V</text>
            <text x="44" y="16" fontSize="7" fill="#2c2114" fontWeight="700" fontFamily="monospace">9V</text>
            <text x="74" y="24" fontSize="7" fill="#2c2114" fontWeight="700" fontFamily="monospace">18V</text>
            <g transform={`rotate(${needleDeg} 50 54)`}>
              <line x1="50" y1="54" x2="50" y2="11" stroke="#1b140d" strokeWidth="1.8" strokeLinecap="round" />
            </g>
            <circle cx="50" cy="52" r="5" fill="#1d1814" />
          </svg>
        </div>

        <div className="flex flex-col items-center justify-center gap-1.5 flex-1">
          <span
            style={{ fontSize: Math.max(9.5, Math.round(metrics.titlePx * 0.78)) }}
            className="font-mono font-bold text-amber-300 tabular-nums"
          >
            {volts}V RAIL
          </span>
          <div className="flex items-center gap-2.5">
            <MiniFaceKnob value={params.primary} size={metrics.knobSize} fill="#181512" />
            <JewelLed active={!bypassed} color="amber" size={metrics.ledSize} />
          </div>
        </div>

        <div className="mb-1.5 px-1.5 py-1 rounded bg-black/45 border border-amber-500/30 text-center shrink-0">
          <div
            style={{ color: accentColor, fontSize: metrics.titlePx }}
            className="font-display font-bold tracking-[0.08em] uppercase truncate leading-tight"
          >
            {name}
          </div>
          {!metrics.ultraCompact && (
            <div
              style={{ fontSize: metrics.subPx }}
              className="font-mono text-slate-400 uppercase tracking-widest"
            >
              VARIAC SAG
            </div>
          )}
        </div>
      </div>
    );
  }

  if (modelId === 'misc_capacitor_mod') {
    return (
      <div
        style={{ padding: metrics.padPx }}
        className={`w-full h-full rounded-[12px] bg-gradient-to-b from-[#493b2a] via-[#33281c] to-[#1e1710] stomp-chassis micro-grain border-2 flex flex-col justify-between gap-1.5 relative overflow-hidden ${ringCls} ${
          bypassed ? 'opacity-65' : ''
        }`}
      >
        <CornerChassisScrews inset={metrics.screwInset} size={metrics.screwSize} />

        <div className="mt-2.5 flex items-center justify-center gap-1.5 shrink-0">
          <JewelLed active={!bypassed} color="amber" size={metrics.ledSize} />
          <span
            style={{ fontSize: metrics.subPx }}
            className="font-mono text-amber-200/80 uppercase tracking-widest"
          >
            TURRET MOD
          </span>
        </div>

        <div className="flex-1 min-h-0 rounded bg-[#14110e] border border-[#5e4d3a] py-2.5 flex flex-col items-center justify-between shadow-inner">
          <span className="w-3 h-3 rounded-full bg-gradient-to-b from-slate-100 to-slate-500 border border-black shrink-0" />
          <span className="w-[2px] flex-1 bg-slate-300" />
          <div className="w-[74%] h-[42%] min-h-[26px] rounded-full bg-gradient-to-r from-[#7c590c] via-[#f3cf55] to-[#8a6510] border border-black/70 shadow-md flex items-center justify-center px-1.5">
            <span
              style={{ fontSize: Math.max(7, Math.round(metrics.subPx * 1.05)) }}
              className="font-mono font-bold text-[#241904]"
            >
              0.022µF
            </span>
          </div>
          <span className="w-[2px] flex-1 bg-slate-300" />
          <span className="w-3 h-3 rounded-full bg-gradient-to-b from-slate-100 to-slate-500 border border-black shrink-0" />
        </div>

        <div className="mb-1.5 px-1.5 py-1 rounded bg-black/45 border border-amber-400/25 text-center shrink-0">
          <div
            style={{ color: accentColor, fontSize: metrics.titlePx }}
            className="font-display font-bold tracking-[0.08em] uppercase truncate leading-tight"
          >
            {name}
          </div>
          {!metrics.ultraCompact && (
            <div
              style={{ fontSize: metrics.subPx }}
              className="font-mono text-slate-400 uppercase tracking-widest"
            >
              COUPLING CAP
            </div>
          )}
        </div>
      </div>
    );
  }

  const isStereo = modelId === 'misc_stereo_matrix';
  const scopeSize = Math.round(clamp(metrics.boxW * 0.64, 48, 168));
  return (
    <div
      style={{ padding: metrics.padPx }}
      className={`w-full h-full rounded-[12px] bg-gradient-to-b from-[#2f3a48] via-[#1f2732] to-[#131820] stomp-chassis micro-grain border-2 flex flex-col justify-between gap-1.5 relative overflow-hidden ${ringCls} ${
        bypassed ? 'opacity-65' : ''
      }`}
    >
      <CornerChassisScrews inset={metrics.screwInset} size={metrics.screwSize} />

      <div className="mt-2.5 flex items-center justify-center gap-1.5 shrink-0">
        <JewelLed active={!bypassed} color="emerald" size={metrics.ledSize} />
        <span
          style={{ fontSize: metrics.subPx }}
          className="font-mono text-sky-300/85 uppercase tracking-widest"
        >
          {isStereo ? 'M/S MATRIX' : 'ISO GROUND'}
        </span>
      </div>

      <div className="flex-1 min-h-0 flex items-center justify-center">
        {isStereo ? (
          <div
            style={{ width: scopeSize, height: scopeSize }}
            className="rounded-full bg-[#090e14] border-2 border-[#4f5d70] shadow-inner flex items-center justify-center relative overflow-hidden"
          >
            <span className="absolute inset-x-0 top-1/2 h-[1px] bg-sky-400/20" />
            <span className="absolute inset-y-0 left-1/2 w-[1px] bg-sky-400/20" />
            <div
              style={{
                width: `${28 + params.primary * 52}%`,
                height: `${62 - params.primary * 16}%`,
                transform: params.mode === 1 ? 'rotate(-38deg)' : 'rotate(38deg)',
              }}
              className="rounded-full border-2 border-sky-400/85 shadow-[0_0_10px_rgba(56,189,248,0.6)] transition-all"
            />
          </div>
        ) : (
          <div className="w-[82%] h-[76%] rounded bg-[#10161d] border border-[#3e4c5c] flex flex-col items-center justify-center gap-2 shadow-inner p-2">
            <div
              style={{
                width: Math.round(scopeSize * 0.54),
                height: Math.round(scopeSize * 0.54),
              }}
              className="rounded-full bg-gradient-to-b from-[#f0cf82] via-[#b88b35] to-[#684a14] border-2 border-black/80 flex items-center justify-center shadow-md"
            >
              <span className="w-[40%] h-[40%] rounded-full bg-[#1a150e] border border-amber-200/50" />
            </div>
            <span
              style={{ fontSize: metrics.subPx }}
              className="font-mono text-sky-300 uppercase"
            >
              {params.mode === 1 ? '50HZ LIFT' : '60HZ LIFT'}
            </span>
          </div>
        )}
      </div>

      <div className="mb-1.5 px-1.5 py-1 rounded bg-black/45 border border-sky-400/25 text-center shrink-0">
        <div
          style={{ color: accentColor, fontSize: metrics.titlePx }}
          className="font-display font-bold tracking-[0.08em] uppercase truncate leading-tight"
        >
          {name}
        </div>
        {!metrics.ultraCompact && (
          <div
            style={{ fontSize: metrics.subPx }}
            className="font-mono text-slate-400 uppercase tracking-widest"
          >
            {isStereo ? 'PHASE / WIDTH' : 'HUM GUARD'}
          </div>
        )}
      </div>
    </div>
  );
}
