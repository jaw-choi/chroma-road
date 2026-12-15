export const FPS = 60,
  LENGTH = 20 * FPS,
  ROUNDS = 30;
export const limits = [150, 120, 185];
export type Input = {
  move: number;
  jump: boolean;
  dash: boolean;
  hit: boolean;
  skill: boolean;
};
export type Frame = {
  x: number;
  y: number;
  dir: number;
  pose: string;
  phase: number;
  hit: 0 | 1 | 2;
  dash: boolean;
  guard: boolean;
};
export type Tape = {
  hero: number;
  frames: Frame[];
  start: number;
  opponentStart: number;
};
export type Shot = {
  x: number;
  y: number;
  dir: number;
  owner: number;
  life: number;
};
export type Event = { type: string; x: number; n: number; owner: number };
export type Moments = {
  units: Frame[];
  shots: Shot[];
  events: Event[];
  hp: number;
  enemyHP: number;
  skill: number;
  dash: number;
  wind: number;
  bonus: number;
  dodges: number;
};
const clamp = (x: number) => Math.max(-7.5, Math.min(7.5, x));
const idle = (x: number): Frame => ({
  x,
  y: 0,
  dir: -Math.sign(x),
  pose: "idle",
  phase: 0,
  hit: 0,
  dash: false,
  guard: false,
});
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
  vy = 0;
  cd = 0;
  skill = 0;
  dash = 0;
  inv = 0;
  swings = 0;
  pending = 0;
  lock = 0;
  speed = 1;
  special = false;
  wind = 0;
  wait = 12;
  bonus = 0;
  dodges = 0;
  lastEvade = -100;
  constructor(hero: number, round: number, past?: Tape) {
    if ((round === 0) !== !past || (past && !past.frames.length))
      throw Error("Invalid duel history");
    this.hero = hero;
    this.round = round;
    this.region = Math.floor(round / 10);
    this.past = past;
    this.start = past?.opponentStart ?? -4.8;
    this.opponentStart = past?.start ?? 4.8;
    this.enemyHero = past?.hero ?? 2;
    this.hp = limits[hero];
    this.maxEnemy = this.enemyHP = Math.round(
      limits[this.enemyHero] * (1 + round * 0.012),
    );
  }
  get power() {
    return 1 + this.round * 0.018;
  }
  get done() {
    return this.t === LENGTH || this.hp <= 0 || this.enemyHP <= 0;
  }
  get won() {
    return this.hp > 0 && this.enemyHP <= 0;
  }
  record(): Tape {
    if (!this.won) throw Error("Only wins become opponents");
    return {
      hero: this.hero,
      frames: this.frames,
      start: this.start,
      opponentStart: this.opponentStart,
    };
  }
  event(type: string, x: number, n = 0, owner = 1) {
    this.events.push({ type, x, n, owner });
  }
  // Retrace to the recorded spawn between repeats. No new attacks during the return.
  at(t: number): Frame {
    const a = this.past!.frames,
      i = t % (a.length + 36);
    if (i < a.length) return a[i];
    const last = a[a.length - 1];
    return {
      ...idle(this.opponentStart),
      x: last.x + ((this.opponentStart - last.x) * (i - a.length + 1)) / 36,
      pose: this.enemyHero ? "witch_run" : "run",
      phase: (i - a.length) / FPS,
      dir: Math.sign(this.opponentStart - last.x) || last.dir,
    };
  }
  monster() {
    const f = {
      ...(this.history.at(-1)?.units[0] ?? idle(this.opponentStart)),
    };
    const dx = (this.frames.at(-1)?.x ?? this.start) - f.x;
    f.hit = 0;
    this.wait--;
    if (this.wind > 0) {
      f.pose = "peru_attack";
      f.phase = Math.max(0, 0.3 - --this.wind / FPS);
      if (!this.wind) {
        f.hit = 1;
        this.wait = 48;
      }
    } else {
      f.dir = Math.sign(dx) || f.dir;
      if (Math.abs(dx) > 1.6 && f.x > this.opponentStart - 0.85) {
        f.x += f.dir * 0.065;
        f.pose = "peru_run";
      } else {
        f.pose = "peru_idle";
        if (this.wait <= 0) this.wind = 42;
      }
      f.phase = this.t / FPS;
    }
    return f;
  }
  move(input: Input, rival: Frame) {
    const f = { ...(this.frames.at(-1) ?? idle(this.start)) };
    f.hit = 0;
    this.cd--;
    this.dash--;
    this.skill--;
    this.inv--;
    this.lock--;
    const pose = (name: string) => {
      f.phase = f.pose === name ? f.phase + 1 / FPS : 0;
      f.pose = name;
    };
    if (input.jump && !f.y && this.dash < 86) {
      this.vy = 9;
      this.event("jump", f.x);
    }
    this.vy -= 22 / FPS;
    f.y = Math.max(0, f.y + this.vy / FPS);
    if (!f.y) this.vy = 0;
    if (input.dash && this.dash <= 0) {
      this.dash = 99;
      this.inv = 19;
      this.pending = this.lock = 0;
      f.dir = input.move || f.dir;
      this.event("dash", f.x);
    }
    f.dash = this.dash >= 87;
    f.guard = this.inv > 0;
    if (f.dash) {
      f.x = clamp(f.x + f.dir * 0.28);
      pose(this.hero ? "witch_run" : "run");
    } else {
      f.x = clamp(f.x + input.move * (this.pending ? 0.062 : 0.098));
      if (this.lock <= 0 && input.move) f.dir = input.move;
      const special = input.skill && this.skill <= 0;
      if (!this.pending && (special || (input.hit && this.cd <= 0))) {
        f.dir = rival.x < f.x ? -1 : 1;
        this.special = special;
        const alt = ++this.swings % 2 === 0;
        f.pose = special
          ? this.hero
            ? "witch_dark_punisher"
            : "swordsman_holy_blaze"
          : this.hero
            ? "witch_cast_a"
            : alt
              ? "sword_b"
              : "sword_a";
        f.phase = 0;
        this.speed = special ? 1.6 : 1.42;
        this.pending = Math.round(
          ((special
            ? this.hero
              ? 0.7
              : 0.633
            : this.hero
              ? 0.375
              : alt
                ? 0.3
                : 0.267) *
            FPS) /
            this.speed,
        );
        this.cd = this.lock = special ? 41 : this.hero ? 34 : 27;
        if (special) this.skill = 408;
      }
      if (this.lock > 0) f.phase += this.speed / FPS;
      else
        pose(
          f.y
            ? "jump_air"
            : input.move
              ? this.hero
                ? "witch_run"
                : "run"
              : this.hero
                ? "witch_idle_stand"
                : "idle",
        );
      if (this.pending > 0 && --this.pending === 0)
        f.hit = this.special ? 2 : 1;
    }
    this.frames.push(f);
    return f;
  }

  contact(target: Frame, owner: number, base: number) {
    if (target.guard) {
      if (owner === 0 && this.t - this.lastEvade > 20) {
        this.lastEvade = this.t;
        this.dodges++;
        this.bonus = 110;
        this.event("counter", target.x);
      }
      return;
    }
    if (owner === 0) {
      const n = Math.round(base * this.power);
      this.hp = Math.max(0, this.hp - n);
      this.event("hurt", target.x, n, 0);
    } else {
      const n = Math.round(base * (this.bonus > 0 ? 1.8 : 1));
      this.bonus = 0;
      this.enemyHP = Math.max(0, this.enemyHP - n);
      this.event("damage", target.x, n);
    }
  }
  attack(f: Frame, target: Frame, hero: number, owner: number) {
    if (!f.hit) return;
    const dx = (target.x - f.x) * f.dir,
      dy = Math.abs(f.y - target.y);
    if (hero === 2) {
      this.event("swing", f.x + f.dir, 0, owner);
      if (dx > -0.4 && dx < 2.3 && target.y < 1.12)
        this.contact(target, owner, 24);
      else if (dx >= 2.3)
        this.shots.push({ owner, x: f.x, y: 1, dir: f.dir, life: 82 });
    } else if (f.hit === 2) {
      this.event(hero ? "ice" : "blaze", f.x, 0, owner);
      if (Math.abs(dx) < 4.05 && target.y < 1.45)
        this.contact(target, owner, hero ? 37 : 43);
    } else if (hero === 1) {
      this.shots.push({ owner, x: f.x, y: f.y + 1, dir: f.dir, life: 62 });
      this.event("bolt", f.x, 0, owner);
    } else {
      this.event("slash", f.x + 1.18 * f.dir, f.dir, owner);
      if (dx >= -0.48 && dx < 2.72 && dy < 1.23)
        this.contact(target, owner, 19);
    }
  }
  step(input: Input) {
    if (this.done) throw Error("Duel finished");
    this.events = [];
    this.bonus = Math.max(0, this.bonus - 1);
    const past = this.past ? this.at(this.t) : this.monster(),
      now = this.move(input, past);
    this.attack(past, now, this.enemyHero, 0);
    this.attack(now, past, this.hero, 1);
    this.shots = this.shots.filter((b) => {
      b.x += b.dir * (b.owner === 0 && !this.past ? 0.115 : 0.195);
      const foe = b.owner ? past : now;
      if (Math.abs(foe.x - b.x) < 0.52 && Math.abs(foe.y + 0.92 - b.y) < 0.86) {
        this.contact(foe, b.owner, 15);
        return false;
      }
      return --b.life > 0 && Math.abs(b.x) < 8.6;
    });
    let wind = this.wind;
    if (this.past)
      for (let i = 1; i <= 24; i++)
        if (this.at(this.t + i).hit) {
          wind = i;
          break;
        }
    const m: Moments = {
      units: [past, now],
      shots: this.shots.map((b) => ({ ...b })),
      events: this.events,
      hp: this.hp,
      enemyHP: this.enemyHP,
      skill: this.skill,
      dash: this.dash,
      wind,
      bonus: this.bonus,
      dodges: this.dodges,
    };
    this.history.push(m);
    this.t++;
    return m;
  }
}
