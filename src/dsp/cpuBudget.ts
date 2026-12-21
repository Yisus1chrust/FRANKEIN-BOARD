import { CATALOG_BY_ID } from './catalog';
import {
  CustomPedalDefinition,
  FrankeinBoardPreset,
  OversamplingMode,
} from '../state/presetSchema';

export interface CpuBudgetReport {
  percent: number;          // 0..100+
  clampedPercent: number;   // 0..100
  effectiveOversampling: OversamplingMode;
  autoShedActive: boolean;
  level: 'nominal' | 'warning' | 'critical'; // warning: 75-85%, critical: >85% / >=100%
  canAcceptDrop: (additionalCostHq: number) => boolean;
}

/**
 * Evaluates weighted DSP CPU budget for a Custom Pedal Enclosure being built.
 * - Shares Eco (2x) / HQ (4x) oversampling multiplier (0.62x in Eco vs 1.0x in HQ)
 * - Warns at 75%–85%
 * - Auto load-sheds HQ 4x -> Eco 2x when >= 85% and ecoShedEnabled is true
 * - Hard-blocks over-budget drops at 100%
 */
export function evaluateCustomEnclosureCpuBudget(
  pedal: CustomPedalDefinition,
  oversampling: OversamplingMode,
  ecoShedEnabled: boolean,
): CpuBudgetReport {
  const rawHqCost =
    6 + // Base enclosure housing DSP overhead (DC blocker + soft bypass)
    pedal.assignedKnobs.reduce((sum, k) => sum + (k ? k.cpuCost : 0), 0) +
    pedal.assignedSwitches.reduce((sum, s) => sum + (s ? s.cpuCost : 0), 0);

  const requestedFactor = oversampling === 'hq4x' ? 1.0 : 0.62;
  let computed = rawHqCost * requestedFactor;
  let effectiveOversampling = oversampling;
  let autoShedActive = false;

  if (ecoShedEnabled && oversampling === 'hq4x' && computed >= 85) {
    computed = rawHqCost * 0.62;
    effectiveOversampling = 'eco2x';
    autoShedActive = true;
  }

  const percent = Math.round(computed);
  const clampedPercent = Math.max(0, Math.min(100, percent));
  const level: CpuBudgetReport['level'] =
    percent >= 85 ? 'critical' : percent >= 75 ? 'warning' : 'nominal';

  const canAcceptDrop = (additionalCostHq: number): boolean => {
    const nextRaw = rawHqCost + additionalCostHq;
    const factor =
      ecoShedEnabled && oversampling === 'hq4x' && nextRaw >= 85
        ? 0.62
        : requestedFactor;
    return Math.round(nextRaw * factor) <= 100;
  };

  return {
    percent,
    clampedPercent,
    effectiveOversampling,
    autoShedActive,
    level,
    canAcceptDrop,
  };
}

/**
 * Evaluates total live CPU load for the Main Pedalboard Rig chain.
 */
export function evaluateRigCpuLoad(
  preset: FrankeinBoardPreset,
  customPedalMap: Record<string, CustomPedalDefinition>,
): { cpuPercent: number; warning: boolean; effectiveOversampling: OversamplingMode; autoShedActive: boolean } {
  const requestedFactor = preset.global.oversampling === 'hq4x' ? 1.0 : 0.62;
  let rawHq = 6.5; // Base engine + DC blocker + brickwall limiter

  for (const unit of preset.chain) {
    if (unit.bypassed) continue;
    if (unit.modelId.startsWith('custom:')) {
      const def = customPedalMap[unit.modelId.slice('custom:'.length)];
      if (def) {
        const knobCost = def.assignedKnobs.reduce((s, k) => s + (k ? k.cpuCost * 0.28 : 0), 0);
        const swCost = def.assignedSwitches.reduce((s, sw) => s + (sw ? sw.cpuCost * 0.22 : 0), 0);
        rawHq += 3.5 + knobCost + swCost;
      } else {
        rawHq += 5.5;
      }
    } else {
      const cat = CATALOG_BY_ID[unit.modelId];
      rawHq += cat?.cpuWeight ?? 4.0;
    }
  }

  let load = rawHq * requestedFactor;
  let effectiveOversampling = preset.global.oversampling;
  let autoShedActive = false;

  if (preset.global.ecoShedEnabled && preset.global.oversampling === 'hq4x' && load >= 85) {
    load = rawHq * 0.62;
    effectiveOversampling = 'eco2x';
    autoShedActive = true;
  }

  const cpuPercent = Math.max(6, Math.min(99, Math.round(load)));
  return {
    cpuPercent,
    warning: cpuPercent >= 85,
    effectiveOversampling,
    autoShedActive,
  };
}
