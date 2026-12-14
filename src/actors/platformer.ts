import { MOVES, PLAYER } from "../data/balance";
import type { LaneGrid } from "../world/voxel";
import type { ScoreTile, TilePlatforms } from "../world/scoreTiles";

export interface PlatformerInput {
  /** -1 왼쪽, 0, 1 오른쪽 */
  move: number;
  /** 점프 키를 누르고 있는지 */
  jumpHeld: boolean;
  /** 이번 프레임에 점프 키를 새로 눌렀는지 */
  jumpPressed: boolean;
  /** 이번 프레임에 대시 키를 새로 눌렀는지 */
  dashPressed?: boolean;
}

const SKIN = 1e-4;
/** 벽에 붙었는지 볼 때 옆으로 더듬는 거리 (m) */
const WALL_PROBE = 0.05;

/**
 * 플레이어 몸(AABB)의 움직임. 물리 엔진 없이 축을 나눠 움직이고 격자에 부딪히면 칸 경계로 되돌린다.
 * 위치(x, y)는 발 가운데. 코요테 타임, 점프 버퍼, 키를 떼면 낮게 뛰는 가변 점프를 지원한다.
 * 공통 동작: 벽 미끄러지기와 벽 점프(맵 벽, 활성 파랑 기둥).
 * 색 동작(platforms.mechanics에 든 색만): 빨강 = 밟으면 튕김, 노랑 = 밟으면 대시 1회 충전, 파랑 = 기둥(옆이 막힘).
 */
export class PlatformerBody {
  vx = 0;
  vy = 0;
  grounded = false;
  facing = 1;
  /** 지금 밟고 있는 악보 타일(지면 위면 null) */
  standingOn: ScoreTile | null = null;
  /** 이번 갱신에서 새로 착지했는지 */
  justLanded = false;
  justJumped = false;
  /** 이번 갱신에서 새로 닿은 악보 타일(윗면 착지, 튕김, 기둥 옆면에 붙음). 점수·드럼은 이것으로 */
  hitTile: ScoreTile | null = null;
  justBounced = false;
  justDashed = false;
  justWallJumped = false;
  /** 벽에 붙어 미끄러지는 중이면 벽 쪽(-1 왼쪽, 1 오른쪽), 아니면 0 */
  wallSide = 0;
  /** 노랑을 밟아 모은 대시 횟수(최대 1) */
  dashCharge = 0;
  private coyote = 0;
  private buffer = 0;
  private wallCoyote = 0;
  private lastWall = 0;
  private kickLeft = 0;
  private dashLeft = 0;
  private bouncing = false;
  private jumpHeld = false;
  private wallTile: ScoreTile | null = null;

  constructor(
    public x: number,
    public y: number,
    private grid: LaneGrid,
    private platforms: TilePlatforms | null = null,
  ) {}

  teleport(x: number, y: number) {
    this.x = x;
    this.y = y;
    this.vx = this.vy = 0;
    this.grounded = false;
    this.kickLeft = this.dashLeft = 0;
    this.dashCharge = 0;
    this.wallSide = 0;
    this.bouncing = false;
  }

  update(dt: number, input: PlatformerInput) {
    const P = PLAYER;
    this.jumpHeld = input.jumpHeld;
    this.hitTile = null;
    this.justBounced = this.justDashed = this.justWallJumped = false;

    if (this.kickLeft > 0) this.kickLeft -= dt; // 벽 점프 직후에는 밀려나는 중
    else {
      this.vx = input.move * P.moveSpeed;
      if (input.move !== 0) this.facing = Math.sign(input.move);
    }

    if (input.dashPressed && this.dashCharge > 0 && this.dashLeft <= 0) {
      this.dashCharge--;
      this.dashLeft = MOVES.dashSec;
      this.justDashed = true;
      this.bouncing = false;
    }

    this.coyote = this.grounded ? P.coyoteSec : this.coyote - dt;
    this.wallCoyote = this.wallSide !== 0 ? P.wallCoyoteSec : this.wallCoyote - dt;
    if (this.wallSide !== 0) this.lastWall = this.wallSide;
    this.buffer = input.jumpPressed ? P.jumpBufferSec : this.buffer - dt;
    this.justJumped = false;
    if (this.buffer > 0 && this.coyote > 0) {
      this.vy = P.jumpSpeed;
      this.buffer = this.coyote = 0;
      this.justJumped = true;
    } else if (this.buffer > 0 && this.wallCoyote > 0) {
      // 벽 점프: 위로 뛰면서 벽 반대쪽으로 밀려난다. 다시 벽 쪽을 누르면 같은 벽을 타고 오를 수 있다
      this.vy = P.wallJumpSpeed;
      this.vx = -this.lastWall * P.wallKickSpeed;
      this.facing = -this.lastWall;
      this.kickLeft = P.wallKickSec;
      this.buffer = this.wallCoyote = 0;
      this.dashLeft = 0;
      this.justJumped = this.justWallJumped = true;
    }

    if (this.dashLeft > 0) {
      this.dashLeft -= dt;
      this.vx = this.facing * MOVES.dashSpeed;
      this.vy = 0; // 대시 중엔 떨어지지 않는다
    } else {
      if (!input.jumpHeld && this.vy > 0 && !this.bouncing) this.vy *= P.jumpCutFactor ** (dt * 60); // 키를 일찍 떼면 낮게
      this.vy = Math.max(this.vy - P.gravity * dt, -P.maxFallSpeed);
      if (this.vy <= 0) this.bouncing = false;
    }

    const wasGrounded = this.grounded;
    this.moveX(this.vx * dt);
    this.moveY(this.vy * dt);
    this.justLanded = this.grounded && !wasGrounded;
    this.updateWall(input.move);
  }

  private box(x: number, y: number): [number, number, number, number] {
    const h = PLAYER.width / 2;
    return [x - h, y, x + h, y + PLAYER.height];
  }

  /** 공중에서 벽 쪽으로 누르고 있고 그쪽이 막혀 있으면 벽에 붙어 천천히 미끄러진다 */
  private updateWall(move: number) {
    const was = this.wallSide;
    this.wallSide = 0;
    if (this.grounded || move === 0 || this.vy > 0 || this.dashLeft > 0) return;
    const [a, b, c, d] = this.box(this.x + move * WALL_PROBE, this.y);
    const pillar = this.platforms?.pillarAt(a, b, c, d) ?? null;
    if (!pillar && !this.grid.overlaps(a, b, c, d)) return;
    this.wallSide = move;
    this.vy = Math.max(this.vy, -PLAYER.wallSlideSpeed);
    if (pillar && (was === 0 || this.wallTile !== pillar) && this.platforms!.lit(pillar)) this.hitTile ??= pillar; // 파랑 기둥에 붙으면 탐
    this.wallTile = pillar;
  }

  private moveX(dx: number) {
    if (dx === 0) return;
    const h = PLAYER.width / 2;
    const nx = this.x + dx;
    let limit = nx;
    if (this.grid.overlaps(...this.box(nx, this.y))) limit = dx > 0 ? Math.floor(nx + h) - h - SKIN : Math.floor(nx - h) + 1 + h + SKIN;
    // 기둥: 이미 겹쳐 있던 기둥(색이 바뀌는 순간 몸이 기둥 자리에 있던 경우)은 막지 않는다
    const p = this.platforms?.pillarAt(...this.box(nx, this.y));
    if (p && !this.platforms!.pillarAt(...this.box(this.x, this.y))) {
      const px = dx > 0 ? p.x0 - h - SKIN : p.x0 + p.len + h + SKIN;
      limit = dx > 0 ? Math.min(limit, px) : Math.max(limit, px);
    }
    if (limit !== nx) this.vx = 0;
    this.x = limit;
  }

  private moveY(dy: number) {
    const ny = this.y + dy;
    const was = this.standingOn;
    this.grounded = false;
    this.standingOn = null;
    if (dy < 0 && this.platforms) {
      const h = PLAYER.width / 2;
      const tile = this.platforms.landing(this.x - h, this.x + h, this.y, ny);
      if (tile && !this.grid.overlaps(...this.box(this.x, tile.y + 1))) {
        this.y = tile.y + 1;
        if (tile !== was && this.platforms.lit(tile)) this.hitTile = tile; // 서 있는 동안은 다시 치지 않는다(색이 꺼진 굴뚝 벽 위는 지형일 뿐)
        if (this.platforms.mechanics.has("red") && tile.color === "red") {
          // 빨강 튕김: 착지하자마자 튀어 오른다(점프 키를 누르고 있으면 더 높이)
          this.vy = this.jumpHeld ? MOVES.bounceHigh : MOVES.bounceLow;
          this.bouncing = this.justBounced = true;
          return;
        }
        if (this.platforms.mechanics.has("yellow") && tile.color === "yellow") this.dashCharge = 1;
        this.vy = 0;
        this.grounded = true;
        this.standingOn = tile;
        return;
      }
    }
    if (dy > 0 && this.platforms) {
      // 떠 있는 파랑 벽 아랫면에 머리를 부딪힘(이미 겹쳐 있던 벽은 무시)
      const p = this.platforms.pillarAt(...this.box(this.x, ny));
      if (p && !this.platforms.pillarAt(...this.box(this.x, this.y))) {
        this.y = Math.min(this.y, p.y + 1 - p.pillar - PLAYER.height - SKIN);
        this.vy = 0;
        return;
      }
    }
    if (!this.grid.overlaps(...this.box(this.x, ny))) {
      this.y = ny;
      return;
    }
    if (dy < 0) {
      this.y = Math.floor(ny) + 1; // 발이 닿은 칸의 윗면
      this.grounded = true;
    } else {
      this.y = Math.floor(ny + PLAYER.height) - PLAYER.height - SKIN; // 머리가 닿은 칸의 아랫면
    }
    this.vy = 0;
  }
}
