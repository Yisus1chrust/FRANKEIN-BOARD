import React, { useMemo, useState } from 'react';
import {
  CATALOG_CATEGORIES,
  CATALOG_MODELS,
  CatalogModel,
  EffectCategoryId,
  ExpandableControlSpec,
  getExpandableControlsForModel,
} from '../dsp/catalog';
import { CustomPedalDefinition, WorkspaceView } from '../state/presetSchema';
import { RackScrew } from './HardwareControls';

interface ComponentPickerProps {
  view: WorkspaceView;
  customPedals: CustomPedalDefinition[];
  activeWorkbenchId: string;
  onInsertModel: (modelId: string) => void;
  onAssignBuilderPart: (model: CatalogModel, part: ExpandableControlSpec) => void;
  onLoadCustomPedalInBuilder: (pedal: CustomPedalDefinition) => void;
  onNewEmptyCustomPedal: () => void;
  onEraseCustomPedal: (pedalId: string) => void;
}

function CatalogMiniatureIcon({ model }: { model: CatalogModel }) {
  if (model.archetype === 'pickup') {
    return (
      <div className="w-12 h-11 flex items-center justify-center">
        <div className="flex items-center">
          <span className="w-1.5 h-3 rounded-l-full bg-slate-400 border border-black/70" />
          <div className="w-9 h-7 rounded-[7px] bg-[#1a1f27] border border-slate-500 p-1 flex flex-col justify-between shadow-md">
            {[0, 1].map((r) => (
              <div key={r} className="flex items-center justify-between px-0.5">
                {[0, 1, 2, 3].map((p) => (
                  <span key={p} className="w-1.5 h-1.5 rounded-full bg-slate-200 border border-black" />
                ))}
              </div>
            ))}
          </div>
          <span className="w-1.5 h-3 rounded-r-full bg-slate-400 border border-black/70" />
        </div>
      </div>
    );
  }

  if (model.archetype === 'cabinet') {
    return (
      <div className="w-12 h-11 flex flex-col items-center justify-center">
        <span className="w-5 h-1 rounded-t bg-[#5c4838]" />
        <div
          style={{ backgroundColor: model.chassisColor }}
          className="w-11 h-9 rounded-[4px] border border-black/80 p-1 shadow-md flex items-center justify-center"
        >
          <div className="w-full h-full rounded-[2px] bg-[#15120f] cab-grille border border-[#e5d8be]/50 grid grid-cols-2 gap-0.5 p-0.5">
            {[0, 1, 2, 3].map((c) => (
              <span key={c} className="rounded-full bg-black/70 border border-white/10" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (model.archetype === 'amp') {
    return (
      <div className="w-12 h-11 flex flex-col items-center justify-center">
        <span className="w-6 h-1 rounded-t bg-[#4e3522]" />
        <div
          style={{ backgroundColor: model.chassisColor }}
          className="w-12 h-8 rounded-[4px] border border-black/80 p-1 shadow-md flex flex-col justify-between"
        >
          <div className="h-3 rounded-[1px] bg-[#0d1016] cab-grille border border-white/15" />
          <div className="h-2.5 rounded-[1px] bg-gradient-to-b from-[#e5cb8d] to-[#9e7d3b] flex items-center justify-around px-1">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-900" />
            <span className="w-1.5 h-1.5 rounded-full bg-slate-900" />
            <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
          </div>
        </div>
      </div>
    );
  }

  if (model.archetype === 'misc' || model.archetype === 'tube') {
    const isTube = model.id.includes('tube');
    const isXformer = model.id.includes('transformer');
    return (
      <div className="w-12 h-11 flex flex-col items-center justify-end pb-0.5">
        {isTube ? (
          <div className="w-5 h-5 rounded-t-full border border-slate-300/50 bg-amber-400/25 flex items-end justify-center mb-[-2px] z-10">
            <span className="w-1.5 h-3 rounded-t bg-amber-300 shadow-[0_0_6px_#fbbf24]" />
          </div>
        ) : isXformer ? (
          <div className="w-6 h-4 rounded-t bg-gradient-to-r from-slate-700 via-slate-400 to-slate-800 border border-black/70 mb-[-2px] z-10" />
        ) : (
          <div className="w-7 h-3 rounded-t bg-amber-300/20 border border-amber-300/45 mb-[-1px]" />
        )}
        <div
          style={{ backgroundColor: model.chassisColor }}
          className="w-10 h-6 rounded-[4px] border border-black/80 flex items-center justify-around px-1 shadow-md"
        >
          <span className="w-2 h-2 rounded-full bg-[#11151b] border border-white/25" />
          <span
            style={{ backgroundColor: model.accentColor }}
            className="w-1.5 h-1.5 rounded-full"
          />
          <span className="w-2 h-2 rounded-full bg-[#11151b] border border-white/25" />
        </div>
      </div>
    );
  }

  // Default Stompbox Silhouette
  return (
    <div
      style={{ backgroundColor: model.chassisColor }}
      className="w-10 h-11 rounded-[5px] border border-black/80 shadow-[inset_0_1px_1px_rgba(255,255,255,0.28),0_3px_5px_rgba(0,0,0,0.68)] p-1 flex flex-col justify-between items-center relative"
    >
      <div className="flex items-center gap-1">
        <span className="w-2 h-2 rounded-full bg-[#11151b] border border-white/25" />
        <span className="w-2 h-2 rounded-full bg-[#11151b] border border-white/25" />
      </div>
      <span
        style={{ backgroundColor: model.accentColor }}
        className="w-6 h-[2px] rounded-full opacity-85"
      />
      <span className="w-2.5 h-2.5 rounded-full bg-gradient-to-b from-slate-200 to-slate-600 border border-black/75" />
    </div>
  );
}

export function ComponentPicker({
  view,
  customPedals,
  activeWorkbenchId,
  onInsertModel,
  onAssignBuilderPart,
  onLoadCustomPedalInBuilder,
  onNewEmptyCustomPedal,
  onEraseCustomPedal,
}: ComponentPickerProps) {
  const [search, setSearch] = useState('');
  const [customShelfOpen, setCustomShelfOpen] = useState(false);
  const [openCategories, setOpenCategories] = useState<Record<EffectCategoryId, boolean>>({
    pickups: true,
    dynamics: false,
    drive: true,
    amps: true,
    modulation: false,
    time: false,
    pitch: false,
    vocal: false,
    misc: true,
  });
  const [expandedModelId, setExpandedModelId] = useState<string | null>('drv_od808');

  const query = search.trim().toLowerCase();

  const filteredByCategory = useMemo(() => {
    const map: Record<EffectCategoryId, CatalogModel[]> = {
      pickups: [],
      dynamics: [],
      drive: [],
      amps: [],
      modulation: [],
      time: [],
      pitch: [],
      vocal: [],
      misc: [],
    };
    for (const model of CATALOG_MODELS) {
      if (
        query &&
        !model.name.toLowerCase().includes(query) &&
        !model.shortName.toLowerCase().includes(query) &&
        !model.description.toLowerCase().includes(query) &&
        !model.category.toLowerCase().includes(query)
      ) {
        continue;
      }
      map[model.category].push(model);
    }
    return map;
  }, [query]);

  const toggleCategory = (id: EffectCategoryId) => {
    setOpenCategories((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <aside className="w-[274px] h-full flex flex-col rack-panel rounded-md border border-[#3a332b] overflow-hidden shrink-0">
      {/* Header */}
      <div className="px-3 py-2 border-b border-[#3a332b] bg-gradient-to-b from-[#28303d] to-[#1a202a] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <RackScrew />
          <h2 className="font-display text-[13px] font-bold tracking-[0.12em] uppercase text-[#f2d79c] truncate">
            {view === 'board'
              ? `RIG CATALOG (${CATALOG_MODELS.length} MODELS)`
              : 'PARTS & CONTROLS'}
          </h2>
        </div>
        <RackScrew />
      </div>

      {/* Search Box */}
      <div className="p-2 border-b border-[#293140] bg-[#131821] shrink-0">
        <div className="relative">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              view === 'board'
                ? 'Search pickups, amps, misc, FX...'
                : 'Search block to expand knobs...'
            }
            aria-label="Search effects and parts catalog"
            className="w-full h-[28px] pl-2.5 pr-7 rounded lcd-recess border border-[#364052] text-[10.5px] font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[#e6c47e]/70"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-slate-400 hover:text-amber-300 cursor-pointer px-1"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Catalog Tree */}
      <div className="flex-1 overflow-y-auto hw-scroll p-2 space-y-2 min-h-0">
        {/* Collapsible Saved Custom Pedals Shelf (collapsed by default on board view to save space) */}
        <div className="rounded border border-[#4a3e2f] bg-[#12161e] overflow-hidden">
          <div className="bg-[#20232d] border-b border-[#342f28] flex items-center justify-between">
            <button
              type="button"
              onClick={() => setCustomShelfOpen((prev) => !prev)}
              aria-expanded={customShelfOpen || Boolean(query)}
              className="flex-1 px-2.5 py-1.5 flex items-center justify-between text-left cursor-pointer hover:bg-[#272c38]"
            >
              <span className="text-[9.5px] font-display font-bold tracking-[0.12em] uppercase text-[#f2d79c]">
                {customShelfOpen || query ? '▾' : '▸'} SAVED CUSTOM PEDALS
              </span>
              <span className="text-[8.5px] font-mono text-slate-400">({customPedals.length})</span>
            </button>
            {view === 'builder' && (
              <button
                type="button"
                onClick={onNewEmptyCustomPedal}
                className="mr-1.5 px-1.5 py-0.5 rounded hw-btn-amber border border-amber-400/40 text-[8px] font-mono font-bold uppercase text-amber-100 cursor-pointer shrink-0"
              >
                + EMPTY
              </button>
            )}
          </div>

          {(customShelfOpen || Boolean(query)) &&
            (customPedals.length === 0 ? (
              <div className="px-2.5 py-2 text-[9px] font-mono text-slate-500">
                No saved custom pedals yet. Build one in Builder view and click SAVE.
              </div>
            ) : (
              <div className="p-1.5 space-y-1">
              {customPedals.map((cp) => {
                const isEditing = view === 'builder' && cp.id === activeWorkbenchId;
                const knobCount = cp.assignedKnobs.filter(Boolean).length;
                const swCount = cp.assignedSwitches.filter(Boolean).length;

                return (
                  <div
                    key={cp.id}
                    draggable={view === 'board'}
                    onDragStart={(e) => {
                      if (view !== 'board') return;
                      e.dataTransfer.setData(
                        'application/x-frankein-drag',
                        JSON.stringify({
                          kind: 'catalog-model',
                          modelId: `custom:${cp.id}`,
                        }),
                      );
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded border transition-colors ${
                      isEditing
                        ? 'bg-[#2a2417] border-[#e6c47e]/80'
                        : 'bg-[#171c25] border-[#2b3342] hover:border-[#e6c47e]/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        view === 'board'
                          ? onInsertModel(`custom:${cp.id}`)
                          : onLoadCustomPedalInBuilder(cp)
                      }
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <div className="text-[10px] font-display font-bold tracking-wider uppercase text-[#f6e6c2] truncate">
                        {cp.name || 'UNTITLED PEDAL'}
                      </div>
                      <div className="text-[8px] font-mono text-slate-400 uppercase">
                        {cp.boxStyle} • {knobCount}K / {swCount}SW
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {view === 'board' && (
                        <button
                          type="button"
                          onClick={() => onLoadCustomPedalInBuilder(cp)}
                          title="Edit in Builder"
                          className="px-1.5 py-0.5 rounded bg-[#232a36] hover:bg-[#313b4d] border border-[#3e485c] text-[8px] font-mono text-[#f2d79c] uppercase cursor-pointer"
                        >
                          EDIT
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEraseCustomPedal(cp.id)}
                        title="Erase Custom Pedal from localStorage"
                        className="w-5 h-5 rounded bg-[#26191b] hover:bg-red-900/70 border border-[#4a282c] text-[10px] font-mono text-red-300 flex items-center justify-center cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {/* 9 Collapsible StageFloor Pro + Misc Categories */}
        {CATALOG_CATEGORIES.map((cat) => {
          const items = filteredByCategory[cat.id];
          if (query && items.length === 0) return null;
          const isOpen = query ? true : openCategories[cat.id];

          return (
            <div
              key={cat.id}
              className="rounded border border-[#2d3544] bg-[#12161e] overflow-hidden"
            >
              <button
                type="button"
                onClick={() => toggleCategory(cat.id)}
                className="w-full px-2.5 py-1.5 bg-gradient-to-b from-[#202734] to-[#171c25] border-b border-[#272f3d] flex items-center justify-between text-left cursor-pointer hover:from-[#273040]"
              >
                <span className="text-[9.5px] font-display font-bold tracking-[0.12em] uppercase text-[#ebe5d9]">
                  {isOpen ? '▾' : '▸'} {cat.title}
                </span>
                <span className="text-[8.5px] font-mono text-slate-400">({items.length})</span>
              </button>

              {isOpen && view === 'board' && (
                <div className="p-1.5 grid grid-cols-3 gap-1.5">
                  {items.map((model) => (
                    <button
                      key={model.id}
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(
                          'application/x-frankein-drag',
                          JSON.stringify({
                            kind: 'catalog-model',
                            modelId: model.id,
                          }),
                        );
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onClick={() => onInsertModel(model.id)}
                      title={`${model.name} — ${model.description} (CPU ~${model.cpuWeight}%)`}
                      className="group rounded-[4px] bg-[#181e28] hover:bg-[#232b3a] border border-[#2e3747] hover:border-[#e6c47e]/65 p-1.5 flex flex-col items-center gap-1 cursor-grab active:cursor-grabbing transition-colors"
                    >
                      <CatalogMiniatureIcon model={model} />
                      <span className="text-[8.5px] font-medium text-slate-200 leading-tight text-center line-clamp-2 w-full">
                        {model.shortName}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {isOpen && view === 'builder' && (
                <div className="p-1.5 space-y-1">
                  {items.map((model) => {
                    const isExpanded = expandedModelId === model.id;
                    const parts = isExpanded ? getExpandableControlsForModel(model) : [];

                    return (
                      <div
                        key={model.id}
                        className="rounded border border-[#28303e] bg-[#171c25] overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedModelId(isExpanded ? null : model.id)
                          }
                          className={`w-full px-2 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                            isExpanded ? 'bg-[#222a38]' : 'hover:bg-[#1e2531]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              style={{ backgroundColor: model.chassisColor }}
                              className="w-3.5 h-3.5 rounded-[3px] border border-white/25 shrink-0"
                            />
                            <span className="text-[10px] font-semibold text-slate-200 truncate">
                              {model.name}
                            </span>
                          </div>
                          <span className="text-[8.5px] font-mono text-[#e6c47e] shrink-0">
                            {isExpanded ? '−' : '+ PARTS'}
                          </span>
                        </button>

                        {isExpanded && (
                          <div className="p-1.5 pt-1 bg-[#10141b] border-t border-[#262e3d] space-y-1">
                            {parts.map((part) => (
                              <div
                                key={`${model.id}_${part.controlKey}`}
                                draggable
                                onDragStart={(e) => {
                                  e.dataTransfer.setData(
                                    'application/x-frankein-drag',
                                    JSON.stringify({
                                      kind:
                                        part.kind === 'knob'
                                          ? 'builder-knob-part'
                                          : 'builder-switch-part',
                                      modelId: model.id,
                                      part,
                                    }),
                                  );
                                  e.dataTransfer.effectAllowed = 'copy';
                                }}
                                className="flex items-center justify-between gap-1.5 px-2 py-1 rounded bg-[#181f2a] hover:bg-[#222b3a] border border-[#2f394a] hover:border-[#e6c47e]/65 cursor-grab active:cursor-grabbing"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  {part.kind === 'knob' ? (
                                    <span className="w-4 h-4 rounded-full bg-gradient-to-b from-slate-200 via-slate-400 to-slate-700 border border-black/80 flex items-start justify-center pt-[2px] shrink-0">
                                      <span className="w-[1.5px] h-1.5 bg-slate-900 rounded-full" />
                                    </span>
                                  ) : (
                                    <span className="w-4 h-4 rounded-full bg-[#12161d] border border-slate-400 flex items-center justify-center shrink-0">
                                      <span className="w-1.5 h-2.5 rounded-full bg-slate-200" />
                                    </span>
                                  )}
                                  <div className="min-w-0">
                                    <div className="text-[9.5px] font-mono font-semibold text-slate-100 truncate">
                                      {part.label}
                                    </div>
                                    <div className="text-[7.5px] font-mono text-slate-400 uppercase">
                                      {part.kind === 'knob'
                                        ? `${part.min}–${part.max}${part.unit} (${part.curve})`
                                        : part.switchOptions?.join(' / ')}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="text-[8px] font-mono text-[#e6c47e] tabular-nums">
                                    +{part.cpuCost}%
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => onAssignBuilderPart(model, part)}
                                    title={`Assign ${part.label} to next open bore`}
                                    className="px-1.5 py-0.5 rounded hw-btn border border-[#e6c47e]/45 text-[8.5px] font-mono font-bold text-[#f2d79c] cursor-pointer"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer Hint */}
      <div className="px-3 py-1.5 border-t border-[#2d3544] bg-[#13171f] text-[8.5px] font-mono text-slate-400 uppercase tracking-wider text-center shrink-0">
        {view === 'board'
          ? 'CLICK OR DRAG ANY BLOCK ONTO PEDALBOARD'
          : 'EXPAND ANY BLOCK → DRAG KNOBS & SWITCHES'}
      </div>
    </aside>
  );
}
