import { learn, mixOf, type Sample } from "./imitation.ts";
import type { Duel, Tape } from "./duel.ts";

export const chapters = ["각성", "잔상", "기억", "후회", "모순", "최종 · 메아리 군주"];
export const chapter = (round: number) =>
  round === 0
    ? 0
    : round < 3
      ? 1
      : round < 5
        ? 2
        : round < 7
          ? 3
          : round < 11
            ? 4
            : 5;
export const chapterTips = [
  "도도냥을 쓰러뜨리면 상대와 자리가 바뀝니다",
  "직전의 내가 내 연계를 예측합니다",
  "공격 빈도가 가장 높았던 나와 맞섭니다",
  "가장 많이 진 상대와 재회합니다 · 무패라면 직전의 나",
  "두 번째 잔상이 기록된 공격으로 협공합니다",
  "최종 보스 · 모든 승리의 기억이 합쳐진 메아리 군주. 체력 2/3에서 협공, 1/3에서 각성",
];

export function challenger(wins: Duel[]): Tape | undefined {
  const last = wins.at(-1);
  if (!last) return;
  const stage = chapter(wins.length);
  const latest = last.record();
  const intensity = (d: Duel) =>
    d.samples.filter((s) => s.move === "attack" || s.move === "skill").length /
    d.t;
  const aggressive = wins.reduce((a, b) =>
    intensity(a) > intensity(b) ? a : b,
  );
  const hardest = wins
    .slice(1)
    .reduce((a, b) => (a.losses > b.losses ? a : b), last);
  const source =
    stage === 2
      ? aggressive.record()
      : stage === 3 && hardest.losses
        ? hardest.past!
        : latest;
  const result = {
    ...source,
    start: latest.start,
    opponentStart: latest.opponentStart,
    ability: latest.ability,
  };
  if (stage === 5) {
    const samples: Sample[] = [];
    let offset = 0;
    const memory = latest.memory!.map((r) => ({
      ...r,
      trained: false,
      hits: 0,
      total: 0,
      gap: 0,
    }));
    for (const win of wins) {
      for (const s of win.samples)
        samples.push({ ...s, tick: s.tick + offset });
      offset += win.t + 120;
      win.analysis.forEach((r, i) => {
        const m = memory[i];
        m.trained ||= r.trained;
        m.gap += r.hits * r.gap;
        m.hits += r.hits;
        m.total += r.total;
      });
    }
    for (const m of memory) if (m.hits) m.gap = Math.round(m.gap / m.hits);
    result.style = learn(samples);
    result.memory = memory;
    result.mix = mixOf(samples);
  }
  return result;
}
