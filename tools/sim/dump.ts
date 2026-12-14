// 코스 덤프(조사용): 스테이지의 지면 높이와 타일을 JSON으로 출력한다. 실행: npm run dump -- <스테이지id>
import { loadCourse } from "./course";
import { ALL_RUNS } from "../../src/game/stages";
import { PROGRESSION } from "../../src/data/balance";

const id = process.argv[2] ?? "grieg";
const stage = ALL_RUNS.find((s) => s.id === id)!;
const c = await loadCourse(stage);
const ground = Array.from({ length: c.grid.width }, (_, x) => c.grid.groundTop(x));
const tiles = c.tiles.map((t) => ({ x0: t.x0, len: t.len, y: t.y, color: t.color, pillar: t.pillar, bar: Math.floor(t.beat / PROGRESSION.beatsPerBar), active: c.schedule[Math.floor(t.beat / PROGRESSION.beatsPerBar) % c.schedule.length] === t.color }));
console.log(JSON.stringify({ id, ground, tiles, startX: c.startX, goalX: c.goalX }));
