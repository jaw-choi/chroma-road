// 게임 수치는 모두 여기서 관리한다(하드코딩 금지).

export const PLAYER = {
  /** 좌우 이동 속도 (m/s) */
  moveSpeed: 5.5,
  /** 충돌 상자 폭·높이 (m). 캐릭터 키는 1.8m */
  width: 0.6,
  height: 1.7,
  /** 중력 (m/s²) */
  gravity: 32,
  /** 점프 초속 (m/s). 최대 높이 = v² / 2g ≈ 2.5m. 악보 타일 줄 간격(2칸)을 여유 있게 오르도록 */
  jumpSpeed: 12.65,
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

/** 악보를 맵에 펼치는 방식 */
export const SCORE_MAP = {
  /** 1박이 차지하는 거리 (m). 캐논 84 BPM 기준 1.0배 = 2.8 m/s */
  metersPerBeat: 2,
  /** 시작 지점에서 첫 타일까지 거리 (m) */
  startOffset: 6,
  /** 골 앞에서 타일을 멈추는 거리 (m) */
  endMargin: 4,
  /** 색 줄 사이 세로 간격 (칸). 빨강(아래) → 노랑 → 파랑(위) */
  rowGap: 2,
  /** 같은 줄의 타일 사이 빈칸 (칸). 플레이어 폭보다 넓어서 박마다 점프해 건너게 된다 */
  tileGap: 1,
};

/** 타일을 밟을 때 울리는 드럼 */
export const STEP_DRUM = {
  /** 박자 격자: 1박을 몇 칸으로 나눌지 (4 = 16분음표) */
  gridPerBeat: 4,
  /** 다음 격자까지 이보다 멀면 기다리지 않고 바로 울린다 (초) */
  maxDelaySec: 0.09,
};

/** 음악 진행: 곡은 플레이어 위치로 진행되고, 템포는 마디 경계에서만 바뀐다 */
export const PROGRESSION = {
  beatsPerBar: 4,
  /** 플레이어가 다음 마디 시작보다 이 박 수 이상 뒤에 있으면 그 마디를 연주하지 않고 대기 루프 */
  holdBehindBeats: 4,
  /** 대기 루프에서 남기는 악기 */
  holdTracks: ["drums", "bass"] as const,
  /** 템포 기어. 플레이어가 다음 마디보다 gearLeadBeats[i]박 이상 앞서 있으면 gears[i + 1] */
  gears: [1, 1.25, 1.5],
  gearLeadBeats: [4, 8],
};
