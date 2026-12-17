// 게임 수치는 모두 여기서 관리한다(하드코딩 금지).

export const PLAYER = {
  /** 좌우 이동 속도 (m/s) */
  moveSpeed: 5.5,
  /** 충돌 상자 폭·높이 (m). 캐릭터 키는 1.8m */
  width: 0.6,
  height: 1.7,
  /** 중력 (m/s²) */
  gravity: 32,
  /** 점프 초속 (m/s). 최대 높이 = v² / 2g ≈ 2.5m. 지면에서 가장 높은 타일(윗면 +2칸)에 여유 있게 닿도록 */
  jumpSpeed: 12.65,
  /** 점프 키를 일찍 떼면 상승 속도를 프레임마다 이만큼 곱함(가변 점프) */
  jumpCutFactor: 0.82,
  /** 최대 낙하 속도 (m/s) */
  maxFallSpeed: 22,
  /** 발판에서 떨어진 뒤에도 점프가 되는 시간 (초) */
  coyoteSec: 0.1,
  /** 착지 직전에 누른 점프를 기억하는 시간 (초) */
  jumpBufferSec: 0.12,
  /** 벽 미끄러지기: 공중에서 벽 쪽으로 누르면 낙하 속도를 이 이하로 (m/s) */
  wallSlideSpeed: 3,
  /** 벽 점프: 위로 초속, 벽 반대쪽으로 밀어내는 속도와 시간(그동안 입력 무시) */
  wallJumpSpeed: 12,
  wallKickSpeed: 7,
  wallKickSec: 0.14,
  /** 벽에서 떨어진 뒤에도 벽 점프가 되는 시간 (초) */
  wallCoyoteSec: 0.1,
};

/** 색 동작(12/14 결정): 활성 색 타일을 밟으면 색마다 다른 동작이 일어난다 */
export const MOVES = {
  /** 빨강 튕김: 튀어 오르는 초속 (m/s). 점프 키를 누르고 있으면 high. 높이 = v²/2g ≈ 3.3m / 5.1m */
  bounceLow: 14.5,
  bounceHigh: 18,
  /** 노랑 대시: 속도 (m/s)와 시간 (초). 거리 ≈ 3m, 대시 중엔 떨어지지 않는다 */
  dashSpeed: 15,
  dashSec: 0.2,
  /** 파랑 굴뚝(12/14 재설계): 파랑 마디마다 마주 선 벽 두 개. 오른쪽 벽 높이(칸)는 마디 마지막 음이 높을수록 높게 */
  chimneyMin: 5,
  chimneyMax: 7,
  /** 두 벽 사이 빈칸 수. 왼쪽 벽은 지면에서 chimneyEntry칸 떠 있어 그 아래로 걸어 들어간다 */
  chimneyGap: 3,
  chimneyEntry: 2,
  /** 빨강 마디에서 앞 빨강 타일보다 이만큼(칸) 높게 놓는다(튕겨야 닿음). 지면 위 redMax칸까지 */
  redStep: 2,
  redMax: 5,
  /** 스테이지 처음 몇 마디는 새로 배우는 색만 나온다(연습 구간) */
  practiceBars: 2,
};

/** 박자 시각화: 박마다 활성 타일이 밝아졌다 줄고, 카메라가 살짝 내려앉는다(마디 첫 박은 더 크게) */
export const BEAT_FX = {
  /** 박 순간에 더하는 밝기(1 = 두 배) */
  tileFlash: 0.6,
  /** 박 안에서 줄어드는 빠르기(클수록 짧게 번쩍) */
  decay: 7,
  /** 마디 첫 박에 카메라가 내려앉는 거리 (m). 다른 박은 절반 */
  camBump: 0.12,
  /** 다음 음 표시 링: 이 박 수 전부터 줄어들기 시작해 그 음의 박에 타일 크기가 된다 */
  guideBeats: 2,
  /** 링이 가장 클 때 배율 */
  guideScale: 3,
};

/** 경로 안내 별: 봇이 곡에 맞춰 달린 길에 놓인다. 따라가면 다음 타일에 박자 맞춰 닿는다 */
export const STAR = {
  /** 곡이 이 박 수 지날 때마다 하나 */
  everyBeats: 0.5,
  /** 앞 별과 이보다 가까우면 놓지 않음 (m) */
  minGap: 0.8,
  /** 몸 발끝에서 별까지 높이 (m) */
  height: 0.9,
  /** 곡 위치보다 이 박 수 앞까지만 보인다(박마다 하나씩 나타남) */
  showAheadBeats: 4,
  /** 먹는 거리 (m) */
  pickRadius: 0.8,
  /** 먹으면 얻는 점수(놓쳐도 벌점 없음). 판마다 별이 150~220개라 실패선 밸런스를 흔들지 않게 작게 */
  points: 1,
};

export const CAMERA = {
  /** 플레이 줄(lane_z)에서 카메라까지 거리 (m) */
  distance: 18,
  /** 플레이어 발 기준 카메라 높이 (m) */
  height: 4,
  /** 카메라가 플레이어를 따라가는 정도 (클수록 빨리 따라감) */
  followRate: 6,
  /** 진행 방향(오른쪽)으로 미리 보여 주는 거리 (m) */
  lookAhead: 2.5,
  /** 이보다 멀리 순간 이동하면 카메라도 바로 옮긴다 (m) */
  snapDistance: 15,
};

/** 악보를 맵에 펼치는 방식 */
export const SCORE_MAP = {
  /** 1박이 차지하는 거리 (m). 캐논 84 BPM 기준 1.0배 = 2.8 m/s */
  metersPerBeat: 2,
  /** 시작 지점에서 첫 타일까지 거리 (m) */
  startOffset: 6,
  /** 골 앞에서 타일을 멈추는 거리 (m) */
  endMargin: 4,
  /** 타일 높이 단계 수. 멜로디 음높이를 지면 위 0 ~ (단계-1)칸으로 나눈다(윗면은 지면 +1 ~ +단계) */
  heightLevels: 2,
  /** 타일 사이 빈칸 (칸). 플레이어 폭보다 넓어서 음마다 점프해 건너게 된다 */
  tileGap: 1,
  /** 타일 색을 뽑는 난수 시드(활성 색 시드와 다르게) */
  tileSeed: 7,
};

/** 타일을 밟을 때 울리는 드럼 */
export const STEP_DRUM = {
  /** 박자 격자: 1박을 몇 칸으로 나눌지 (4 = 16분음표) */
  gridPerBeat: 4,
  /** 다음 격자까지 이보다 멀면 기다리지 않고 바로 울린다 (초). 밟는 순간과 소리가 붙어 있게 짧게 둔다 */
  maxDelaySec: 0.05,
  /** 밟을 때 울리는 멜로디 음 길이 (초). 멜로디는 자동 연주하지 않고 밟은 타일의 음만 울린다 */
  noteSec: 0.4,
};

/** 음악 진행: 곡은 플레이어 위치로 진행되고, 템포는 마디 경계에서만 바뀐다 */
export const PROGRESSION = {
  beatsPerBar: 4,
  /** 플레이어가 다음 마디 시작보다 이 박 수 넘게 뒤에 있으면 그 마디를 연주하지 않고 대기 루프 */
  holdBehindBeats: 4,
  /** 플레이어가 다음 마디 시작보다 이 박 수 이상 앞서 있으면 곡 위치를 플레이어가 있는 마디로 옮긴다 */
  jumpAheadBeats: 4,
  /** 대기 루프에서 남기는 악기 */
  holdTracks: ["drums", "bass"] as const,
  /** 자동 박자 맞춤 템포 범위(기본 템포 배율). 마디마다 플레이어가 마디 끝에 맞춰 도착하도록 이 안에서 정한다 */
  minGear: 0.75,
  maxGear: 1.5,
  /** 플레이어 속도 추정에서 이전 값을 남기는 비율(0~1, 클수록 천천히 바뀜) */
  rateSmooth: 0.5,
};

/** 활성 색 규칙: 마디마다 활성 색 하나만 밟을 수 있다 */
export const COLOR_RULE = {
  /** 색이 뽑힐 가중치. 상점 업그레이드가 이 값을 바꾼다(확률 설계) */
  weights: { red: 1, yellow: 1, blue: 1 },
  /** 색 순서 난수 시드(같은 시드면 같은 순서 → 자동 검사 재현 가능) */
  seed: 20261214,
  /** 비활성 색 타일의 불투명도 */
  inactiveOpacity: 0.22,
  /** 마디의 마지막 몇 박 동안 다음 색을 깜빡여 예고할지. 이 동안은 다음 색 타일도 밟힌다(조금 일찍 도착해도 빠지지 않게) */
  warnBeats: 1,
  /** 색이 바뀐 직후 이 박 수 동안은 이전 색 타일도 밟힌다(조금 늦게 도착해도 빠지지 않게) */
  graceBeats: 0.25,
  /** 예고 깜빡임 속도 (초당 횟수) */
  warnBlinkHz: 6,
};

/** 점수: 타일 한 번 = (기본 + 족보 점수) × (콤보 배수 × 족보 배수 × Perfect 배수) */
export const SCORE = {
  /** 활성 색 타일을 밟을 때 기본 점수 */
  base: 10,
  /** 콤보 1당 배수 증가 (콤보 배수 = 1 + combo × comboStep) */
  comboStep: 0.05,
  /** 콤보 배수 상한 */
  comboMultMax: 4,
  /** 활성 색 타일을 놓쳤을 때 남는 콤보 비율(0 = 초기화, 0.5 = 절반) */
  missComboKeep: 0.5,
  /** 활성 색 타일을 놓치거나 죽을 때마다 깎는 고정 점수 */
  missPenalty: 60,
  /** 벌점 비율: 실수할 때 지금 점수의 이 비율을 추가로 깎는다 */
  missShare: 0.3,
  /** 벌점은 지금 점수의 이 비율을 넘지 않는다(점수가 적은 초반에 실수 한 번으로 0점이 되어 바로 실패하지 않게) */
  missMaxShare: 0.8,
  /** 박자 격자에서 이 시간(초) 이내로 밟으면 Perfect */
  perfectWindowSec: 0.06,
  /** Perfect 판정 격자: 1박을 몇 칸으로 나눌지(2 = 8분음표. 드럼 소리 격자보다 성기게 해야 아무렇게나 밟아도 Perfect가 되지 않는다) */
  perfectGridPerBeat: 2,
  perfectMult: 1.5,
  /** 족보: 같은 색 3연속(화음), 빨→노→파(아르페지오), 같은 색 5연속 + 마지막 Perfect(코다) */
  hands: {
    chord: { chips: 30, mult: 2 },
    arpeggio: { chips: 50, mult: 3 },
    coda: { chips: 100, mult: 5 },
  },
};

/**
 * 실패선: 곡 시작 후 실제 시간(초)에 따라 오르는 '실패 점수'. 점수가 이보다 낮아지면 스테이지 실패.
 * 값은 `npm run sim`으로 정했다(Perfect 70% 플레이어 기준 실수 2번 통과 87%, 4번 통과 19%).
 */
export const FAIL_LINE = {
  /** 처음 이 시간(초) 동안은 0 (캐논 84 BPM 4마디 ≈ 11.4초) */
  graceSec: 11.4,
  /** 초당 기본 상승량 */
  rate: 0.966,
  /** 가속: 유예 이후 경과 시간 t에 대해 accel × t² 만큼 더한다 */
  accel: 0.0966,
  /** 실패 화면을 보여 준 뒤 처음부터 다시 시작하기까지 (초) */
  restartDelaySec: 2,
};

/**
 * 상점: 클리어하면 '곡 끝 실패선을 넘긴 점수'만큼 공명석을 얻고, 확률과 규칙을 편하게 만드는 데 쓴다.
 * 가격 = cost × (지금 단계 + 1). 단계는 max까지.
 */
export const SHOP = {
  /** 실패선을 넘긴 점수 몇 점당 공명석 1개 */
  pointsPerStone: 100,
  items: {
    red: { cost: 4, max: 3 },
    yellow: { cost: 4, max: 3 },
    blue: { cost: 4, max: 3 },
    combo: { cost: 6, max: 3 },
    penalty: { cost: 5, max: 3 },
  },
  /** 색 업그레이드 한 단계당 그 색 가중치 증가 */
  weightStep: 1,
  /** 콤보 업그레이드 한 단계당 콤보 증가폭(comboStep) 증가 */
  comboStepUp: 0.02,
  /** 벌점 업그레이드 한 단계당 벌점 비율(missShare) 감소 */
  penaltyShareDown: 0.05,
};

/** 튜토리얼: 성길 앞부분(구덩이 2개)만 쓴다 */
export const TUTORIAL = {
  /** 골(빛기둥) 위치 x. 두 번째 구덩이(50~62) 뒤 */
  goalX: 72.5,
};

/**
 * 스테이지별 실패선 배율(FAIL_LINE × 배율). 곡마다 타일 수·점수 규모가 달라서 `npm run sim -- --search`로
 * 목표(실수 2번 ≥85% 통과, 4번 ≤20% 통과. 튜토리얼은 4번도 ≥80%)를 만족하는 구간의 가운데 값을 골랐다.
 */
// 12/14 색 동작(연습 구간·높인 빨강·기둥)을 넣은 코스로 다시 맞춤(npm run sim -- --search의 목표 구간 가운데)
export const STAGE_FAIL_SCALE: Record<string, number> = {
  tutorial: 0.23,
  mozart: 4.34,
  offenbach: 4.02,
  grieg: 4.34,
  // 앙코르(템포 1.25배): 목표는 한 단계 엄격하게(실수 1번 ≥85% 통과, 3번 ≤20% 통과)
  "mozart-encore": 12.76,
  "offenbach-encore": 10.13,
  "grieg-encore": 10.94,
};

/** 앙코르: 클리어한 스테이지를 더 빠르게 다시 해서 공명석을 더 받는다(분량 보강, 12/14 결정) */
export const ENCORE = {
  /** 기본 템포 배율 */
  tempo: 1.25,
  /** 공명석 배율 */
  stoneMult: 2,
};

/**
 * 개발 중 테스트 모드를 기본으로 켠다(실패선 0 → 실패해서 처음으로 돌아가지 않음). 주소에 ?real을 붙이면 실제 규칙.
 * 제출 전에 반드시 false로 바꾼다(npm run submit이 true면 멈춘다).
 */
export const TEST_MODE_DEFAULT = false;

/** 떨어지면 빠진 구덩이 시작보다 이만큼 앞(m)에서 다시 시작 */
export const RESPAWN_BACK = 2;

/** 골에 닿은 뒤 결과 화면까지 기다리는 시간(초). 이동안 클리어 연출(주문 → 엄지)이 보인다 */
export const RESULT_DELAY_SEC = 1.2;

/** 악기 레이어 보상: 실패선과의 여유에 따라 음악 두께와 화면 밝기가 바뀐다 */
export const MOOD = {
  /** 점수가 실패선 + max(dangerMin, 실패선 × dangerShare)보다 낮으면 위험: 화음 악기가 빠지고 화면이 어두워진다 */
  dangerShare: 0.25,
  dangerMin: 30,
  /** 콤보가 이 이상이면 쾌조: 화면이 밝아진다 */
  hotCombo: 8,
};

// 황혼의 수호자
export const ARENA = {
  heroes: [
    { hp: 150, damage: 26, reach: 2.85, cooldown: .46, skill: 76 },
    { hp: 110, damage: 22, reach: 8, cooldown: .58, skill: 64 }
  ],
  skillCD: 7, dashCD: 1.65, dashTime: .22, dashSpeed: 17, speed: 5.4,
  perRegion: 5, heal: 22, maxEnemies: 6,
  counts: [6,12,15,17,14, 16,18,19,21,17, 19,21,22,23,18],
  interval: [1.7,2.5,2.4,2.3,2.4, 2.35,2.2,2.1,2,2.2, 2.15,2.05,2,1.95,2.1],
  monsterHP: 46, hpGain: 6, damage: 9, bossHP: 430, bossGain: 320,
  centers: [[9,6],[100,10],[176,9]]
};
