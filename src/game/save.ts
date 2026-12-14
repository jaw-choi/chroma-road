import { COLOR_RULE, SCORE, SHOP } from "../data/balance";
import type { TileColor } from "../world/scoreTiles";

// 진행 저장(localStorage)과 상점 규칙. 화면과 분리된 순수 로직이라 Node 시뮬레이터에서도 쓴다.
export type UpgradeId = keyof typeof SHOP.items;
export const UPGRADES = Object.keys(SHOP.items) as UpgradeId[];

export interface SaveData {
  stones: number;
  levels: Record<UpgradeId, number>;
  clears: number;
  best: number;
  tutorialDone: boolean;
}

const KEY = "chroma-road-save-v1";

export function freshSave(): SaveData {
  return { stones: 0, levels: Object.fromEntries(UPGRADES.map((u) => [u, 0])) as Record<UpgradeId, number>, clears: 0, best: 0, tutorialDone: false };
}

export function loadSave(): SaveData {
  const s = freshSave();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (raw && typeof raw === "object") {
      s.stones = Number(raw.stones) || 0;
      s.clears = Number(raw.clears) || 0;
      s.best = Number(raw.best) || 0;
      s.tutorialDone = raw.tutorialDone === true;
      for (const u of UPGRADES) s.levels[u] = Math.min(SHOP.items[u].max, Number(raw.levels?.[u]) || 0);
    }
  } catch {
    // 저장이 깨졌으면 새로 시작
  }
  return s;
}

export function storeSave(s: SaveData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // 저장 불가(사생활 보호 모드 등)면 이번 세션 안에서만 유지
  }
}

export const upgradeCost = (s: SaveData, u: UpgradeId) => SHOP.items[u].cost * (s.levels[u] + 1);
export const canBuy = (s: SaveData, u: UpgradeId) => s.levels[u] < SHOP.items[u].max && s.stones >= upgradeCost(s, u);

export function buy(s: SaveData, u: UpgradeId): boolean {
  if (!canBuy(s, u)) return false;
  s.stones -= upgradeCost(s, u);
  s.levels[u]++;
  return true;
}

/** 업그레이드가 반영된 색 가중치(타일 색과 활성 색 모두 이 표에서 뽑는다) */
export function colorWeights(s: SaveData): Record<TileColor, number> {
  const w = COLOR_RULE.weights;
  return { red: w.red + s.levels.red * SHOP.weightStep, yellow: w.yellow + s.levels.yellow * SHOP.weightStep, blue: w.blue + s.levels.blue * SHOP.weightStep };
}

/** 업그레이드가 반영된 점수 규칙 */
export function scoreRules(s: SaveData): typeof SCORE {
  return { ...SCORE, comboStep: SCORE.comboStep + s.levels.combo * SHOP.comboStepUp, missShare: Math.max(0, SCORE.missShare - s.levels.penalty * SHOP.penaltyShareDown) };
}

/** 클리어 보상: 실패선을 넘긴 점수 pointsPerStone점마다 공명석 1개 */
export const stonesFor = (score: number, failLine: number) => Math.max(0, Math.floor((score - failLine) / SHOP.pointsPerStone));
