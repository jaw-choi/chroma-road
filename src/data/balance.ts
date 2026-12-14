// 게임 수치는 모두 여기서 관리한다(하드코딩 금지).

export const PLAYER = {
  /** 좌우 이동 속도 (m/s) */
  moveSpeed: 5.5,
  /** 충돌 상자 폭·높이 (m). 캐릭터 키는 1.8m */
  width: 0.6,
  height: 1.7,
  /** 중력 (m/s²) */
  gravity: 32,
  /** 점프 초속 (m/s). 최대 높이 = v² / 2g ≈ 2.1m(블록 2칸) */
  jumpSpeed: 11.6,
  /** 점프 키를 일찍 떼면 상승 속도를 프레임마다 이만큼 곱함(가변 점프) */
  jumpCutFactor: 0.82,
  /** 최대 낙하 속도 (m/s) */
  maxFallSpeed: 22,
  /** 발판에서 떨어진 뒤에도 점프가 되는 시간 (초) */
  coyoteSec: 0.1,
  /** 착지 직전에 누른 점프를 기억하는 시간 (초) */
  jumpBufferSec: 0.12,
};

export const CAMERA = {
  /** 플레이 줄(lane_z)에서 카메라까지 거리 (m) */
  distance: 18,
  /** 플레이어 발 기준 카메라 높이 (m) */
  height: 4,
  /** 카메라가 플레이어를 따라가는 정도 (클수록 빨리 따라감) */
  followRate: 6,
};
