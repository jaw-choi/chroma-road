import { buildSong, rep } from "./build";

// 오펜바흐, 오페레타 「지옥의 오르페우스」 중 지옥의 갤롭(캉캉) (1858, 퍼블릭 도메인). 직접 편곡.
// 쿵-짝 베이스와 뒷박 화음, 매 박 킥과 뒷박 스네어로 드럼을 크게 몰아간다.
const C = "C4+E4+G4", G7 = "B3+D4+F4+G4";
const oomPah = (root: string, ch: string) => `${root}/0.5 ${ch}/0.5 ${root}/0.5 ${ch}/0.5 ${root}/0.5 ${ch}/0.5 ${root}/0.5 ${ch}/0.5`;
const M = [
  "C4/1 D4/0.5 F4/0.5 E4/0.5 D4/0.5 G4/1",
  "G4/1 G4/0.5 A4/0.5 E4/0.5 F4/0.5 D4/1",
  "D4/1 D4/0.5 F4/0.5 E4/0.5 D4/0.5 C4/0.5 C5/0.5",
  "B4/0.5 A4/0.5 G4/0.5 F4/0.5 E4/0.5 D4/0.5 C4/1",
];

export const OFFENBACH = buildSong({
  id: "offenbach",
  title: "지옥의 갤롭 (캉캉)",
  composer: "J. 오펜바흐",
  bpm: 144,
  metersPerBeat: 1.25,
  bars: {
    melody: [...M, M[0], M[1], M[2], "C5/0.5 G4/0.5 E4/0.5 D4/0.5 C4/2"],
    // 화음 트랙은 뒷박만(쿵-짝의 '짝'), 베이스는 앞박만
    chord: [C, G7, G7, C, C, G7, G7, C].map((c) => oomPah("r", c)),
    bass: ["C3", "G2", "G2", "C3", "C3", "G2", "G2", "C3"].map((r) => oomPah(r, "r")),
  },
  drums: [
    rep("K...K...K...K...", 8),
    [...rep("..S...S...S...S.", 7), "..S...S...SSSSSS"],
    [...rep("h.o.h.o.h.o.h.o.", 7), "h.o.h.o........."],
    ["C...............", ...rep("................", 3), "C...............", "................", "................", "............1.2."],
  ],
});
