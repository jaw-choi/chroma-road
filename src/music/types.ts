export type TrackId = "bass" | "chord" | "melody" | "drums";

export const TRACKS: TrackId[] = ["bass", "chord", "melody", "drums"];

/** 드럼 트랙의 midi 값은 악기 번호로 쓴다(GM 표기). */
export const KICK = 36;
export const SNARE = 38;
export const HAT = 42;
export const OPEN_HAT = 46;
export const CRASH = 49;
/** 탐은 GM 번호를 그대로 음높이로 쓴다(45 = A2, 47 = B2, 50 = D3) */
export const TOM_LO = 45;
export const TOM_MID = 47;
export const TOM_HI = 50;

export interface NoteEvent {
  /** 곡 시작부터 몇 박째인지 (한 루프 안에서) */
  beat: number;
  /** 길이(박) */
  dur: number;
  midi: number;
  track: TrackId;
}

export interface Song {
  id: string;
  title: string;
  composer: string;
  bpm: number;
  /** 한 루프의 길이(박). 곡은 이 길이로 반복된다. */
  loopBeats: number;
  /** 1박이 차지하는 거리(m). 없으면 SCORE_MAP.metersPerBeat. 빠른 곡은 짧게 해서 1.0배 속도를 약 3m/s로 맞춘다 */
  metersPerBeat?: number;
  notes: NoteEvent[];
}
