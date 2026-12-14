import type { TileColor } from "../world/scoreTiles";
import { FAIL_LINE } from "../data/balance";

// 튜토리얼 안내: 짧은 문장 하나씩, 그 행동을 하면 다음으로 넘어간다(죽어도 계속 진행, 되돌아가지 않음).
export interface TutorialState {
  /** 시작점에서 달린 거리(m) */
  ran: number;
  stepHits: number;
  colorChanges: number;
  /** 이번 시도에서 흐른 시간(초) */
  runTime: number;
  falls: number;
  /** 두 번째 구덩이(발판 구간)를 지났는지 */
  pastBridge: boolean;
}

export const TUTORIAL_STEPS: { text: string; done: (s: TutorialState) => boolean }[] = [
  { text: "→ 키로 달리세요. 음악은 앞으로 갈 때만 흘러갑니다. 세로 빛줄기가 곡이 연주 중인 위치입니다.", done: (s) => s.ran > 3 },
  { text: "Space(또는 ↑)로 뛰어 진하게 보이는 타일에 올라서세요. 밟으면 곡의 멜로디가 울립니다.", done: (s) => s.stepHits >= 1 },
  { text: "흐린 타일은 지금 색이 아니라서 밟히지 않습니다. 지금 색은 마디마다 바뀝니다.", done: (s) => s.colorChanges >= 1 && s.stepHits >= 2 },
  { text: "마디 끝에 다음 색이 깜빡입니다. 동그란 링이 다음에 밟을 타일 — 링이 타일 크기로 줄어들 때 밟으면 Perfect, 같은 색 3번이면 '화음'입니다.", done: (s) => s.stepHits >= 4 },
  { text: "오른쪽 위 막대 — 초록은 내 점수, 빨간 선은 실패선. 지금 색 타일을 놓치면 점수가 깎이고, 실패선 아래로 내려가면 처음부터입니다.", done: (s) => s.runTime > FAIL_LINE.graceSec + 4 },
  { text: "구덩이는 발판을 밟고 뛰어 건너세요. 떨어지면 구덩이 앞에서 다시 시작하지만 점수가 깎입니다.", done: (s) => s.pastBridge },
  { text: "빛기둥까지 가면 클리어!", done: () => false },
];

/** 지금 상태에서 보여 줄 단계(이전 단계보다 뒤로 가지 않음) */
export function advanceTutorial(step: number, s: TutorialState): number {
  while (step < TUTORIAL_STEPS.length - 1 && TUTORIAL_STEPS[step].done(s)) step++;
  return step;
}

/** 스테이지마다 새로 배우는 색 동작 안내(연습 구간 동안 보여 준다) */
export const MOVE_TIPS: Record<TileColor, string> = {
  red: "빨강 타일은 튕깁니다. 밟는 순간 Space를 누르고 있으면 더 높이 — 높은 빨강은 튕겨서 오르세요.",
  yellow: "노랑 타일을 밟으면 대시가 충전됩니다. 공중에서 Shift(또는 X)로 대시해 먼 곳까지 건너세요.",
  blue: "파랑은 굴뚝입니다. 떠 있는 벽 아래로 들어가 벽에 붙고, Space로 반대 벽으로 점프 — 지그재그로 올라 꼭대기에 서세요.",
};
