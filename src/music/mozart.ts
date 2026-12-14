import { buildSong, rep } from "./build";

// 모차르트, 세레나데 13번 G장조 K.525 「아이네 클라이네 나흐트무지크」 1악장 첫 주제 (1787, 퍼블릭 도메인). 직접 편곡.
// 첫 4마디는 원곡 주제, 뒤 4마디는 주제를 마무리하는 편곡 프레이즈. 드럼을 더해 춤곡처럼 몰아간다.
const G = "G3+B3+D4", D7 = "F#3+A3+C4+D4", D = "F#3+A3+D4", AM = "A3+C4+E4";
const stab = (c: string) => `${c}/0.75 r/0.25 ${c}/0.75 r/0.25 ${c}/0.75 r/0.25 ${c}/0.75 r/0.25`;
const half = (a: string, b: string) => `${a}/0.75 r/0.25 ${a}/0.75 r/0.25 ${b}/0.75 r/0.25 ${b}/0.75 r/0.25`;
const eighths = (n1: string, n2 = n1) => `${n1}/0.5 ${n1}/0.5 ${n1}/0.5 ${n1}/0.5 ${n2}/0.5 ${n2}/0.5 ${n2}/0.5 ${n2}/0.5`;

export const MOZART = buildSong({
  id: "mozart",
  title: "아이네 클라이네 나흐트무지크",
  composer: "W. A. 모차르트",
  bpm: 116,
  metersPerBeat: 1.5,
  bars: {
    melody: [
      "G4/1 r/0.5 D4/0.5 G4/1 r/0.5 D4/0.5",
      "G4/0.5 D4/0.5 G4/0.5 B4/0.5 D5/2",
      "C5/1 r/0.5 A4/0.5 C5/1 r/0.5 A4/0.5",
      "C5/0.5 A4/0.5 F#4/0.5 A4/0.5 D4/2",
      "B4/0.5 A4/0.5 G4/0.5 F#4/0.5 E4/1 D4/1",
      "C5/0.5 B4/0.5 A4/0.5 G4/0.5 F#4/1 A4/1",
      "G4/0.5 B4/0.5 A4/0.5 C5/0.5 B4/1 A4/1",
      "G4/3 r/1",
    ],
    chord: [stab(G), stab(G), stab(D7), stab(D), half(G, D), half(AM, D), half(G, D7), stab(G)],
    bass: [eighths("G2"), eighths("G2"), eighths("D2"), eighths("D2"), eighths("G2", "D2"), eighths("A2", "D2"), eighths("G2", "D2"), eighths("G2")],
  },
  drums: [
    [...rep("K.....K.K.......", 7), "K.....K.K...K.K."],
    [...rep("....S.......S...", 7), "....S..........."],
    [...rep("h.h.h.h.h.h.h.h.", 3), "h.h.h.h.h.h.o...", ...rep("h.h.h.h.h.h.h.h.", 3), "h.h.h.h........."],
    ["C...............", ...rep("................", 3), "C...............", "................", "................", "........3.3.2.1."],
  ],
});
