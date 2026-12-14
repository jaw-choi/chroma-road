import { HAT, KICK, SNARE, type NoteEvent, type Song } from "./types";

// 파헬벨 캐논 D장조 (Johann Pachelbel, 1653–1706). 퍼블릭 도메인 곡을 직접 단순 편곡한 데이터.
// 구조: 8화음 반복(화음마다 2박) × 2회 = 32박. 첫 바퀴와 둘째 바퀴의 선율이 다르다.

const BASS = [50, 45, 47, 42, 43, 38, 43, 45]; // D3 A2 B2 F#2 G2 D2 G2 A2
const CHORDS = [
  [57, 62, 66], // D
  [57, 61, 64], // A
  [59, 62, 66], // Bm
  [57, 61, 66], // F#m
  [59, 62, 67], // G
  [57, 62, 66], // D
  [59, 62, 67], // G
  [57, 61, 64], // A
];
const MELODY = [
  [78, 76, 74, 73, 71, 69, 71, 73], // F#5 E5 D5 C#5 B4 A4 B4 C#5
  [74, 73, 71, 69, 67, 66, 67, 64], // D5 C#5 B4 A4 G4 F#4 G4 E4
];

const CHORD_BEATS = 2;
const notes: NoteEvent[] = [];

for (let pass = 0; pass < MELODY.length; pass++) {
  for (let i = 0; i < BASS.length; i++) {
    const beat = (pass * BASS.length + i) * CHORD_BEATS;
    notes.push({ beat, dur: CHORD_BEATS, midi: BASS[i], track: "bass" });
    for (const m of CHORDS[i]) notes.push({ beat, dur: CHORD_BEATS, midi: m, track: "chord" });
    notes.push({ beat, dur: CHORD_BEATS, midi: MELODY[pass][i], track: "melody" });
  }
}

const LOOP_BEATS = MELODY.length * BASS.length * CHORD_BEATS;
for (let b = 0; b < LOOP_BEATS; b++) {
  notes.push({ beat: b, dur: 0.25, midi: b % 2 === 0 ? KICK : SNARE, track: "drums" });
  notes.push({ beat: b + 0.5, dur: 0.1, midi: HAT, track: "drums" });
}

notes.sort((a, b) => a.beat - b.beat);

export const CANON: Song = {
  id: "canon",
  title: "캐논 D장조",
  composer: "요한 파헬벨",
  bpm: 84,
  loopBeats: LOOP_BEATS,
  notes,
};
