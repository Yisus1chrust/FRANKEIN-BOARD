import { FACTORY_PRESETS } from './factoryPresets';
import { FrankeinBoardPreset } from './presetSchema';

export {
  createEmptyCustomPedal,
  createSampleCustomPedal,
  eraseCustomPedalFromStorage,
  loadCustomPedals,
  saveCustomPedalToStorage,
} from './customPedals';

const PRESETS_KEY = 'frankeinboard.apvts.presets.v3';
const ACTIVE_PRESET_ID_KEY = 'frankeinboard.apvts.active_preset_id.v3';

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadUserPresets(): FrankeinBoardPreset[] {
  if (typeof window === 'undefined') return [];
  const parsed = safeParse<FrankeinBoardPreset[]>(
    window.localStorage.getItem(PRESETS_KEY),
    [],
  );
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((p) => p && typeof p.id === 'string' && Array.isArray(p.chain) && p.global)
    .map((p) => ({
      ...p,
      global: {
        ...p.global,
        lrBalance: typeof p.global.lrBalance === 'number' ? p.global.lrBalance : 0,
        dcBlockEnabled:
          typeof p.global.dcBlockEnabled === 'boolean' ? p.global.dcBlockEnabled : true,
        monoBelowHz: typeof p.global.monoBelowHz === 'number' ? p.global.monoBelowHz : 0,
      },
    }));
}

export function loadAllPresets(): FrankeinBoardPreset[] {
  const userPresets = loadUserPresets();
  const userIds = new Set(userPresets.map((p) => p.id));
  const factories = FACTORY_PRESETS.filter((f) => !userIds.has(f.id));
  return [...factories, ...userPresets];
}

export function savePresetToStorage(preset: FrankeinBoardPreset): FrankeinBoardPreset[] {
  const existing = loadUserPresets();
  const cleanPreset: FrankeinBoardPreset = {
    ...preset,
    schemaVersion: '3.0.0',
    isFactory: false,
  };
  const idx = existing.findIndex((p) => p.id === cleanPreset.id);
  const next =
    idx >= 0
      ? existing.map((p, i) => (i === idx ? cleanPreset : p))
      : [...existing, cleanPreset];
  window.localStorage.setItem(PRESETS_KEY, JSON.stringify(next));
  window.localStorage.setItem(ACTIVE_PRESET_ID_KEY, cleanPreset.id);
  return loadAllPresets();
}

export function erasePresetFromStorage(presetId: string): FrankeinBoardPreset[] {
  const existing = loadUserPresets();
  const next = existing.filter((p) => p.id !== presetId);
  window.localStorage.setItem(PRESETS_KEY, JSON.stringify(next));
  return loadAllPresets();
}

export function loadActivePresetId(): string {
  if (typeof window === 'undefined') return FACTORY_PRESETS[0].id;
  return window.localStorage.getItem(ACTIVE_PRESET_ID_KEY) || FACTORY_PRESETS[0].id;
}

export function saveActivePresetId(presetId: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ACTIVE_PRESET_ID_KEY, presetId);
}
