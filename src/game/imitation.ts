// Train a small conditional action model from committed actions, not held keys.
export const moves = ["attack", "skill", "dash", "jump", "parry"] as const;
export type Move = (typeof moves)[number];
export type Sample = {
  move: Move;
  distance: number;
  tick: number;
  travel: number;
  chain?: number;
  via?: "launch" | "heavy" | "air"; // S, D or a jump attack instead of X
  run?: boolean;
  juggle?: boolean; // the target was airborne or down
};
type Counts = Record<Move, number>;
const zero = (): Counts => ({
  attack: 0,
  skill: 0,
  dash: 0,
  jump: 0,
  parry: 0,
});
export type Style = {
  counts: Counts;
  after: Record<string, Counts>;
  range: Counts[];
  spacing: number;
  tempo: number;
  advance: number;
  trials: number;
};
export const band = (d: number) => (d < 2.85 ? 0 : d < 5 ? 1 : 2);
export function learn(samples: Sample[], previous?: Style): Style {
  const counts = zero(),
    range = [zero(), zero(), zero()],
    after: Record<string, Counts> = {};
  const inherit = (c: Counts) =>
    Object.fromEntries(moves.map((k) => [k, c[k] * 0.55])) as Counts;
  if (previous) {
    Object.assign(counts, inherit(previous.counts));
    previous.range.forEach((row, i) => (range[i] = inherit(row)));
    for (const [k, v] of Object.entries(previous.after)) after[k] = inherit(v);
  }
  let travelled = 0,
    dist = 0,
    attacks = 0,
    gaps = 0,
    interval = 0;
  samples.forEach((s, i) => {
    const last = samples[i - 1];
    counts[s.move]++;
    range[band(s.distance)][s.move]++;
    travelled += s.travel;
    if (s.move === "attack" || s.move === "skill") {
      dist += s.distance;
      attacks++;
    }
    if (last && s.tick - last.tick < 110) {
      const row = (after[last.move] ??= zero());
      row[s.move]++;
      if (s.tick - last.tick >= 10) {
        interval += s.tick - last.tick;
        gaps++;
      }
    }
  });
  const blend = (now: number, prev?: number) =>
    prev === undefined ? now : 0.7 * now + 0.3 * prev;
  return {
    counts,
    after,
    range,
    spacing: blend(dist / Math.max(1, attacks), previous?.spacing),
    tempo: blend(gaps ? interval / gaps : 39, previous?.tempo),
    advance: blend(travelled / Math.max(1, samples.length), previous?.advance),
    trials: (previous?.trials ?? 0) + 1,
  };
}
export function describe(s: Style) {
  if (s.counts.parry >= 2 && s.counts.parry > s.counts.attack * 0.17)
    return "패링 후 반격";
  if (s.counts.dash + s.counts.jump > s.counts.attack * 0.34)
    return "회피와 기습";
  if (s.spacing > 4.25) return "거리 유지와 견제";
  if (s.counts.skill >= 2 && s.counts.skill > s.counts.attack * 0.15)
    return "필살기 연계";
  return s.tempo < 36 ? "근접 연속 공격" : "접근 후 강타";
}
export function preference(
  s: Style,
  last: Move | undefined,
  distance: number,
  k: Move,
) {
  const share = (row: Counts | undefined) =>
    row
      ? (row[k] + 0.5) / (Object.values(row).reduce((a, b) => a + b, 0) + 2.5)
      : 0.2;
  // Back off to overall frequency when a combination or range was rarely seen.
  return (
    0.18 +
    1.1 * share(s.counts) +
    1.55 * share(s.range[band(distance)]) +
    2 * share(last ? s.after[last] : undefined)
  );
}
export const habits = [
  "3타 완주",
  "회피 후 공격",
  "근접 필살기",
  "패링 선호",
  "피격 후 후퇴",
  "S 기술 선공",
  "D 기술 선공",
  "점프 공격",
  "달려들어 공격",
  "공중 콤보",
  "패링 후 공격",
  "원거리 견제",
];
// The opponent reads (predicts and answers) some habits and copies the others.
export const copies = (i: number) => i >= 5 && i <= 10;
const thresholds = [0.6, 0.5, 0.25, 0.22, 0.5, 0.12, 0.12, 0.2, 0.2, 0.25, 0.5, 0.5];
// Share of each kind of action: X, S, D, jump attack, F, backstep, parry.
export function slot(s: Sample) {
  if (s.move === "jump") return -1;
  if (s.move === "attack")
    return s.via ? { launch: 1, heavy: 2, air: 3 }[s.via] : 0;
  return { skill: 4, dash: 5, parry: 6 }[s.move];
}
export function mixOf(samples: Sample[]) {
  const mix = [0, 0, 0, 0, 0, 0, 0];
  for (const s of samples) if (slot(s) >= 0) mix[slot(s)]++;
  return mix;
}
/** How much two action mixes overlap, 0-100 */
export function overlap(a: number[], b: number[]) {
  const sum = (m: number[]) => Math.max(1, m.reduce((x, y) => x + y, 0));
  return Math.round(
    100 * a.reduce((n, v, i) => n + Math.min(v / sum(a), b[i] / sum(b)), 0),
  );
}
export function analyze(samples: Sample[], retreats: number[] = []) {
  const rows = habits.map((name) => ({
    name,
    total: 0,
    hits: 0,
    tick: -1,
    gap: 0,
    trained: false,
  }));
  function add(index: number, tick: number, success: boolean, gap = 0) {
    const row = rows[index];
    row.total++;
    if (success) {
      row.hits++;
      row.tick = tick;
      row.gap += gap;
    }
  }
  samples.forEach((s, i) => {
    const n = samples[i + 1],
      gap = n ? n.tick - s.tick : Infinity;
    if (s.move === "attack" && s.chain === 2)
      add(0, s.tick, n?.chain === 3 && gap <= 48, gap);
    if (s.move === "dash")
      add(1, s.tick, n?.move === "attack" && gap <= 45, gap);
    if (s.distance <= 4.05 && (s.move === "attack" || s.move === "skill"))
      add(2, s.tick, s.move === "skill");
    if (s.move !== "jump") add(3, s.tick, s.move === "parry");
    // Openers: the first blow of an exchange, whatever button starts it.
    if (s.move === "skill" || (s.move === "attack" && (s.via || s.chain === 1))) {
      add(5, s.tick, s.via === "launch");
      add(6, s.tick, s.via === "heavy");
      add(7, s.tick, s.via === "air");
      add(8, s.tick, !!s.run);
      add(11, s.tick, s.distance > 4.05);
    }
    if (s.move === "attack") add(9, s.tick, !!s.juggle);
    if (s.move === "parry")
      add(10, s.tick, (n?.move === "attack" || n?.move === "skill") && gap <= 45, gap);
  });
  for (const t of retreats) add(4, Math.abs(t), t >= 0);
  for (const [i, r] of rows.entries()) {
    r.trained =
      r.hits >= 2 && r.hits / r.total >= thresholds[i];
    if (r.hits) r.gap = Math.round(r.gap / r.hits);
  }
  return rows;
}
