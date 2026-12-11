import {
  ATTRIBUTION_LEVELS,
  ESCALATION_FLAGS,
  MAX_SCORE,
  ZONES,
} from "./taxonomy.js";

export interface ScoreComponents {
  W_zone: number;
  W_humain: number;
  W_escalade: number;
}

export interface ScoreResult {
  raw_score: number;
  score: number;
  raw_absolute_score: number;
  absolute_score: number;
  attribution_multiplier: number;
  components: ScoreComponents;
}

export function wZone(zone: string): number {
  if (!(zone in ZONES)) {
    throw new Error(`Zone inconnue : ${zone}`);
  }
  return ZONES[zone].weight;
}

export function wHumain(
  dead: number,
  wounded: number,
  criticalDamage: boolean,
): number {
  if (dead > 10) return 6.0;
  if (dead > 0) return 4.0;
  if (wounded > 0 || criticalDamage) return 2.0;
  return 0.0;
}

export function wEscalade(escalations: string[]): number {
  if (escalations.length === 0) return 0.0;
  const unknown = escalations.filter((e) => !(e in ESCALATION_FLAGS));
  if (unknown.length > 0) {
    throw new Error(
      `Flags d'escalade inconnus : [${unknown.sort().join(", ")}]`,
    );
  }
  return 2.0;
}

export function attributionMultiplier(attribution: string): number {
  if (!(attribution in ATTRIBUTION_LEVELS)) {
    throw new Error(`Niveau d'attribution inconnu : ${attribution}`);
  }
  return ATTRIBUTION_LEVELS[attribution].multiplier;
}

export function computeScore(
  zone: string,
  dead: number,
  wounded: number,
  criticalDamage: boolean,
  escalations: string[],
  attribution: string,
): ScoreResult {
  const wZ = wZone(zone);
  const wH = wHumain(dead, wounded, criticalDamage);
  const wE = wEscalade(escalations);
  const raw = Math.min(MAX_SCORE, 2.0 + wZ + wH + wE);
  const rawAbs = Math.min(MAX_SCORE, 2.0 + wH + wE);
  const m = attributionMultiplier(attribution);
  return {
    raw_score: round2(raw),
    score: round2(raw * m),
    raw_absolute_score: round2(rawAbs),
    absolute_score: round2(rawAbs * m),
    attribution_multiplier: m,
    components: { W_zone: wZ, W_humain: wH, W_escalade: wE },
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
