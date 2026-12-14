import { buildSong, rep } from "./build";

// 그리그, 「페르 귄트」 모음곡 1번 중 산속 마왕의 궁전 (1875, 퍼블릭 도메인). 직접 편곡.
// 앞 4마디는 낮은 음역에서 탐이 걸어 들어오고, 뒤 4마디는 한 옥타브 위에서 하이햇·크래시가 더해진다.
// 원곡의 점점 빨라지는 느낌은 게임의 템포 기어(앞서 가면 1.25·1.5배)가 맡는다.
const BM = "B3+D4+F#4", CS = "C#4+F4+G#4", CN = "C4+E4+G4", DM = "A3+D4+F#4", FS = "A#3+C#4+F#4";
const pizz = (a: string, b: string) => `${a}/0.5 r/0.5 ${b}/0.5 r/0.5 ${a}/0.5 r/0.5 ${b}/0.5 r/0.5`;
const ch = (a: string, b = a) => `${a}/0.5 r/1.5 ${b}/0.5 r/1.5`;
const LOW = [
  "B3/0.5 C#4/0.5 D4/0.5 E4/0.5 F#4/0.5 D4/0.5 F#4/1",
  "F4/0.5 C#4/0.5 F4/1 E4/0.5 C4/0.5 E4/1",
  "B3/0.5 C#4/0.5 D4/0.5 E4/0.5 F#4/0.5 D4/0.5 F#4/0.5 B4/0.5",
  "A4/0.5 F#4/0.5 D4/0.5 F#4/0.5 A4/2",
];
const up = (bar: string) => bar.replace(/([A-G][#b]?)(\d)/g, (_, n: string, o: string) => `${n}${Number(o) + 1}`);

export const GRIEG = buildSong({
  id: "grieg",
  title: "산속 마왕의 궁전",
  composer: "E. 그리그",
  bpm: 104,
  metersPerBeat: 1.75,
  bars: {
    melody: [...LOW, up(LOW[0]), up(LOW[1]), up(LOW[2]), "A5/0.5 F#5/0.5 D5/0.5 C#5/0.5 B4/2"],
    chord: [ch(BM), ch(CS, CN), ch(BM), ch(DM), ch(BM), ch(CS, CN), ch(BM), ch(FS, BM)],
    bass: [pizz("B2", "F#2"), pizz("C#3", "C3"), pizz("B2", "F#2"), pizz("D3", "A2"), pizz("B2", "F#2"), pizz("C#3", "C3"), pizz("B2", "F#2"), pizz("F#2", "B2")],
  },
  drums: [
    rep("K.......K.......", 4).concat(rep("K...K...K...K...", 4)),
    rep("....S.......S...", 8),
    rep("1.2.1.2.1.2.3.3.", 3).concat(["1.2.1.2.3.3.3.3."], rep("1.2.1.2.1.2.3.3.", 3), ["3.3.2.2.1.1.1.1."]),
    rep("................", 4).concat(rep("h.h.h.h.h.h.h.h.", 4)),
    rep("................", 4).concat(["C..............."], rep("................", 3)),
  ],
});
