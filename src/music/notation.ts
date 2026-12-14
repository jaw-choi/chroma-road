import { CRASH, HAT, KICK, OPEN_HAT, SNARE, TOM_HI, TOM_LO, TOM_MID, type NoteEvent, type TrackId } from "./types";

// 곡 데이터를 짧게 적기 위한 표기. 편곡은 모두 직접 했다(퍼블릭 도메인 원곡).
//   음:   "G4/1 r/0.5 D5/0.5"  — 음이름+옥타브(#, b), '/' 뒤는 길이(박). r = 쉼표
//   화음: "G3+B3+D4/2"          — '+'로 묶으면 같은 시각에 울린다
//   드럼: "K...S...|K.K.S..." — 한 글자 = 16분음표, '|'는 보기용. K킥 S스네어 h하이햇 o오픈햇 C크래시 1·2·3 탐(낮음·중간·높음)

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function midiOf(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`음이름을 읽을 수 없음: ${name}`);
  return 12 * (Number(m[3]) + 1) + STEP[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
}

/** 음 줄 하나를 박 위치가 붙은 이벤트로 바꾼다. 끝 박도 돌려준다. */
export function line(track: TrackId, text: string, start = 0): { notes: NoteEvent[]; end: number } {
  const notes: NoteEvent[] = [];
  let beat = start;
  for (const tok of text.trim().split(/\s+/)) {
    const [pitch, durText] = tok.split("/");
    const dur = Number(durText);
    if (!(dur > 0)) throw new Error(`길이를 읽을 수 없음: ${tok}`);
    if (pitch !== "r") for (const p of pitch.split("+")) notes.push({ beat, dur, midi: midiOf(p), track });
    beat += dur;
  }
  return { notes, end: beat };
}

const DRUM: Record<string, number> = { K: KICK, S: SNARE, h: HAT, o: OPEN_HAT, C: CRASH, "1": TOM_LO, "2": TOM_MID, "3": TOM_HI };

/** 드럼 줄(16분음표 격자) → 이벤트. 여러 줄을 겹쳐 쓴다. */
export function drums(text: string, start = 0): NoteEvent[] {
  const notes: NoteEvent[] = [];
  let i = 0;
  for (const ch of text.replace(/[|\s]/g, "")) {
    if (DRUM[ch] !== undefined) notes.push({ beat: start + i * 0.25, dur: 0.1, midi: DRUM[ch], track: "drums" });
    else if (ch !== ".") throw new Error(`드럼 글자를 읽을 수 없음: ${ch}`);
    i++;
  }
  return notes;
}
