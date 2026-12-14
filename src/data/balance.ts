// 게임 수치는 모두 여기서 관리한다(하드코딩 금지).

export const PLAYER = {
  /** 좌우 이동 속도 (m/s) */
  moveSpeed: 5.5,
};

export const CAMERA = {
  /** 플레이 줄(lane_z)에서 카메라까지 거리 (m) */
  distance: 18,
  /** 플레이어 발 기준 카메라 높이 (m) */
  height: 4,
  /** 카메라가 플레이어를 따라가는 정도 (클수록 빨리 따라감) */
  followRate: 6,
};
