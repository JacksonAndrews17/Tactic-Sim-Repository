/** Condition, recovery and injuries (docs/05 section 4). */
import type { Player } from './players';
import type { Rng } from './rng';

/** Goalkeepers cover a fraction of an outfielder's distance and are never pressed into the tactical load. */
export const GK_LOAD_FACTOR = 0.4;

export function conditionDrop(p: Player, minutes: number, load: number, sportsScience = false): number {
  const l = sportsScience ? load * 0.85 : load;
  const drop = (minutes / 90) * (24 + 12 * l) * (1.25 - p.attrs.stamina / 40);
  return p.primary === 'GK' ? drop * GK_LOAD_FACTOR : drop;
}

export function recoveryPerDay(p: Player): number {
  return 3.0 * Math.sqrt(p.attrs.stamina / 14) * (p.age > 30 ? 0.9 : 1);
}

export function recover(p: Player, days: number): void {
  p.condition = Math.min(100, p.condition + recoveryPerDay(p) * days);
}

function proneness(p: Player): number {
  return 0.7 + 0.6 * (p.hidden.injuryProne / 20);
}

/** Match injury chance for the minutes played. */
export function matchInjuryChance(p: Player, minutes: number, conditionBefore: number, restDays: number, sportsScience = false): number {
  const base = 0.04 * (1 + (3 * Math.max(0, 85 - conditionBefore)) / 100) * (restDays <= 4 ? 1.3 : 1);
  return base * (minutes / 90) * proneness(p) * (sportsScience ? 0.7 : 1);
}

export function trainingInjuryChance(p: Player, days: number, sportsScience = false): number {
  return 0.012 * (days / 7) * proneness(p) * (sportsScience ? 0.7 : 1);
}

const KINDS = {
  minor: ['Knock', 'Bruised ankle', 'Tight calf', 'Dead leg'],
  moderate: ['Hamstring strain', 'Ankle sprain', 'Groin strain', 'Calf strain'],
  serious: ['Torn hamstring', 'Knee ligament damage', 'Broken foot', 'Shoulder dislocation'],
  'long-term': ['ACL rupture', 'Achilles tear', 'Broken leg', 'Cartilage damage'],
} as const;

/** Severity: 35% minor (~4 days), 40% moderate (~2 weeks), 20% serious (~6 weeks), 5% long-term (~4 months). */
export function drawInjury(rng: Rng): { days: number; kind: string; severity: keyof typeof KINDS } {
  const i = rng.weighted([0.35, 0.4, 0.2, 0.05]);
  const severity = (['minor', 'moderate', 'serious', 'long-term'] as const)[i];
  const days = Math.round(
    severity === 'minor' ? rng.range(2, 6) : severity === 'moderate' ? rng.range(9, 20) : severity === 'serious' ? rng.range(30, 54) : rng.range(95, 150),
  );
  return { days, kind: rng.pick(KINDS[severity]), severity };
}

export function injure(p: Player, rng: Rng): { days: number; kind: string; severity: string } {
  const inj = drawInjury(rng);
  if (p.injury) {
    p.injury.daysLeft = Math.max(p.injury.daysLeft, inj.days);
  } else {
    p.injury = { daysLeft: inj.days, kind: inj.kind, severity: inj.severity };
  }
  p.season.injuries++;
  return inj;
}

/** Pass days: recovery, injury countdown. */
export function passDays(p: Player, days: number): void {
  recover(p, days);
  if (p.injury) {
    p.season.daysInjured += Math.min(days, p.injury.daysLeft);
    p.injury.daysLeft -= days;
    if (p.injury.daysLeft <= 0) {
      p.injury = undefined;
      p.condition = Math.min(p.condition, 85);
    }
  }
}

export function isAvailable(p: Player): boolean {
  return !p.injury;
}
