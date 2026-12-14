import { PROGRESSION } from "../data/balance";

export interface BarDecision {
  /** true면 다음 마디로 넘어가지 않고 현재 마디를 대기 루프로 반복 */
  hold: boolean;
  /** 이번 마디의 템포 배율 */
  gear: number;
}

/**
 * 마디 경계에서 한 번만 부른다. 플레이어 위치(박 단위)와 다음에 연주할 마디 번호로
 * '진행할지, 대기 루프를 돌지'와 '템포 기어'를 정한다. 마디 안에서는 박자가 흔들리지 않는다.
 */
export function decideBar(playerBeat: number, nextSongBar: number, P = PROGRESSION): BarDecision {
  const barStart = nextSongBar * P.beatsPerBar;
  if (!(playerBeat >= barStart - P.holdBehindBeats)) return { hold: true, gear: P.gears[0] };
  const lead = playerBeat - barStart;
  let gear = P.gears[0];
  P.gearLeadBeats.forEach((th, i) => {
    if (lead >= th) gear = P.gears[i + 1];
  });
  return { hold: false, gear };
}
