import { Duel, powers, BOSS, ROUNDS, type Input } from "./duel.ts";
import { challenger, chapter } from "./campaign.ts";

// Store two bytes per tick, then replay the same seeded simulation to rebuild
// full snapshots, habit analyses and partners. No models or frame arrays in storage.
const keys = ["hit", "parry", "dash", "skill", "jump", "time"] as const;
export function encode(input: Input) {
  let value = input.move + 1;
  keys.forEach((k, i) => {
    if (input[k]) value |= 4 << i;
  });
  return value | (((input.depth??0)+1)<<8) | (input.sprint ? 1 << 10 : 0) | (input.launch ? 1 << 11 : 0) | (input.heavy ? 1 << 12 : 0) | (input.skip ? 1 << 13 : 0);
}
export function decode(value: number): Input {
  const cmd: Input = {
    move: (value & 3) - 1,depth:((value>>8)&3)-1,sprint:Boolean(value&(1<<10)),launch:Boolean(value&(1<<11)),heavy:Boolean(value&(1<<12)),skip:Boolean(value&(1<<13)),
    hit: false,
    dash: false,
    skill: false,
    jump: false,
  };
  keys.forEach((k, i) => (cmd[k] = Boolean(value & (4 << i))));
  return cmd;
}
export function createDuel(
  wins: Duel[],
  hero: number,
  ability: number,
  losses: number,
  seed: number,
) {
  if (!powers[ability]) throw Error("Invalid ability");
  const round = wins.length;
  const previous = wins
    .slice()
    .reverse()
    .find((d) => d.hero === hero)
    ?.record().style;
  const d = new Duel(hero, round, challenger(wins), seed, previous);
  d.losses = losses;
  d.ability = ability;
  if (chapter(round) === 4 || round === ROUNDS - 1) {
    const ally = wins.at(-2)!;
    d.partner = { hero: ally.hero, strikes: ally.frames.filter((f) => f.hit) };
  }
  return d;
}
export type SavedWin = {
  version?: 2|3;
  hero: number;
  ability: number;
  losses: number;
  seed: number;
  inputs: string;
  hp: number;
};
export function snapshot(d: Duel, seed: number, inputs: number[]): SavedWin {
  if (!d.won || inputs.length !== d.t) throw Error("Incomplete recording");
  return {
    version: 3,
    hero: d.hero,
    ability: d.ability,
    losses: d.losses,
    seed,
    inputs: btoa(inputs.map(n=>String.fromCharCode(n&255,n>>8)).join("")),
    hp: d.hp,
  };
}
export function parseSave(raw: string): SavedWin[] {
  const records: SavedWin[] = JSON.parse(raw);
  if (
    !Array.isArray(records) ||
    !records.length ||
    records.length > ROUNDS ||
    records.some(
      (r) =>
        !r ||
        ![0, 1].includes(r.hero) ||
        (r.version !== undefined && r.version !== 2&&r.version!==3) ||
        !Number.isInteger(r.ability) ||
        (!powers[r.ability] && !(r.version === undefined && r.ability === 3)) ||
        !Number.isSafeInteger(r.losses) ||
        r.losses < 0 ||
        !Number.isInteger(r.seed) ||
        r.seed < 0 ||
        r.seed > 4294967295 ||
        typeof r.inputs !== "string" ||
        r.inputs.length > 4 * Math.ceil(BOSS.length*(r.version===3?2:1) / 3),
    )
  )
    throw Error("Invalid archive");
  return records;
}
export function restore(records: SavedWin[]) {
  const wins: Duel[] = [];
  for (const r of records) {
    const duel = createDuel(
      wins,
      r.hero,
      powers[r.ability] ? r.ability : 0,
      r.losses,
      r.seed,
    );
    if (!r.version) {
      duel.legacyDelay = [0, 0];
      duel.ability = r.ability;
      if (duel.past) duel.past.ability = records[wins.length - 1].ability;
    }
    duel.classic=r.version!==3
    const raw=atob(r.inputs)
    for(let i=0;i<raw.length;i+=duel.classic?1:2){
      const high=duel.classic?1:raw.charCodeAt(i+1)
      if(![0,1,2].includes(high&3)||high>=64)throw Error("Invalid depth")
      duel.step(decode(raw.charCodeAt(i)|(high<<8)))
    }
    if (!duel.won || duel.hp !== r.hp) throw Error("Replay mismatch");
    duel.legacyDelay = undefined;
    if (duel.ability === 3) duel.ability = 0;
    if (duel.past?.ability === 3) duel.past.ability = 0;
    wins.push(duel);
  }
  return wins;
}
