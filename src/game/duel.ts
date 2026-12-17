import {
  learn,
  analyze,
  preference,
  mixOf,
  overlap,
  slot,
  type Move,
  type Sample,
  type Style,
} from "./imitation.ts";
export const FPS = 60,
  LENGTH = 36 * FPS,
  ROUNDS = 12;
// Final boss: the last duel. Longer clock, bigger health pool, three phases.
export const BOSS = {
  length: 90 * FPS,
  hp: 2.4,
  // The player also gets a larger pool so the fight lasts, not just hits harder.
  playerHp: 1.6,
  assistAt: 2 / 3,
  awakenAt: 1 / 3,
};
export const powers = ["되감기"];
export const details = ["2초 전 위치와 체력으로 복귀 (잔상이 돌아갈 자리)"];
// A rewind: jump back REWIND ticks, then wait CD.time before the next one.
export const REWIND = 120;
export const limits = [270, 225, 260];
export const CD = {
  q: [20, 23, 46],
  parry: 54,
  time: 900,
  dash: 36, // Z backstep
  skill: 360, // F ultimate
  launch: 240, // S launcher
  heavy: 300, // D heavy strike
};
// Swordsman kit and the shared hit reaction rules.
export const SWORD = {
  hitstun: 30, // a struck fighter cannot act for this many ticks
  heavyStun: 34,
  launch: { clip: "sword_a", impact: 0.267, pending: 9, lock: 20, damage: 24 },
  heavy: { clip: "swordsman_dark_punisher", impact: 0.7, pending: 34, lock: 68, damage: 62 },
  // D throws the target across the arena: it lands far off and stays down about as long as D recovers.
  blow: { push: 0.8, lift: 0.9 },
};
// Extra damage for close hits (and S) on a target that is mid-attack (COUNTER), jumping (AIR HIT) or turned away (BACK ATTACK).
export const OPENING = { counter: 1.35, air: 1.4, back: 1.4 };
// Witch kit: same slots, but both spells strike the spot where the target stood when cast.
export const WITCH = {
  launch: { clip: "witch_cast_b", impact: 0.667, pending: 18, lock: 24, damage: 20, range: 5.5, half: 1.05 },
  heavy: { clip: "witch_dark_punisher", impact: 0.7, pending: 42, lock: 84, damage: 58, range: 7.5, half: 1.6 },
};
// Ranged hits stun for less time, so bolts alone cannot lock a target down from afar.
export const BOLT = { hitstun: 14, damage: 12 };
export const BACK = { ticks: 12, speed: 0.17, inv: 6 };
export const JUGGLE = {
  apex: 1.0, // launches and juggle hits lift the target to about this height, within ground reach
  rise: 1.6, // S sends the target higher, so the launch is easy to see
  reach: 1.0, // attacks treat a juggled target as at most this high, so follow-ups from the ground connect
  bonus: 0.5, // extra height when the launched target was jumping or turned away
  minLift: 0.25,
  launchPush: 0.04, // mostly vertical so follow-ups stay in reach
  popPush: 0.025,
  gravity: 16,
  lie: 36, // ticks lying after landing, still hittable
  gauge: 125, // wake-up gauge: damage in one combo before a forced escape...
  gaugeShare: 0.36, // ...or this share of the target's max health, whichever is lower
  escapeInv: 40,
  riseInv: 16,
  freeReset: 40,
};
export const DOWN = FPS;
const strikes = [
  [
    { clip: "swing_basic", impact: 0.333 },
    { clip: "sword_b", impact: 0.3 },
    { clip: "sword_c", impact: 0.633 },
  ],
  [
    { clip: "witch_cast_a", impact: 0.375 },
    { clip: "witch_cast_b", impact: 0.667 },
    { clip: "witch_holy_blaze", impact: 0.633 },
  ],
];
export type Input = {
  move: number;
  depth?:number;
  sprint?: boolean;
  jump: boolean;
  dash: boolean;
  hit: boolean;
  skill: boolean;
  launch?: boolean;
  heavy?: boolean;
  parry?: boolean;
  time?: boolean;
  skip?: boolean; // debug: win this duel now (recorded, so saves still replay)
};
export type Frame = {
  z:number; yaw?:number; air?:"slam"|"dive"; sprint?: boolean;
  move?: "launch" | "heavy";
  aim?: { x: number; z: number }; // witch S / D: marked spot
  escape?: boolean;
  gauge?: number; // wake-up gauge 0-1; while protected it drains to show the time left
  x: number;
  y: number;
  dir: number;
  pose: string;
  phase: number;
  stride?: number;
  travelDir?: number;
  impactTime?: number;
  recovery?: number;
  hit: 0 | 1 | 2;
  dash: boolean;
  guard: boolean;
  parry: boolean;
  flash: number;
  stun: number;
  chain: number;
  down: number;
  wind: number;
  ultimate: boolean;
};
export type Tape = {
  hero: number;
  start: number;
  opponentStart: number;
  style: Style;
  ability?: number;
  memory?: ReturnType<typeof analyze>;
  mix?: number[];
};
export type Shot = {
  z?:number;fall?:number;speed?:number;
  x: number;
  y: number;
  dir: number;
  owner: number;
  life: number;
  reflected: boolean;
  finisher: boolean;
};
// A cast meteor falls on its mark no matter what happens to the caster afterwards.
export type Meteor = { owner: number; ticks: number; frame: Frame };
export type Event = { type: string; x: number; n: number; owner: number };
export type Moments = {
  units: Frame[];
  assist?: Frame;
  phaseTwo: boolean;
  spent: boolean[];
  timeCD: number;
  frozen: number[];
  ghosts: (Frame | null)[];
  shots: Shot[];
  meteors: Meteor[];
  events: Event[];
  hp: number;
  enemyHP: number;
  skill: number;
  dash: number;
  launchCD: number;
  heavyCD: number;
  wind: number;
  bonus: number;
  dodges: number;
  parryCD: number;
  attackCD: number;
  attackTotal: number;
  queued: number;
  parries: number;
  combo: number;
  sync?: number; // how closely the past self matches the recorded action mix, %
};
const clamp = (x: number) => Math.max(-7.5, Math.min(7.5, x));
const neutral = (): Input => ({
  move: 0,
  hit: false,
  skill: false,
  dash: false,
  jump: false,
  parry: false,
});
class Fighter {
  hero: number;
  f: Frame;
  vy = 0;
  airTicks=0; usedAir=false;
  launchCD = 0;
  heavyCD = 0;
  back = 0;
  juggled = false;
  gauge = 0;
  free = 0;
  escape = false;
  safe = 0;
  rooted = false;
  kind?: "launch" | "heavy";
  aim?: { x: number; z: number };
  cd = 0;
  skill = 0;
  dash = 0;
  inv = 0;
  chain = 0;
  chainUntil = 0;
  buffered = 0;
  bufferUntil = 0;
  attackTotal = 0;
  down = 0;
  launchY = 0;
  pending = 0;
  lock = 0;
  speed = 1;
  special = false;
  bonus = 0;
  parryCD = 0;
  window = 0;
  whiffs = 0;
  vx = 0;
  stun = 0;
  flash = 0;
  lastEvade = -100;
  last?: Move;
  constructor(hero: number, x: number) {
    this.hero = hero;
    this.f = {
      x,
      y: 0,z:0,
      dir: -Math.sign(x),
      pose: hero === 2 ? "peru_idle" : "idle",
      phase: 0,
      hit: 0,
      dash: false,
      guard: false,
      parry: false,
      flash: 0,
      stun: 0,
      chain: 0,
      down: 0,
      wind: 0,
      ultimate: false,
    };
  }
}
// Shared combat and telegraph bounds, measured against the opponent's chest.
export const SPRINT_SPEED=.165;
export const DEPTH=2.55, boltDepth=.95, slamReach=2.3,slamDepth=1.9;
// Half-depth of each melee hit box: wide enough that a near-aligned swing connects.
export const swingDepth={sword:1.25,finisher:1.6,peru:1.2,ultimate:2.5};
const boundZ=(z:number)=>Math.max(-DEPTH,Math.min(DEPTH,z))
export type Zone = {z?:number;half?:number; left: number; right: number; low: number; high: number };
export const CHEST = 0.92;
// S reaches well above a jump, so jumping over it does not work.
export const launchHigh = CHEST + 3;
export function zone(f: Frame, hero: number): Zone {
  if(f.air==="slam")return {left:f.x-slamReach,right:f.x+slamReach,low:0,high:2.25,z:f.z,half:slamDepth};
  if (f.move && f.aim) {
    const { half } = WITCH[f.move];
    return {
      left: f.aim.x - half,
      right: f.aim.x + half,
      low: 0,
      high: f.move === "launch" ? launchHigh : CHEST + 1.4,
      z: f.aim.z,
      half,
    };
  }
  if (f.move) {
    const reach = f.move === "launch" ? 2.9 : 3.2;
    return {
      left: f.x - (f.dir === 1 ? 0.45 : reach),
      right: f.x + (f.dir === 1 ? reach : 0.45),
      low: 0,
      high: f.move === "launch" ? launchHigh : CHEST + 1.25,
      z: f.z,
      half: f.move === "launch" ? 1.3 : 1.5,
    };
  }
  const reach =
    hero === 2
      ? 2.3
      : f.ultimate
        ? 4.05
        : hero === 1
          ? 14.625
          : [0, 2.72, 2.97, 3.35][f.chain || 1];
  const rear = f.ultimate ? reach : hero === 2 ? 0.4 : hero === 1 ? 0 : 0.48;
  const left = f.x - (f.dir === 1 ? rear : reach),
    right = f.x + (f.dir === 1 ? reach : rear);
  const band = hero === 1 ? 0.86 : 1.23;
  return {
    left,
    right,z:f.z,half:f.ultimate?swingDepth.ultimate:hero===2?swingDepth.peru:hero===1?boltDepth:f.chain===3?swingDepth.finisher:swingDepth.sword,
    low: f.ultimate || hero === 2 ? 0 : Math.max(0, f.y + CHEST - band),
    high: f.ultimate
      ? CHEST + 1.45
      : hero === 2
        ? CHEST + 1.12
        : f.y + CHEST + band,
  };
}
export function contains(zone: Zone, target: Frame) {
  return (
    Math.abs(target.z-(zone.z??0))<=(zone.half??Infinity)&&target.x >= zone.left &&
    target.x < zone.right &&
    target.y + CHEST >= zone.low &&
    target.y + CHEST < zone.high
  );
}
export const shotWidth = 0.52,
  shotHeight = 0.86;
export class Duel {
  hero: number;
  round: number;
  region: number;
  past?: Tape;
  start: number;
  opponentStart: number;
  enemyHero: number;
  hp: number;
  enemyHP: number;
  maxEnemy: number;
  t = 0;
  frames: Frame[] = [];
  history: Moments[] = [];
  shots: Shot[] = [];
  meteors: Meteor[] = [];
  events: Event[] = [];
  fighters: Fighter[];
  samples: Sample[] = [];
  parries = 0;
  dodges = 0;
  combo = 0;
  lastHit = -100;
  classic=false;
  ability = 0;
  timeCD = [0, 0];
  frozen = [0, 0];
  // Timing compatibility only while reconstructing pre-removal archives.
  legacyDelay?: number[];
  get abilities() {
    return [this.past?.ability ?? 0, this.ability];
  }
  losses = 0;
  partner?: { hero: number; strikes: Frame[] };
  private assistClock = 0;
  private assistCalled = false;
  phaseTwo = false;
  maxHp = 0;
  reads = 0;
  breaks = 0;
  perfects = 0;
  retreats: number[] = [];
  copies = 0;
  private echoMix = [0, 0, 0, 0, 0, 0, 0];
  private copyShown: number[] = [];
  private leap = -1;
  private rush = false;
  get sync() {
    const n = this.echoMix.reduce((a, b) => a + b, 0);
    return this.past?.mix && n >= 6 ? overlap(this.past.mix, this.echoMix) : undefined;
  }
  get analysis() {
    return analyze(this.samples, this.retreats);
  }
  private forecast?: { kind: number; at: number };
  private recover = -1;
  private lastCue = -1;
  private baitUntil = -1;
  private chaseUntil = -1;
  private seed: number;
  private think = 0;
  private direction = 0;
  private nextAttack = 0;
  private previous?: Style;
  private observed: number[] = [];
  private reacted = -1;
  constructor(
    hero: number,
    round: number,
    past?: Tape,
    seed = 12345,
    previous?: Style,
  ) {
    if ((round === 0) !== !past) throw Error("Invalid duel history");
    this.hero = hero;
    this.round = round;
    this.region = Math.min(2, Math.floor(round / 4));
    this.past = past;
    this.seed = seed >>> 0;
    this.previous = previous ?? (past?.hero === hero ? past.style : undefined);
    this.start = past?.opponentStart ?? -4.8;
    this.opponentStart = past?.start ?? 4.8;
    this.enemyHero = past?.hero ?? 2;
    this.maxHp = this.hp = Math.round(limits[hero] * (round === ROUNDS - 1 ? BOSS.playerHp : 1));
    this.maxEnemy = this.enemyHP = Math.round(
      limits[this.enemyHero] *
        (1 + round * 0.007) *
        (round === ROUNDS - 1 ? BOSS.hp : 1),
    );
    this.fighters = [
      new Fighter(this.enemyHero, this.opponentStart),
      new Fighter(hero, this.start),
    ];
  }
  get power() {
    return 1 + this.round * 0.011;
  }
  get boss() {
    return this.round === ROUNDS - 1;
  }
  get length() {
    return this.boss ? BOSS.length : LENGTH;
  }
  get done() {
    return this.t >= this.length || this.hp <= 0 || this.enemyHP <= 0;
  }
  get won() {
    return this.hp > 0 && this.enemyHP <= 0;
  }
  record(): Tape {
    if (!this.won) throw Error("Only wins become opponents");
    return {
      hero: this.hero,
      style: learn(this.samples, this.previous),
      memory: this.analysis,
      mix: mixOf(this.samples),
      ability: this.ability,
      start: this.start,
      opponentStart: this.opponentStart,
    };
  }
  private random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  event(type: string, x: number, n = 0, owner = 1) {
    this.events.push({ type, x, n, owner });
  }
  private note(owner: number, move: Move, input: Input, via?: Sample["via"]) {
    const a = this.fighters[owner],
      dx = this.fighters[1 - owner].f.x - a.f.x;
    a.last = move;
    const target = this.fighters[1 - owner];
    const sample: Sample = {
      move,
      chain: move === "attack" ? a.chain : undefined,
      distance: Math.abs(dx),
      tick: this.t,
      travel: input.move * Math.sign(dx),
      via,
      run: !!a.f.sprint,
      juggle: target.juggled || target.down > 0,
    };
    if (owner === 1) this.samples.push(sample);
    else if (slot(sample) >= 0) this.echoMix[slot(sample)]++;
  }
  /** How far the past self trails the recorded share of one kind of action */
  private lag(i: number) {
    const share = (m: number[]) => m[i] / Math.max(1, m.reduce((a, b) => a + b, 0));
    return this.past?.mix ? share(this.past.mix) - share(this.echoMix) : 0;
  }
  /** The past self repeats one of my habits: announce it, at most once every 4 seconds each */
  private copied(habit: number) {
    if (this.t < (this.copyShown[habit] ?? 0)) return;
    this.copyShown[habit] = this.t + 240;
    this.copies++;
    this.event("copy", this.fighters[0].f.x, habit, 0);
  }
  // Choose only from previously visible positions and completed input samples.
  private decide(): Input {
    const s = this.past!.style,
      a = this.fighters[0],
      f = a.f,
      cmd = neutral();
    const memory = this.past?.memory;
    // How often the recorded player did this (0 until seen twice).
    const habit = (i: number) =>
      memory && memory[i].hits >= 2 ? memory[i].hits / memory[i].total : 0;
    if (this.timeCD[0] <= 0 && this.t > REWIND + 5) {
      cmd.time = this.history.at(-REWIND)!.enemyHP - this.enemyHP >= 30;
      if (cmd.time) return cmd;
    }
    if (a.down > 0 || a.juggled || a.stun > 0 || a.window > 0 || a.back > 0) return cmd;
    const lag = this.phaseTwo ? 4 : Math.max(5, 11 - this.region * 2);
    const seen =
      this.history.at(-lag)?.units[1] ??
      this.history[0]?.units[1] ??
      this.fighters[1].f;
    // A downed or airborne target is open to follow-ups until it escapes.
    if (seen.down > 0) {
      const gap = Math.abs(seen.x - f.x);
      if (seen.escape)
        return { ...cmd, move: gap > 3 ? Math.sign(seen.x - f.x) : 0 };
      // Relaunching a falling target is copied from players who juggle.
      const relaunch = !!memory?.[9].trained && seen.y < 0.3 && a.launchCD <= 0 && gap < (a.hero ? 5 : 2.3);
      if (relaunch) this.copied(9);
      if (a.hero)
        return {
          ...cmd,
          move: gap > 4.5 ? Math.sign(seen.x - f.x) : 0,
          hit: gap < 5 && !a.pending && a.cd <= 0,
          launch: relaunch,
        };
      return {
        ...cmd,
        move: gap > 1.8 ? Math.sign(seen.x - f.x) : 0,
        hit: gap < 2.6 && !a.pending && a.cd <= 0,
        launch: relaunch,
      };
    }
    const dx = seen.x - f.x,
      d = Math.abs(dx),
      toward = Math.sign(dx) || f.dir;
    const weight = (k: Move) => preference(s, a.last, d, k);
    const reach = a.hero
      ? Math.min(8.8, Math.max(3.4, s.spacing))
      : Math.min(2.13, Math.max(1.1, s.spacing));
    // A copied jump attack: strike once high enough.
    if (this.t <= this.leap && (f.y > 0 || a.vy > 0)) {
      cmd.move = d > 1 ? toward : 0;
      cmd.hit = f.y > 0.6;
      return cmd;
    }
    // Commit to a defence using the previous win's timing before seeing the follow-up.
    const cue = this.samples
      .slice()
      .reverse()
      .find((s) => s.tick <= this.t - lag);
    // Already parrying far more often than the recorded player: stop predicting for a while.
    const wary = this.lag(6) <= -0.15;
    if (memory && cue && cue.tick > this.lastCue) {
      this.lastCue = cue.tick;
      const kind = cue.chain === 2 ? 0 : cue.move === "dash" ? 1 : -1;
      if (
        kind >= 0 &&
        memory[kind].trained &&
        a.parryCD <= 16 &&
        !wary &&
        !this.forecast
      ) {
        const flight = this.hero
          ? Math.max(0, Math.ceil((d - 0.52) / 0.195) - 1)
          : 0;
        this.forecast = {
          kind,
          at: cue.tick + memory[kind].gap + (kind === 0 ? 18 : 9) + flight - 5,
        };
        this.event("cue", f.x, kind, 0);
      }
    }
    if (
      memory?.[2].trained &&
      !wary &&
      !this.forecast &&
      d < 3.8 &&
      a.parryCD <= 0 &&
      this.t > this.reacted &&
      Math.abs((this.history.at(-lag - 2)?.units[1].x ?? seen.x) - f.x) >= 3.8
    ) {
      this.forecast = { kind: 2, at: this.t + 10 };
      this.event("cue", f.x, 2, 0);
    }
    if (this.forecast) {
      if (this.t >= this.forecast.at) {
        this.forecast = undefined;
        if (a.parryCD <= 0) {
          this.recover = this.t + 35;
          this.reacted = this.t + 45;
          cmd.parry = true;
          return cmd;
        }
      } else return cmd;
    }
    if (this.recover >= this.t) return cmd;
    if (memory?.[10].trained && a.bonus > 0 && d < reach + 0.6 && !a.pending && a.cd <= 0) {
      this.copied(10);
      cmd.hit = true;
      return cmd;
    }
    if (memory?.[4].trained && this.t < this.chaseUntil) {
      cmd.move = toward;
      cmd.hit = d < reach + 0.6;
      return cmd;
    }
    if (this.t < this.baitUntil) return cmd;
    const incoming = this.shots.some(
      (b) =>
        b.owner === 1 &&Math.abs((b.z??0)-f.z)<boltDepth&&
        (f.x - b.x) * b.dir > 0 &&
        Math.abs(f.x - b.x) < 2.25 &&
        b.life < 57,
    );
    const nearAttack =
      d < 3.5 &&
      /sword_[abc]$|holy_blaze|dark_punisher/.test(seen.pose) &&
      seen.phase < 0.42;
    // Recent repeated attacks are a cue to defend, with a cooldown on each decision.
    if ((incoming || nearAttack) && this.t > this.reacted && !a.pending) {
      this.reacted = this.t + 28;
      const pressure = this.observed.length >= 3 ? 0.17 : 0;
      if (
        this.random() <
          Math.max(
            0.05,
            Math.min(
              0.75,
              0.17 + pressure + 0.14 * weight("parry") + 0.005 * this.round + 3 * this.lag(6),
            ),
          ) &&
        a.parryCD <= 0
      ) {
        cmd.parry = true;
        return cmd;
      }
      if (this.random() < 0.18 * weight("dash") + 0.1 + 3 * this.lag(5) && a.dash <= 0) {
        cmd.dash = true;
        cmd.move = Math.abs(f.x) > 5.5 ? toward : -toward;
        return cmd;
      }
      if (incoming && !f.y && this.random() < 0.26 * weight("jump"))
        cmd.jump = true;
    }
    if (this.t >= this.think) {
      this.think = this.t + 8 + Math.floor(this.random() * 10);
      const eager = memory?.[11].trained ? 0.8 : Math.min(0.8, 1.5 * habit(8));
      this.rush = eager > 0 && this.random() < eager;
      const retreat = a.hero ? d < reach - 0.65 : d < 1.15;
      this.direction =
        d > reach + 0.3
          ? toward
          : retreat && this.random() < 0.5 - 0.15 * s.advance
            ? -toward
            : 0;
      if (Math.abs(f.x) > 6.7 && this.direction === Math.sign(f.x))
        this.direction = toward;
      if (
        d > reach + 3 &&
        a.dash <= 0 &&
        this.random() < 0.12 * weight("dash") + 0.03 + this.lag(5)
      ) {
        cmd.dash = true;
        this.direction = toward;
      }
      if (!f.y && this.random() < 0.045 * weight("jump")) cmd.jump = true;
    }
    cmd.move = this.direction;
    if (this.rush && this.direction === toward && d > reach + 1) {
      cmd.sprint = true;
      if (habit(8)) this.copied(8);
    }
    if (!a.pending && a.cd <= 0 && this.t >= this.nextAttack && !cmd.dash) {
      const close = d < (a.hero ? 10.5 : 2.65);
      const cast =
        d < 3.9 &&
        a.skill <= 0 &&
        (this.past!.mix
          ? this.lag(4) > 0
          : this.random() < Math.min(0.85, 0.21 + 0.29 * weight("skill")));
      if (cast || close) {
        if (memory?.[3].trained && this.t > this.baitUntil + 70) {
          this.baitUntil = this.t + 17;
          this.event("bait", f.x, 0, 0);
          return neutral();
        }
        cmd.skill = cast;
        cmd.hit = !cast;
        // Open with S, D or a jump attack while it lags furthest behind the recorded mix.
        if (!cast) {
          const usable = [
            true,
            d < (a.hero ? 5 : 2.4) && a.launchCD <= 0,
            d < (a.hero ? 6.5 : 2.8) && a.heavyCD <= 0,
            !f.y,
          ];
          const pick = usable.reduce(
            (best, ok, i) => (ok && this.lag(i) > this.lag(best) ? i : best),
            0,
          );
          if (pick) {
            cmd.hit = false;
            cmd.launch = pick === 1;
            cmd.heavy = pick === 2;
            cmd.jump = pick === 3;
            if (cmd.jump) this.leap = this.t + 20;
            this.copied(pick + 4);
          }
        }
        this.nextAttack =
          this.t +
          Math.round(
            Math.max(26, Math.min(52, s.tempo)) *
              (this.phaseTwo ? 0.76 : 1) *
              (0.86 + this.random() * 0.56),
          ) +
          Math.max(0, 7 - this.region * 3);
        if (this.random() < 0.15 * weight("attack")) this.nextAttack -= 7;
      }
    }
    return cmd;
  }
  private move(owner: number, input: Input) {
    const a = this.fighters[owner],
      hero = a.hero,
      other = this.fighters[1 - owner].f;
    const f = {
      ...a.f,
      travelDir: 0,sprint:false,yaw:undefined as number|undefined,air:undefined as Frame["air"],move:undefined as Frame["move"],aim:undefined as Frame["aim"],escape:false,
      hit: 0 as 0 | 1 | 2,
      guard: false,
      dash: false,
      parry: false,
      wind: 0,
      down: 0,
      chain: 0,
      ultimate: false,
    };
    a.f = f;
    a.cd--;
    a.dash--;
    a.inv--;
    a.launchCD--;
    a.heavyCD--;
    a.safe--;
    a.skill--;
    a.lock--;
    a.parryCD--;
    if (a.window === 1 && ++a.whiffs >= 3) {
      a.whiffs = 0;
      this.push(a, -f.dir, 0.24, 32);
      this.event("crack", f.x, 0, owner);
    }
    a.window--;
    a.bonus = Math.max(0, a.bonus - 1);
    f.flash = Math.max(0, --a.flash);
    f.stun = Math.max(0, a.stun);
    const pose = (name: string) => {
      f.phase = f.pose === name ? f.phase + 1 / FPS : 0;
      f.pose = name;
    };
    const face = Math.sign(other.x - f.x) || f.dir;
    f.x = clamp(f.x + a.vx);
    if (Math.abs(f.x) === 7.5 && f.x * a.vx > 1.5 && a.stun > 0) {
      this.event("wall", f.x, 0, owner);
      a.stun += 12;
      a.vx *= -0.38;
    }
    a.vx *= 0.82;
    if (Math.abs(a.vx) < 0.004) a.vx = 0;
    // Juggle: airborne after a launch, still hittable. Landing leads to a short lie-down.
    if (a.juggled) {
      a.vy -= JUGGLE.gravity / FPS;
      f.y = Math.max(0, f.y + a.vy / FPS);
      f.down = DOWN;
      f.stun = 0;
      f.pose = hero === 2 ? "peru_death" : "death";
      f.phase = (hero === 2 ? 1.34 : 1.57) * Math.min(0.75, 0.35 + Math.max(0, -a.vy) * 0.08);
      f.escape = a.escape;
      if (f.y <= 0 && a.vy < 0) {
        a.juggled = false;
        a.vy = 0;
        a.down = a.escape ? 8 : JUGGLE.lie;
        this.event("land", f.x, 0, owner);
      } else return f;
    }
    if (a.down > 0) {
      a.down--;
      f.down = a.down;
      f.stun = 0;
      f.y = 0;
      f.escape = a.escape;
      if (a.down > 0) {
        f.pose = hero === 2 ? "peru_death" : "death";
        f.phase = Math.min(1, a.down / 12) * (hero === 2 ? 1.34 : 1.57);
        return f;
      }
      // Getting up: brief protection, longer after a forced escape.
      a.safe = a.escape ? JUGGLE.escapeInv : JUGGLE.riseInv;
      a.escape = false;
      a.gauge = 0;
      this.event("rise", f.x, 0, owner);
      f.pose = hero === 2 ? "peru_idle" : "idle";
      f.phase = 0;
    }
    if (a.stun > 0) a.free = 0;
    else if (++a.free > JUGGLE.freeReset) a.gauge = 0;
    if (a.chainUntil < this.t) a.chain = 0;
    if (a.bufferUntil < this.t) a.buffered = 0;
    if(!f.y&&!a.airTicks)a.usedAir=false;
    if (input.jump && !f.y && a.back <= 0 && !f.stun && a.window <= 0 && !a.rooted) {
      a.vy = 9;
      this.note(owner, "jump", input);
      this.event("jump", f.x, 0, owner);
    }
    if(!this.classic && hero!==2 && (f.y>0||a.vy>0) && input.hit&&!a.usedAir&&!a.airTicks&&!a.pending&&a.cd<=0&&!a.stun&&a.window<=0&&a.back<=0&&!input.dash&&!input.parry){
      a.usedAir=true;a.airTicks=hero?7:Math.ceil(Math.max(.62,f.y)/.215)+6
      a.chain=a.buffered=a.lock=0; a.attackTotal=a.cd=a.airTicks+(hero?15:18)
      a.launchY=Math.max(.62,f.y);f.dir=face;this.note(owner,"attack",input,"air")
      this.event("airStart",f.x,hero,owner)
    }
    if(a.airTicks>0){
      const total=a.attackTotal-(hero?15:18), elapsed=total-(--a.airTicks)
      f.air=hero?"dive":"slam";f.pose=hero?"witch_cast_a":"sword_c"
      f.impactTime=hero?.375:.633;f.phase=f.impactTime*elapsed/total;f.recovery=0
      const u=Math.min(1,elapsed/(hero?7:6))
      f.y=hero?Math.max(.65,f.y)+.02:elapsed<=6?a.launchY+.16*Math.sin(u*Math.PI):a.launchY*a.airTicks/(total-6)
      a.vy=0
      if(!a.airTicks){f.hit=1;a.lock=hero?9:14;a.speed=1.65;a.vy=hero?-.9:0}
      f.wind=a.airTicks
      return f
    }
    a.vy -= 22 / FPS;
    f.y = Math.max(0, f.y + a.vy / FPS);
    if (!f.y) a.vy = 0;
    if (a.stun > 0) {
      a.stun--;
      pose(hero === 2 ? "peru_hit" : hero ? "witch_hit" : "swordsman_hit");
      return f;
    }
    if (hero === 2) {
      f.dir = face;
      if(!a.pending)f.z=boundZ(f.z+Math.sign(other.z-f.z)*Math.min(.054,Math.abs(other.z-f.z)))
      if (a.pending > 0) {
        f.pose = "peru_attack";
        f.phase = Math.max(0, 0.3 - --a.pending / FPS);
        if (!a.pending) {
          f.hit = 1;
          a.cd = 48;
        }
      } else {
        if (Math.abs(other.x - f.x) > 1.6 && f.x > this.opponentStart - 0.85) {
          f.x += face * 0.065;
          pose("peru_run");
        } else {
          pose("peru_idle");
          if (a.cd <= 0) a.pending = 42;
        }
      }
      return f;
    }
    if (input.parry && a.parryCD <= 0 && a.back <= 0 && !a.rooted) {
      a.window = 13;
      a.parryCD = CD.parry;
      a.chain = a.buffered = 0;
      a.lock = 20;
      a.pending = 0;
      a.cd = Math.max(20, a.cd);
      f.dir = face;
      this.note(owner, "parry", input);
      this.event("guard", f.x, 0, owner);
    }
    if (a.window > 0) {
      f.parry = true;
      pose(hero ? "witch_block" : "swordsman_block");
      return f;
    }
    // Z backstep: a short hop away from the opponent with a few protected ticks.
    if (input.dash && a.dash <= 0 && !a.pending && !a.rooted) {
      a.dash = CD.dash;
      a.back = BACK.ticks;
      a.inv = BACK.inv;
      a.chain = a.buffered = 0;
      a.lock = 0;
      f.dir = face;
      this.note(owner, "dash", input);
      this.event("dash", f.x, 0, owner);
    }
    f.dash = a.back > 0;
    f.guard = a.inv > 0;
    if (a.back > 0) {
      const u = a.back / BACK.ticks;
      f.x = clamp(f.x - face * BACK.speed * u);
      f.y = Math.max(f.y, 0.22 * Math.sin(Math.PI * u));
      a.back--;
      f.dir = face;
      pose(hero ? "witch_idle_stand" : "jump_start");
      f.phase = 0.25 + 0.4 * (1 - u);
      return f;
    }
    const dz=input.depth??0
    // Double-tapped ← / → keeps a run going while the key is held.
    f.sprint=!!(input.sprint&&input.move&&!a.pending&&a.lock<=0&&!a.rooted)
    if (a.rooted && a.lock <= 0) a.rooted = false;
    // Grounded attacks (windup and recovery) root the attacker; air attacks keep their drift.
    const speed=(a.rooted||(a.lock>0&&!f.y)?0:f.sprint?SPRINT_SPEED:.098)/Math.max(1,Math.hypot(input.move,dz))
    f.x=clamp(f.x+input.move*speed);f.z=boundZ(f.z+dz*speed)

    if (a.lock <= 0) f.dir = input.move || face;
    // S launcher and D heavy: cancel basic-attack recovery, usable while running, rooted while active.
    const technique =
      !f.y && a.pending <= 0 && !a.rooted
        ? input.launch && a.launchCD <= 0
          ? "launch"
          : input.heavy && a.heavyCD <= 0
            ? "heavy"
            : undefined
        : undefined;
    if (technique) {
      const t = (hero ? WITCH : SWORD)[technique];
      f.dir = face;
      if (hero) {
        const { range } = WITCH[technique];
        a.aim = {
          x: clamp(f.x + Math.max(-range, Math.min(range, other.x - f.x))),
          z: other.z,
        };
      } else a.aim = undefined;
      a.chain = a.buffered = 0;
      a.special = false;
      a.kind = technique;
      a.rooted = true;
      if (technique === "launch") a.launchCD = CD.launch;
      else a.heavyCD = CD.heavy;
      this.note(owner, "attack", input, technique);
      f.pose = t.clip;
      f.phase = 0;
      a.pending = t.pending + (owner === 0 ? 4 : 0);
      f.impactTime = t.impact;
      a.speed = (t.impact * FPS) / a.pending;
      a.attackTotal = a.cd = a.lock = t.pending + t.lock;
      this.event(technique === "launch" ? "launchStart" : "heavyStart", f.x, 0, owner);
      if (a.aim && technique === "heavy") {
        this.meteors.push({
          owner,
          ticks: a.pending,
          frame: { ...f, hit: 1, move: "heavy", aim: a.aim },
        });
        this.event("meteorStart", a.aim.x, a.aim.z, owner);
      }
    }
    const special = !technique && input.skill && a.skill <= 0;
    // Reserve up to the remaining two hits, including taps made during hit stop.
    if (input.hit && (a.chain < 3 || a.cd <= 8)) {
      a.buffered = Math.min(Math.max(1, 3 - a.chain), a.buffered + 1);
      a.bufferUntil = this.t + 48;
    }
    if (!a.rooted && a.pending <= 0 && (special || (a.buffered > 0 && a.cd <= 0))) {
      f.dir = face;
      a.special = special;
      a.kind = undefined;
      if (special) {
        a.chain = a.buffered = 0;
      } else {
        a.buffered--;
        a.chain = a.chain >= 3 ? 1 : a.chain + 1;
        a.chainUntil = this.t + 48;
        if (a.chain === 3) a.buffered = 0;
      }
      this.note(owner, special ? "skill" : "attack", input);
      const strike = special
        ? hero
          ? { clip: "witch_dark_punisher", impact: 0.7 }
          : { clip: "swordsman_holy_blaze", impact: 0.633 }
        : strikes[hero][a.chain - 1];
      f.pose = strike.clip;
      f.phase = 0;
      a.pending =
        (special ? 25 : [0, 10, 13, 19][a.chain]) + (owner === 0 ? 4 : 0);
      if (this.legacyDelay?.[1 - owner]) a.pending += 24;
      f.impactTime = strike.impact;
      a.speed = (strike.impact * FPS) / a.pending;
      a.attackTotal = a.cd = a.lock = special ? 41 : CD.q[a.chain - 1];
      if (special) a.skill = CD.skill;
    }
    f.chain = a.chain;
    f.ultimate = a.special && a.pending > 0;
    if (a.rooted && a.kind && a.lock > 0) {
      f.move = a.kind;
      f.aim = a.aim;
    }
    if (a.lock > 0) {
      f.phase += a.speed / FPS;
      f.recovery = a.pending
        ? 0
        : 1 -
          a.lock /
            Math.max(
              1,
              a.attackTotal -
                Math.round(((f.impactTime ?? 0) * FPS) / a.speed) +
                1,
            );
    } else
      pose(
        f.y
          ? "jump_air"
          : input.move||dz
            ? hero
              ? "witch_run"
              : "run"
            : hero
              ? "witch_idle_stand"
              : "idle",
      );
    if (a.pending > 0 && --a.pending === 0) f.hit = a.special ? 2 : 1;
    return f;
  }
  private push(a: Fighter, dir: number, force: number, stun: number) {
    a.chain = a.buffered = a.airTicks = a.back = 0;
    a.rooted = false;
    a.kind = undefined;
    a.vx = dir * force;
    a.stun = stun;
    a.pending = 0;
    a.lock = 0;
    a.window = 0;
    a.f.stun = stun;
    if (!a.f.hit) a.f.chain = 0;
    a.f.wind = 0;
    a.f.phase = 0;
    a.f.pose =
      a.hero === 2 ? "peru_hit" : a.hero ? "witch_hit" : "swordsman_hit";
  }
  private gaugeLimit(owner: number) {
    return Math.min(JUGGLE.gauge, JUGGLE.gaugeShare * (owner ? this.maxHp : this.maxEnemy));
  }
  private contact(
    owner: number,
    base: number,
    dir: number,
    shot?: Shot,
    finisher = false,
    move?: Frame["move"],
    ranged = !!shot,
  ) {
    const source = this.fighters[owner],
      def = this.fighters[1 - owner],
      f = def.f;
    if (def.escape || def.safe > 0) return false;
    if (f.parry) {
      const precise = def.window >= 10;
      if (precise) {
        this.event("perfect", f.x, 0, 1 - owner);
        if (!owner) this.perfects++;
      }
      if (owner && this.recover >= this.t) {
        this.reads++;
        this.event("read", f.x, 0, 0);
        this.recover = -1;
      }
      def.whiffs = 0;
      def.bonus = precise ? 135 : 105;
      def.cd = 0;
      def.lock = 0;
      def.window = 0;
      def.parryCD = 32;
      if (!owner) this.parries++;
      this.event("parry", f.x, shot ? 1 : 0, 1 - owner);
      // Only a blow struck up close recoils: bolts, pillars and meteors leave a distant caster standing.
      if (!ranged && !source.down && !source.juggled)
        this.push(
          source,
          Math.sign(source.f.x - f.x) || -dir,
          0.32,
          precise ? 52 : 40,
        );
      if (shot) {
        shot.owner = 1 - owner;
        shot.dir *= -1;if(shot.fall){shot.fall=0;shot.speed=.195;shot.y=1;}
        shot.life = 78;
        shot.reflected = true;
        shot.x = f.x + shot.dir * 0.34;
        return true;
      }

      return false;
    }
    if (f.guard) {
      if (this.t - def.lastEvade > 20) {
        def.lastEvade = this.t;
        def.bonus = 85;
        if (!owner) this.dodges++;
        this.event("counter", f.x, 0, 1 - owner);
      }
      return false;
    }
    const broken = owner === 1 && this.recover >= this.t;
    if (broken) {
      this.recover = -1;
      this.breaks++;
      this.event("break", f.x);
      source.bonus = 85;
    }
    if (!owner) this.chaseUntil = this.t + 45;
    const boosted = source.bonus > 0;
    const upright = (!ranged || move === "launch") && !def.down && !def.juggled;
    // Swordsman D: armored during the wind-up, only taking the damage;
    // any hit during the recovery is a COUNTER that shoves or launches them.
    const heavyStrike = def.hero === 0 && def.kind === "heavy" && def.rooted;
    const armored = heavyStrike && def.pending > 0;
    const exposed = heavyStrike && !armored && def.lock > 0;
    const counter = exposed || (!armored && upright && (def.pending > 0 || def.airTicks > 0));
    const air = upright && !armored && !counter && f.y > 0;
    const back = upright && !counter && !air && dir === f.dir;
    const n = Math.round(
      base *
        (owner ? 1 : this.power) *
        (boosted ? 1.8 : 1) *
        (counter ? OPENING.counter : air ? OPENING.air : back ? OPENING.back : 1),
    );
    if (counter || air || back) this.event(counter ? "counterHit" : air ? "airHit" : "backAttack", f.x, n, owner);
    source.bonus = 0;
    const blow = move === "heavy" && !ranged;
    const opened = back || (upright && !armored && f.y > 0); // a jumping or turned target flies higher
    const launch = finisher || blow || !!shot?.finisher;
    const heavy = launch || exposed || base >= 35 || boosted || !!shot?.reflected;
    const lying = def.down > 0 && !def.juggled;
    if (armored) this.event("armor", f.x, 0, 1 - owner);
    else if (launch || def.juggled) {
      // Launch or keep a juggled target in the air; a lying target is picked up only by a launch.
      def.juggled = true;
      def.down = 0;
      def.pending = def.lock = def.chain = def.buffered = def.window = def.airTicks = def.back = 0;
      def.stun = f.stun = 0;
      def.rooted = false;
      def.kind = undefined;
      const top = (blow ? SWORD.blow.lift : move === "launch" ? JUGGLE.rise : JUGGLE.apex) + (opened ? JUGGLE.bonus : 0);
      const lift = Math.max(JUGGLE.minLift, top - f.y);
      def.vy = Math.max(launch ? -Infinity : def.vy, Math.sqrt(2 * JUGGLE.gravity * lift));
      def.vx = dir * (blow ? SWORD.blow.push : launch ? JUGGLE.launchPush : JUGGLE.popPush);
      f.pose = def.hero === 2 ? "peru_death" : "death";
      f.phase = 0;
      if (launch) this.event(blow ? "blowback" : "launch", f.x, dir, owner);
    } else if (!lying)
      this.push(
        def,
        dir,
        heavy ? 0.31 : shot ? 0.085 : 0.045,
        heavy ? SWORD.heavyStun : shot ? BOLT.hitstun : SWORD.hitstun,
      );
    def.flash = f.flash = heavy ? 9 : 6;
    if (owner) {
      this.enemyHP = Math.max(0, this.enemyHP - n);
      this.combo = this.t - this.lastHit < 63 ? this.combo + 1 : 1;
      this.lastHit = this.t;
    } else {
      this.hp = Math.max(0, this.hp - n);
      this.combo = 0;
    }
    this.event(owner ? "damage" : "hurt", f.x, n, owner);
    if (heavy) this.event("heavy", f.x, n, owner);
    // Wake-up gauge: enough damage in one combo forces an escape.
    def.gauge += n;
    if (def.gauge >= this.gaugeLimit(1 - owner) && !def.escape) {
      def.gauge = 0;
      def.escape = true;
      if (!def.juggled && def.down <= 0) {
        def.escape = false;
        def.stun = f.stun = 0;
        def.safe = JUGGLE.escapeInv;
        if (!armored) def.vx = dir * 0.3;
      } else if (def.down > 0) def.down = Math.min(def.down, 8);
      this.event("escape", f.x, 0, 1 - owner);
    }
    return false;
  }
  private reachY(i: number) {
    const { f, juggled } = this.fighters[i];
    return juggled ? Math.min(f.y, JUGGLE.reach) : f.y;
  }
  private attack(
    owner: number,
    echo?: Frame,
    hero = this.fighters[owner].hero,
  ) {
    const f = echo ?? this.fighters[owner].f,
      target = this.fighters[1 - owner].f;
    if (!f.hit || (!echo && f.move === "heavy" && f.aim)) return; // meteors land on their own
    const dx = (target.x - f.x) * f.dir,
      inRange = contains(zone(f, hero), { ...target, y: this.reachY(1 - owner) });
    if (f.move) {
      const dir = Math.sign(target.x - f.x) || f.dir;
      if (f.aim) this.event(f.move === "launch" ? "pillar" : "meteor", f.aim.x, f.aim.z, owner);
      else this.event(f.move === "launch" ? "uppercut" : "smash", f.x + f.dir, 0, owner);
      if (inRange)
        this.contact(
          owner,
          (f.aim ? WITCH : SWORD)[f.move].damage,
          dir,
          undefined,
          f.move === "launch",
          f.move,
          !!f.aim,
        );
    } else if(f.air==="slam"){
      this.event("slam",f.x,0,owner)
      if(inRange)this.contact(owner,36,Math.sign(target.x-f.x)||f.dir)
    }else if(f.air==="dive"){
      const dist=Math.abs(target.x-f.x)
      this.shots.push({x:f.x,y:f.y+1,z:f.z,owner,dir:f.dir,speed:Math.min(.17,dist*.18/Math.max(.6,f.y+.08)),fall:.18,life:32,reflected:false,finisher:false})
      this.event("dive",f.x,0,owner)
    }else if (hero === 2) {
      this.event("swing", f.x + f.dir, 0, owner);
      if (inRange) this.contact(owner, 24, f.dir);
      else if (dx >= 2.3)
        this.shots.push({
          owner,
          x: f.x,z:f.z,
          y: 1,
          dir: f.dir,
          life: 115,
          reflected: false,
          finisher: false,
        });
    } else if (f.hit === 2) {
      this.event(hero ? "ice" : "blaze", f.x, 0, owner);
      if (inRange)
        this.contact(owner, hero ? 37 : 43, Math.sign(target.x - f.x) || f.dir);
    } else if (hero === 1) {
      this.shots.push({
        owner,
        x: f.x,z:f.z,
        y: f.y + 1,
        dir: f.dir,
        life: 75,
        reflected: false,
        finisher: f.chain === 3,
      });
      this.event("bolt", f.x, 0, owner);
    } else {
      this.event("slash", f.x + 1.18 * f.dir, f.dir, owner);
      if (inRange)
        this.contact(
          owner,
          [0, 17, 20, 31][f.chain],
          f.dir,
          undefined,
          f.chain === 3,
        );
    }
  }
  private cast(owner: number) {
    const a = this.fighters[owner];
    if (this.timeCD[owner] > 0 || this.frozen[owner] > 0 || a.down || a.stun) return;
    const back = this.history.at(-REWIND);
    if (!back) return;
    if (owner) this.hp = back.hp;
    else this.enemyHP = back.enemyHP;
    a.f = { ...a.f, x: back.units[owner].x,z:back.units[owner].z, y: back.units[owner].y };
    a.airTicks=a.vx = a.vy = a.pending = a.lock = a.buffered = a.chain = a.down = a.back = 0;
    a.juggled = a.rooted = a.escape = false;
    this.timeCD[owner] = CD.time;
    this.event("time", a.f.x, 0, owner);
  }
  step(input: Input) {
    if (this.done) throw Error("Duel finished");
    this.events = [];
    const hurt = this.history.at(-24);
    if (hurt?.events.some((e) => e.type === "hurt")) {
      const gap = (m: Moments) => Math.abs(m.units[1].x - m.units[0].x);
      const retreated =
        gap(this.history.at(-1)!) - gap(hurt) > 1.25 &&
        this.history
          .slice(-12)
          .some((m) => m.units[1].dash || /run/.test(m.units[1].pose));
      this.retreats.push((this.t - 24) * (retreated ? 1 : -1));
    }
    this.observed = this.observed.filter((t) => this.t - t < 120);
    const ai = this.past && !this.frozen[0] ? this.decide() : neutral();
    if (input.time) this.cast(1);
    if (ai.time) this.cast(0);
    if(this.past&&!this.classic){
      const enemy=this.fighters[0],seen=this.history.at(-8)?.units[1]??this.fighters[1].f
      const gap=seen.z-enemy.f.z
      if(!enemy.pending&&Math.abs(gap)>.16)ai.depth=Math.sign(gap)
      if(Math.abs(gap)>(ai.skill?swingDepth.ultimate-.3:enemy.hero?boltDepth-.2:swingDepth.sword-.25)){ai.hit=false;ai.skill=false;if(!enemy.hero)ai.launch=ai.heavy=false}
    }
    const advance = (i: number, cmd: Input) => {
      const a = this.fighters[i];
      if (this.frozen[i] > 0)
        return (a.f = { ...a.f, hit: 0, parry: false, guard: false });
      const prev = a.f;
      const f = this.move(i, cmd);
      f.escape = a.escape || a.safe > 0;
      if (
        a.hero !== 2 &&
        !f.y &&
        !f.down &&
        !f.stun &&
        !f.parry &&
        (cmd.move || cmd.depth || f.dash)
      ) {
        const dx = f.x - prev.x;
        const dz=f.z-prev.z,dist=Math.hypot(dx,dz)
        if (dist > 0.001) {
          const start = prev.travelDir ? (prev.stride ?? 0) : 0;
          const dir = Math.sign(dx) * f.dir||1;
          if(dz&&!f.air&&!a.pending&&a.lock<=0)f.yaw=Math.atan2(dx,dz)
          const cycle = start + (dir * dist) / (f.dash || f.sprint ? 3.64 : 2.32);
          f.stride = cycle - Math.floor(cycle);
          f.travelDir = dir;
          if (Math.floor(start * 2) !== Math.floor(cycle * 2) && !f.dash)
            this.event("step", f.x, 0, i);
        }
      }
      return f;
    };
    const past = advance(0, ai),
      now = advance(1, input);
    past.wind = this.fighters[0].pending||this.fighters[0].airTicks;
    now.wind = this.fighters[1].pending||this.fighters[1].airTicks;
    if (now.hit) this.observed.push(this.t);
    this.frames.push(now);
    if (past.hit === 2 && now.hit === 2 &&Math.abs(past.z-now.z)<=1.95&& Math.abs(past.x - now.x) < 4.05) {
      this.event("clash", (past.x + now.x) / 2);
      this.push(this.fighters[0], -past.dir, 0.34, 18);
      this.push(this.fighters[1], -now.dir, 0.34, 18);
    } else {
      this.attack(0);
      this.attack(1);
    }
    this.meteors = this.meteors
      .map((m) => ({ ...m, ticks: m.ticks - 1 }))
      .filter((m) => {
        if (m.ticks <= 0) this.attack(m.owner, m.frame);
        return m.ticks > 0;
      });
    let assist: Frame | undefined;
    // The boss summons its echo partner only after losing a third of its health.
    const assistReady =
      !this.boss || this.enemyHP <= this.maxEnemy * BOSS.assistAt;
    if (this.boss && assistReady && !this.assistCalled) {
      this.assistCalled = true;
      this.event("summon", this.fighters[0].f.x, 0, 0);
    }
    if (this.partner?.strikes.length && assistReady) {
      const cycle = this.assistClock % 210,
        index = Math.floor(this.assistClock / 210);
      if (cycle >= 153) {
        const original =
          this.partner.strikes[index % this.partner.strikes.length];
        assist = {
          ...original,
          wind: 209 - cycle,
          hit: 0,
          phase: original.phase * Math.min(1, (cycle - 153) / 56),
        };
        if (cycle === 209 && !this.frozen[0]) {
          assist.hit = original.hit;
          this.attack(0, assist, this.partner.hero);
        }
      }
      if (!this.frozen[0]) this.assistClock++;
    }
    this.shots = this.shots.filter((b) => {
      if (this.frozen[b.owner]) return true;
      b.x += b.dir * (b.speed??(b.owner === 0 && !this.past ? 0.115 : 0.195));b.y-=b.fall??0;
      const foe = b.owner ? past : now;
      if (
        Math.abs(foe.z-(b.z??0))<=boltDepth&&Math.abs(foe.x - b.x) < shotWidth &&
        Math.abs(this.reachY(1 - b.owner) + CHEST - b.y) < shotHeight
      )
        return this.contact(
          b.owner,
          b.fall?26:b.finisher ? 27 : b.reflected ? 23 : BOLT.damage,
          b.dir,
          b,
        );
      if(b.y<=.04){this.event("splash",b.x,b.z??0,b.owner);return false}
      return --b.life > 0 && Math.abs(b.x) < 8.6;
    });
    if (
      this.round === ROUNDS - 1 &&
      !this.phaseTwo &&
      this.enemyHP > 0 &&
      this.enemyHP <= this.maxEnemy * BOSS.awakenAt
    ) {
      this.phaseTwo = true;
      this.event("awaken", past.x, 0, 0);
      this.fighters[0].skill = 0;
      this.fighters[0].dash = 0;
    }
    if (input.skip) this.enemyHP = 0;
    this.fighters.forEach((a, i) => {
      a.f.gauge = a.escape
        ? 1
        : a.safe > 0
          ? Math.min(1, a.safe / JUGGLE.escapeInv)
          : Math.min(1, a.gauge / this.gaugeLimit(i));
    });
    if (this.t - this.lastHit > 63) this.combo = 0;
    const [enemy, me] = this.fighters;
    const m: Moments = {
      units: [past, now],
      assist,
      phaseTwo: this.phaseTwo,
      // Rewind echoes: where each side would land if it rewound now (shown only when ready).
      ghosts: [0, 1].map((i) =>
        (i || this.past) && this.timeCD[i] <= 0 ? (this.history.at(1 - REWIND)?.units[i] ?? null) : null,
      ),
      spent: this.timeCD.map((c) => c > 0),
      timeCD: this.timeCD[1],
      frozen: this.frozen.slice(),
      shots: this.shots.map((b) => ({ ...b })),
      meteors: this.meteors,
      events: this.events,
      hp: this.hp,
      enemyHP: this.enemyHP,
      skill: me.skill,
      dash: me.dash,
      launchCD: me.launchCD,
      heavyCD: me.heavyCD,
      wind: enemy.pending||enemy.airTicks,
      bonus: me.bonus,
      dodges: this.dodges,
      parryCD: me.parryCD,
      attackCD: me.cd,
      attackTotal: me.attackTotal,
      queued: me.buffered,
      parries: this.parries,
      combo: this.combo,
      sync: this.sync,
    };
    for (const i of [0, 1]) {
      if (this.frozen[i]) this.frozen[i]--;
      if (this.timeCD[i] > 0) this.timeCD[i]--;
      if (this.legacyDelay?.[i]) this.legacyDelay[i]--;
    }
    this.history.push(m);
    this.t++;
    return m;
  }
}
