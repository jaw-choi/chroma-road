import {
  learn,
  analyze,
  preference,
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
export const powers = ["되감기", "잔상", "시간 정지"];
export const details = [
  "2초 전의 위치와 체력으로 복귀",
  "직전 공격을 0.4초 뒤 다시 발동",
  "상대와 상대 탄환을 0.7초간 정지",
];
export const limits = [270, 225, 260];
export const CD = { q: [20, 23, 46], parry: 54, dash: 99, skill: 360 };
export const DOWN = FPS;
const strikes = [
  [
    { clip: "sword_a", impact: 0.267 },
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
  parry?: boolean;
  time?: boolean;
};
export type Frame = {
  z:number; yaw?:number; air?:"slam"|"dive"; sprint?: boolean;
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
export type Event = { type: string; x: number; n: number; owner: number };
export type Moments = {
  units: Frame[];
  assist?: Frame;
  phaseTwo: boolean;
  spent: boolean[];
  frozen: number[];
  ghosts: (Frame | null)[];
  shots: Shot[];
  events: Event[];
  hp: number;
  enemyHP: number;
  skill: number;
  dash: number;
  wind: number;
  bonus: number;
  dodges: number;
  parryCD: number;
  attackCD: number;
  attackTotal: number;
  queued: number;
  parries: number;
  combo: number;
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
  airTicks=0; usedAir=false; dashZ=0; dashX=0;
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
export function zone(f: Frame, hero: number): Zone {
  if(f.air==="slam")return {left:f.x-slamReach,right:f.x+slamReach,low:0,high:2.25,z:f.z,half:slamDepth};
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
  events: Event[] = [];
  fighters: Fighter[];
  samples: Sample[] = [];
  parries = 0;
  dodges = 0;
  combo = 0;
  lastHit = -100;
  classic=false;
  ability = 0;
  spent = [false, false];
  frozen = [0, 0];
  // Timing compatibility only while reconstructing pre-removal archives.
  legacyDelay?: number[];
  copies: (Frame | null)[] = [null, null];
  echoDelay = [0, 0];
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
  private note(owner: number, move: Move, input: Input) {
    const a = this.fighters[owner],
      dx = this.fighters[1 - owner].f.x - a.f.x;
    a.last = move;
    if (owner === 1)
      this.samples.push({
        move,
        chain: move === "attack" ? a.chain : undefined,
        distance: Math.abs(dx),
        tick: this.t,
        travel: input.move * Math.sign(dx),
      });
  }
  // Choose only from previously visible positions and completed input samples.
  private decide(): Input {
    const s = this.past!.style,
      a = this.fighters[0],
      f = a.f,
      cmd = neutral();
    if (!this.spent[0] && this.t > 125) {
      const power = this.abilities[0],
        past = this.history.at(-120)!;
      cmd.time =
        power === 0
          ? past.enemyHP - this.enemyHP >= 30
          : power === 1
            ? !!this.history.at(-2)?.units[0].hit
            : Math.abs(f.x - this.fighters[1].f.x) < 4.1;
      if (cmd.time) return cmd;
    }
    if (a.down > 0 || a.stun > 0 || a.window > 0 || a.dash >= 87) return cmd;
    const lag = this.phaseTwo ? 4 : Math.max(5, 11 - this.region * 2);
    const seen =
      this.history.at(-lag)?.units[1] ??
      this.history[0]?.units[1] ??
      this.fighters[1].f;
    if (seen.down > 10)
      return {
        ...cmd,
        move: Math.abs(seen.x - f.x) > 3 ? Math.sign(seen.x - f.x) : 0,
      };
    const dx = seen.x - f.x,
      d = Math.abs(dx),
      toward = Math.sign(dx) || f.dir;
    const weight = (k: Move) => preference(s, a.last, d, k);
    const reach = a.hero
      ? Math.min(8.8, Math.max(3.4, s.spacing))
      : Math.min(2.13, Math.max(1.1, s.spacing));
    // Commit to a defence using the previous win's timing before seeing the follow-up.
    const memory = this.past?.memory;
    const cue = this.samples
      .slice()
      .reverse()
      .find((s) => s.tick <= this.t - lag);
    if (memory && cue && cue.tick > this.lastCue) {
      this.lastCue = cue.tick;
      const kind = cue.chain === 2 ? 0 : cue.move === "dash" ? 1 : -1;
      if (
        kind >= 0 &&
        memory[kind].trained &&
        a.parryCD <= 16 &&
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
          Math.min(
            0.7,
            0.17 + pressure + 0.14 * weight("parry") + 0.005 * this.round,
          ) &&
        a.parryCD <= 0
      ) {
        cmd.parry = true;
        return cmd;
      }
      if (this.random() < 0.18 * weight("dash") + 0.1 && a.dash <= 0) {
        cmd.dash = true;
        cmd.move = Math.abs(f.x) > 5.5 ? toward : -toward;
        return cmd;
      }
      if (incoming && !f.y && this.random() < 0.26 * weight("jump"))
        cmd.jump = true;
    }
    if (this.t >= this.think) {
      this.think = this.t + 8 + Math.floor(this.random() * 10);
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
        this.random() < 0.12 * weight("dash") + 0.03
      ) {
        cmd.dash = true;
        this.direction = toward;
      }
      if (!f.y && this.random() < 0.045 * weight("jump")) cmd.jump = true;
    }
    cmd.move = this.direction;
    if (!a.pending && a.cd <= 0 && this.t >= this.nextAttack && !cmd.dash) {
      const close = d < (a.hero ? 10.5 : 2.65);
      const cast =
        d < 3.9 &&
        a.skill <= 0 &&
        this.random() < Math.min(0.85, 0.21 + 0.29 * weight("skill"));
      if (cast || close) {
        if (memory?.[3].trained && this.t > this.baitUntil + 70) {
          this.baitUntil = this.t + 17;
          this.event("bait", f.x, 0, 0);
          return neutral();
        }
        cmd.skill = cast;
        cmd.hit = !cast;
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
      travelDir: 0,sprint:false,yaw:undefined as number|undefined,air:undefined as Frame["air"],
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
    if (a.down > 0) {
      const elapsed = DOWN - a.down + 1;
      a.down--;
      f.down = a.down;
      f.stun = 0;
      const u = Math.min(1, elapsed / 34);
      f.y = (1 - u) * a.launchY + 7.6 * u * (1 - u);
      if (elapsed === 34) this.event("land", f.x, 0, owner);
      if (a.down > 0) {
        f.pose = hero === 2 ? "peru_death" : "death";
        f.phase =
          Math.min(1, elapsed / 32, a.down / 12) * (hero === 2 ? 1.34 : 1.57);
        return f;
      }
      f.pose = hero === 2 ? "peru_idle" : "idle";
      f.phase = 0;
    }
    if (a.chainUntil < this.t) a.chain = 0;
    if (a.bufferUntil < this.t) a.buffered = 0;
    if(!f.y&&!a.airTicks)a.usedAir=false;
    if (input.jump && !f.y && a.dash < 86 && !f.stun && a.window <= 0) {
      a.vy = 9;
      this.note(owner, "jump", input);
      this.event("jump", f.x, 0, owner);
    }
    if(!this.classic && hero!==2 && (f.y>0||a.vy>0) && input.hit&&!a.usedAir&&!a.airTicks&&!a.pending&&a.cd<=0&&!a.stun&&a.window<=0&&a.dash<87&&!input.dash&&!input.parry){
      a.usedAir=true;a.airTicks=hero?7:Math.ceil(Math.max(.62,f.y)/.215)+6
      a.chain=a.buffered=a.lock=0; a.attackTotal=a.cd=a.airTicks+(hero?15:18)
      a.launchY=Math.max(.62,f.y);f.dir=face;this.note(owner,"attack",input)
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
    if (input.parry && a.parryCD <= 0 && a.dash < 87) {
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
    if (input.dash && a.dash <= 0) {
      a.dash = CD.dash;
      a.chain = a.buffered = 0;
      a.inv = 19;
      a.pending = a.lock = 0;
      f.dir = input.move || face;
      const dz=input.depth??0,dx=input.move||(!dz?face:0),length=Math.hypot(dx,dz)
      a.dashZ=dz/length;a.dashX=dx/length
      this.note(owner, "dash", input);
      this.event("dash", f.x, 0, owner);
    }
    f.dash = a.dash >= 87;
    f.guard = a.inv > 0;
    if (f.dash) {
      f.x = clamp(f.x + a.dashX * 0.28);f.z=boundZ(f.z+a.dashZ*.28);
      pose(hero ? "witch_run" : "run");
      return f;
    }
    const dz=input.depth??0
    // Double-tapped ← / → keeps a run going while the key is held.
    f.sprint=!!(input.sprint&&input.move&&!a.pending&&a.lock<=0)
    const speed=(a.pending?.062:f.sprint?SPRINT_SPEED:.098)/Math.max(1,Math.hypot(input.move,dz))
    f.x=clamp(f.x+input.move*speed);f.z=boundZ(f.z+dz*speed)

    if (a.lock <= 0) f.dir = input.move || face;
    const special = input.skill && a.skill <= 0;
    // Reserve up to the remaining two hits, including taps made during hit stop.
    if (input.hit && (a.chain < 3 || a.cd <= 8)) {
      a.buffered = Math.min(Math.max(1, 3 - a.chain), a.buffered + 1);
      a.bufferUntil = this.t + 48;
    }
    if (a.pending <= 0 && (special || (a.buffered > 0 && a.cd <= 0))) {
      f.dir = face;
      a.special = special;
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
    a.chain = a.buffered = a.airTicks = 0;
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
  private contact(
    owner: number,
    base: number,
    dir: number,
    shot?: Shot,
    finisher = false,
  ) {
    const source = this.fighters[owner],
      def = this.fighters[1 - owner],
      f = def.f;
    if (f.down > 0) return false;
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
      if (!source.down)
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
    const n = Math.round(base * (owner ? 1 : this.power) * (boosted ? 1.8 : 1));
    source.bonus = 0;
    const launch = finisher || !!shot?.finisher;
    const heavy = launch || base >= 35 || boosted || !!shot?.reflected;
    if (!heavy && def.pending > 0) def.vx = dir * (shot ? 0.085 : 0.135);
    else
      this.push(def, dir, heavy ? 0.31 : shot ? 0.085 : 0.135, heavy ? 13 : 6);
    if (launch) {
      def.launchY = f.y;
      def.down = f.down = DOWN;
      def.stun = f.stun = def.vy = def.inv = def.dash = 0;
      def.vx = dir * 0.36;
      f.pose = def.hero === 2 ? "peru_death" : "death";
      f.phase = 0;
      this.event("launch", f.x, 0, owner);
    }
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
    return false;
  }
  private attack(
    owner: number,
    echo?: Frame,
    hero = this.fighters[owner].hero,
  ) {
    const f = echo ?? this.fighters[owner].f,
      target = this.fighters[1 - owner].f;
    if (!f.hit) return;
    const dx = (target.x - f.x) * f.dir,
      inRange = contains(zone(f, hero), target);
    if(f.air==="slam"){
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
    const a = this.fighters[owner],
      kind = this.abilities[owner];
    if (this.spent[owner] || this.frozen[owner] > 0 || a.down || a.stun) return;
    if (kind === 0) {
      const back = this.history.at(-120);
      if (!back) return;
      if (owner) this.hp = back.hp;
      else this.enemyHP = back.enemyHP;
      a.f = { ...a.f, x: back.units[owner].x,z:back.units[owner].z, y: back.units[owner].y };
      a.airTicks=a.vx = a.vy = a.pending = a.lock = a.buffered = a.chain = 0;
    } else if (kind === 1) {
      const strike = this.history
        .slice()
        .reverse()
        .find((m) => m.units[owner].hit);
      if (!strike) return;
      this.copies[owner] = { ...strike.units[owner] };
      this.echoDelay[owner] = 24;
    } else if (kind === 2) this.frozen[1 - owner] = 42;
    else if (this.legacyDelay) this.legacyDelay[owner] = 300;
    else return;
    this.spent[owner] = true;
    this.event("time", a.f.x, kind, owner);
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
      if(Math.abs(gap)>(ai.skill?swingDepth.ultimate-.3:enemy.hero?boltDepth-.2:swingDepth.sword-.25)){ai.hit=false;ai.skill=false}
    }
    const advance = (i: number, cmd: Input) => {
      const a = this.fighters[i];
      if (this.frozen[i] > 0)
        return (a.f = { ...a.f, hit: 0, parry: false, guard: false });
      const prev = a.f;
      const f = this.move(i, cmd);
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
    for (const i of [0, 1]) {
      if (!this.frozen[i] && this.copies[i] && --this.echoDelay[i] === 0) {
        this.attack(i, this.copies[i]!);
        this.copies[i] = null;
      }
    }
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
        Math.abs(foe.y + CHEST - b.y) < shotHeight
      )
        return this.contact(
          b.owner,
          b.fall?26:b.finisher ? 27 : b.reflected ? 23 : 15,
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
    if (this.t - this.lastHit > 63) this.combo = 0;
    const [enemy, me] = this.fighters;
    const m: Moments = {
      units: [past, now],
      assist,
      phaseTwo: this.phaseTwo,
      ghosts: this.copies.slice(),
      spent: this.spent.slice(),
      frozen: this.frozen.slice(),
      shots: this.shots.map((b) => ({ ...b })),
      events: this.events,
      hp: this.hp,
      enemyHP: this.enemyHP,
      skill: me.skill,
      dash: me.dash,
      wind: enemy.pending||enemy.airTicks,
      bonus: me.bonus,
      dodges: this.dodges,
      parryCD: me.parryCD,
      attackCD: me.cd,
      attackTotal: me.attackTotal,
      queued: me.buffered,
      parries: this.parries,
      combo: this.combo,
    };
    for (const i of [0, 1]) {
      if (this.frozen[i]) this.frozen[i]--;
      if (this.legacyDelay?.[i]) this.legacyDelay[i]--;
    }
    this.history.push(m);
    this.t++;
    return m;
  }
}
