import { PLAYER } from "../data/balance";
import type { LaneGrid } from "../world/voxel";
import type { ScoreTile, TilePlatforms } from "../world/scoreTiles";

export interface PlatformerInput {
  /** -1 왼쪽, 0, 1 오른쪽 */
  move: number;
  /** 점프 키를 누르고 있는지 */
  jumpHeld: boolean;
  /** 이번 프레임에 점프 키를 새로 눌렀는지 */
  jumpPressed: boolean;
}

const SKIN = 1e-4;

/**
 * 플레이어 몸(AABB)의 움직임. 물리 엔진 없이 축을 나눠 움직이고 격자에 부딪히면 칸 경계로 되돌린다.
 * 위치(x, y)는 발 가운데. 코요테 타임, 점프 버퍼, 키를 떼면 낮게 뛰는 가변 점프를 지원한다.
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
  private coyote = 0;
  private buffer = 0;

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
  }

  update(dt: number, input: PlatformerInput) {
    const P = PLAYER;
    this.vx = input.move * P.moveSpeed;
    if (input.move !== 0) this.facing = Math.sign(input.move);

    this.coyote = this.grounded ? P.coyoteSec : this.coyote - dt;
    this.buffer = input.jumpPressed ? P.jumpBufferSec : this.buffer - dt;
    this.justJumped = this.buffer > 0 && this.coyote > 0;
    if (this.justJumped) {
      this.vy = P.jumpSpeed;
      this.buffer = this.coyote = 0;
    }
    if (!input.jumpHeld && this.vy > 0) this.vy *= P.jumpCutFactor ** (dt * 60); // 키를 일찍 떼면 낮게
    this.vy = Math.max(this.vy - P.gravity * dt, -P.maxFallSpeed);

    const wasGrounded = this.grounded;
    this.moveX(this.vx * dt);
    this.moveY(this.vy * dt);
    this.justLanded = this.grounded && !wasGrounded;
  }

  private box(x: number, y: number): [number, number, number, number] {
    const h = PLAYER.width / 2;
    return [x - h, y, x + h, y + PLAYER.height];
  }

  private moveX(dx: number) {
    if (dx === 0) return;
    const nx = this.x + dx;
    if (!this.grid.overlaps(...this.box(nx, this.y))) {
      this.x = nx;
      return;
    }
    const h = PLAYER.width / 2;
    this.x = dx > 0 ? Math.floor(nx + h) - h - SKIN : Math.floor(nx - h) + 1 + h + SKIN;
    this.vx = 0;
  }

  private moveY(dy: number) {
    const ny = this.y + dy;
    this.grounded = false;
    this.standingOn = null;
    if (dy < 0 && this.platforms) {
      const h = PLAYER.width / 2;
      const tile = this.platforms.landing(this.x - h, this.x + h, this.y, ny);
      if (tile && !this.grid.overlaps(...this.box(this.x, tile.y + 1))) {
        this.y = tile.y + 1;
        this.vy = 0;
        this.grounded = true;
        this.standingOn = tile;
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
