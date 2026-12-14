export type TrackId = "bass" | "chord" | "melody" | "drums";

export const TRACKS: TrackId[] = ["bass", "chord", "melody", "drums"];

/** 드럼 트랙의 midi 값은 악기 번호로 쓴다(GM 표기). */
export const KICK = 36;
export const SNARE = 38;
export const HAT = 42;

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
  notes: NoteEvent[];
}
