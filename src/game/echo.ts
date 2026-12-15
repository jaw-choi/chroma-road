/** One tick is shared by recording, live play, playback and rewind. */
export const FPS = 60,
  LENGTH = 20 * FPS;
export const colors = [
  "#51f8ff",
  "#c5a1ff",
  "#ffbb59",
  "#67ffac",
  "#ff83ac",
  "#80acff",
  "#e8ec74",
  "#ffa283",
  "#b4ffee",
];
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
};
export type Tape = { hero: number; frames: Frame[] };
export type Enemy = {
  id: number;
  uid: number;
  x: number;
  dir: number;
  hp: number;
  max: number;
  boss: boolean;
  wind: number;
  wait: number;
  stun: number;
  run: boolean;
  live: number;
  echo: number;
  sync: number;
};
export type Shot = {
  x: number;
  dir: number;
  owner: number;
  life: number;
  seen: number[];
};
export type Event = { type: string; x: number; n: number; owner: number };
export type Stats = {
  kills: number;
  sync: number;
  seals: number;
  assists: number;
  boss: boolean;
};
export type Moments = {
  rift: { x: number; left: number } | null;
  units: Frame[];
  enemies: Enemy[];
  shots: Shot[];
  events: Event[];
  hp: number;
  mask: number;
  stats: Stats;
  skill: number;
  dash: number;
};
export const limits = [155, 115];
export const gates = [-4.8, 4.8];
export const gateAt = (t: number) =>
  t >= 120 && t < 1200 && (t - 120) % 360 < 270
    ? Math.floor((t - 120) / 360)
    : -1;
export const target = (round: number) => (round === 0 ? 1 : 2);
export const clamp = (x: number) => Math.max(-7.6, Math.min(7.6, x));
export const empty = (): Frame => ({
  x: 0,
  y: 0,
  dir: 1,
  pose: "idle",
  phase: 0,
  hit: 0,
  dash: false,
});
export class Loop {
  t = 0;
  hero: number;
  region: number;
  tapes: Tape[];
  round: number;
  hp: number;
  frames: Frame[] = [];
  history: Moments[] = [];
  mobs: Enemy[] = [];
  shots: Shot[] = [];
  events: Event[] = [];
  stats: Stats = { kills: 0, sync: 0, seals: 0, assists: 0, boss: false };
  vy = 0;
  cd = 0;
  skill = 0;
  dash = 0;
  inv = 0;
  swings = 0;
  serial = 0;
  mask = 0;
  echoMask = 0;
  pending = 0;
  lock = 0;
  speed = 1;
  special = false;
  rift: Moments["rift"] = null;
  bossRound: boolean;
  constructor(hero: number, region: number, tapes: Tape[]) {
    this.hero = hero;
    this.region = region;
    this.tapes = tapes;
    this.round = tapes.length;
    this.hp = limits[hero];
    this.bossRound = this.round === 9;
  }
  get won() {
    return (
      this.t === LENGTH &&
      this.hp > 0 &&
      this.stats.seals >= target(this.round) &&
      (!this.bossRound || this.stats.boss)
    );
  }
  event(type: string, x: number, n = 0, owner = -1) {
    this.events.push({ type, x, n, owner });
  }
  move(input: Input) {
    const f = { ...(this.frames.at(-1) ?? empty()) };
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
      this.inv = 27;
      this.pending = this.lock = 0;
      f.dir = input.move || f.dir;
      this.event("dash", f.x);
    }
    f.dash = this.dash >= 87;
    if (f.dash) {
      f.x = clamp(f.x + f.dir * 0.28);
      pose(this.hero ? "witch_run" : "run");
    } else {
      f.x = clamp(f.x + input.move * (this.pending ? 0.062 : 0.098));
      if (this.lock <= 0 && input.move) f.dir = input.move;
      const special = input.skill && this.skill <= 0;
      if (!this.pending && (special || (input.hit && this.cd <= 0))) {
        const enemy = this.mobs
          .filter((e) => e.hp > 0)
          .sort((a, b) => Math.abs(f.x - a.x) - Math.abs(f.x - b.x))[0];
        if (enemy) f.dir = enemy.x < f.x ? -1 : 1;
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
  spawn(boss = false) {
    const k = this.serial++,
      r = this.round;
    const id = boss
      ? [5, 7, 9][this.region]
      : 2 +
        ((k + this.region * 2 + r) %
          Math.min(8, 2 + this.region * 2 + Math.floor(r / 2)));
    const hp = boss
      ? 1250 + this.region * 340
      : Math.round(
          (44 + r * 11 + this.region * 13) * (id === 4 || id === 6 ? 0.8 : 1),
        );
    const dir = k % 2 ? 1 : -1;
    this.mobs.push({
      id,
      uid: k,
      x: -7.55 * dir,
      dir,
      hp,
      max: hp,
      boss,
      wind: 0,
      wait: 42,
      stun: 0,
      run: true,
      live: -99,
      echo: -99,
      sync: -99,
    });
    this.event(boss ? "boss" : "spawn", -7.55 * dir);
  }
  hurt(x: number, n: number) {
    if (this.inv > 0 || this.hp <= 0) return;
    this.hp = Math.max(0, this.hp - n);
    this.inv = 49;
    this.event("hurt", x, n);
  }
  strike(e: Enemy, owner: number, base: number) {
    if (e.hp <= 0) return;
    const live = owner === this.round;
    if (live) e.live = this.t;
    else e.echo = this.t;
    const sync = Math.abs(e.live - e.echo) <= 14 && this.t - e.sync >= 22;
    if (sync) {
      this.stats.sync++;
      e.sync = this.t;
      this.event("sync", e.x);
    }
    const n = Math.round(
      base * (live ? 1 : this.bossRound ? 0.65 : 0.48) + (sync ? 39 : 0),
    );
    e.hp -= n;
    this.event("damage", e.x, n, owner);
    if (e.hp <= 0) {
      this.stats.kills++;
      if (e.boss) this.stats.boss = true;
      this.event("death", e.x);
    }
  }
  act(f: Frame, owner: number, hero: number) {
    if (!f.hit) return;
    if (f.hit === 2) {
      this.event(hero ? "ice" : "blaze", f.x, 0, owner);
      for (const e of this.mobs)
        if (Math.abs(e.x - f.x) < 4.6) {
          this.strike(e, owner, hero ? 60 : 79);
          if (!e.boss && owner === this.round) {
            e.stun = hero ? 90 : 20;
            e.wind = 0;
          }
        }
    } else if (hero)
      this.shots.push({ owner, x: f.x, dir: f.dir, life: 45, seen: [] });
    else {
      this.event("slash", f.x + f.dir * 1.1, f.dir, owner);
      for (const e of this.mobs) {
        const dx = (e.x - f.x) * f.dir;
        if (dx >= -0.6 && dx < 2.9 && f.y < 1.5) this.strike(e, owner, 32);
      }
    }
  }
  seals(units: Frame[]) {
    const window = gateAt(this.t);
    if (window < 0) {
      this.mask = this.echoMask = 0;
      return;
    }
    if (!this.round) this.mask |= window % 2 ? 1 : 2;
    if (this.mask === 3) return;
    for (let i = 0; i < 2; i++) {
      const bit = 1 << i;
      if (this.mask & bit) continue;
      const who = units.findIndex(
        (f) => Math.abs(f.x - gates[i]) < 1.18 && f.y < 0.85,
      );
      if (who < 0) continue;
      this.mask |= bit;
      if (who < this.round) this.echoMask |= bit;
      this.event("gate", gates[i], 0, who);
    }
    if (this.mask === 3) {
      this.stats.seals++;
      if (this.echoMask) this.stats.assists++;
      this.hp = Math.min(limits[this.hero], this.hp + 15);
      this.event("seal", 0, this.echoMask);
      for (const e of this.mobs) this.strike(e, this.round, 32);
    }
  }
  enemy(e: Enemy, p: Frame) {
    const dx = p.x - e.x,
      dist = Math.abs(dx),
      ranged = !e.boss && (e.id === 4 || e.id === 6),
      reach = e.boss ? 2.5 : ranged ? 5.8 : 1.35;
    e.run = false;
    e.wait--;
    if (e.stun-- > 0) return;
    if (e.wind > 0) {
      if (--e.wind === 0) {
        if (ranged || e.boss)
          for (const dir of e.boss ? [-1, 1] : [e.dir])
            this.shots.push({ x: e.x, dir, owner: -1, life: 185, seen: [] });
        if (!ranged && dist < reach + 0.42 && dx * e.dir > -0.55 && p.y < 1.15)
          this.hurt(p.x, e.boss ? 25 : 11 + this.region * 3);
        this.event("swing", e.x + e.dir);
        e.wait = e.boss ? 55 : 85;
      }
    } else {
      e.dir = Math.sign(dx) || e.dir;
      if (dist > reach && e.wait < 65) {
        e.run = true;
        e.x = clamp(
          e.x + (e.dir * (1.8 + this.region * 0.27 + (e.id % 3) * 0.24)) / FPS,
        );
      } else if (e.wait <= 0) e.wind = e.boss ? 64 : 52;
    }
  }
  step(input: Input) {
    if (this.t >= LENGTH || this.hp <= 0) throw Error("Loop already finished");
    this.events = [];
    if (this.t === 0 && this.bossRound) this.spawn(true);
    const interval = 136 - this.round * 8 - this.region * 10;
    if (
      this.t % interval === 0 &&
      this.mobs.length < 7 &&
      (!this.bossRound || this.t > 0)
    )
      this.spawn();
    const player = this.move(input),
      units = [...this.tapes.map((a) => a.frames[this.t]), player];
    this.seals(units);
    // Lock the warning to a past position. Each successful jump buys a counterattack.
    if (this.round >= 2 && this.t % 210 === 60) {
      this.rift = { x: player.x, left: 72 };
      this.event("warn", player.x);
    }
    if (this.rift && --this.rift.left <= 0) {
      const dx = Math.abs(player.x - this.rift.x);
      this.event("rift", this.rift.x);
      if (dx < 1.6 && player.y < 1.05 && !player.dash)
        this.hurt(player.x, 36 + this.region * 3);
      else if (dx < 1.6) {
        this.event("counter", player.x);
        for (const e of this.mobs)
          this.strike(e, this.round, e.boss ? 115 : 50);
      }
      this.rift = null;
    }
    units.forEach((f, i) => this.act(f, i, this.tapes[i]?.hero ?? this.hero));
    this.mobs = this.mobs.filter((e) => e.hp > 0);
    for (const e of this.mobs) this.enemy(e, player);
    this.shots = this.shots.filter((b) => {
      b.x += b.dir * (b.owner < 0 ? 0.09 : 0.2);
      if (b.owner < 0) {
        if (Math.abs(b.x - player.x) < 0.5 && player.y < 1.15) {
          this.hurt(player.x, 12 + this.region * 3);
          return false;
        }
      } else
        for (const e of this.mobs)
          if (!b.seen.includes(e.uid) && Math.abs(e.x - b.x) < 0.62) {
            b.seen.push(e.uid);
            this.strike(e, b.owner, 23);
          }
      return --b.life > 0 && Math.abs(b.x) < 8.8;
    });
    this.mobs = this.mobs.filter((e) => e.hp > 0);
    const m: Moments = {
      rift: this.rift ? { ...this.rift } : null,
      units,
      enemies: this.mobs.map((e) => ({ ...e })),
      shots: this.shots.map((b) => ({ ...b, seen: [] })),
      events: this.events,
      hp: this.hp,
      mask: this.mask,
      stats: { ...this.stats },
      skill: this.skill,
      dash: this.dash,
    };
    this.history.push(m);
    this.t++;
    return m;
  }
}
