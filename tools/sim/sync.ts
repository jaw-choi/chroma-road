// 자동 박자 맞춤(BarSync) 시나리오 검사: 플레이어 속도를 정해 두고, 곡이 플레이어 위치를 얼마나 빨리 다시 따라잡는지 잰다.
// 게임 물리 없이 위치만 움직인다(봇은 곡을 따라 달리므로 이 검사와 따로 둔다).
import { BarSync } from "../../src/audio/progression";
import { PROGRESSION } from "../../src/data/balance";

const B = PROGRESSION.beatsPerBar;
const SPB = 60 / 116; // 기본 템포 1박(초)
const DT = 1 / 120;

interface Scenario {
  name: string;
  /** 시각 t(초)의 플레이어 속도(기본 템포 대비 배율) */
  rate: (t: number) => number;
  /** 이 시각에 플레이어를 몇 박 뒤로 옮긴다(추락 재시작) */
  knock?: { t: number; beats: number };
  /** 흔들림(멈춤·추락)이 끝난 시각. 이후 몇 마디 만에 맞는지 잰다 */
  after: number;
}

export interface SyncResult {
  name: string;
  /** 흔들림 뒤 어긋남이 0.5박 아래로 돌아오기까지 마디 수(못 돌아오면 -1) */
  recoverBars: number;
  /** 마지막 4마디 평균 어긋남(박) */
  settled: number;
}

function run(sc: Scenario): SyncResult {
  const sync = new BarSync();
  let pb = 0; // 플레이어 위치(박)
  let slot = { t: 0, spb: SPB, bar: 0, hold: false };
  const newBar = (t: number) => {
    const d = sync.decide(pb, t, t, SPB);
    slot = { t, spb: SPB / d.gear, bar: d.songBar, hold: d.hold };
  };
  newBar(0);
  const lags: { t: number; lag: number }[] = [];
  let knocked = false;
  for (let t = 0; t < sc.after + 30; t += DT) {
    if (t >= slot.t + B * slot.spb) {
      newBar(slot.t + B * slot.spb);
      // 마디 첫 박에서의 어긋남
      if (!slot.hold) lags.push({ t, lag: Math.abs(pb - slot.bar * B) });
    }
    pb += (sc.rate(t) * DT) / SPB;
    if (sc.knock && !knocked && t >= sc.knock.t) {
      pb -= sc.knock.beats;
      knocked = true;
    }
  }
  const post = lags.filter((x) => x.t >= sc.after);
  const ok = post.findIndex((x, i) => post.slice(i).every((y) => y.lag < 0.5));
  const tail = lags.slice(-4);
  return { name: sc.name, recoverBars: ok, settled: +(tail.reduce((a, b) => a + b.lag, 0) / tail.length).toFixed(2) };
}

export const SCENARIOS: Scenario[] = [
  { name: "꾸준히 1.3배", rate: () => 1.3, after: 0 },
  { name: "1.0배, 10초에 1.5초 멈춤(놓침)", rate: (t) => (t > 10 && t < 11.5 ? 0 : 1), after: 11.5 },
  { name: "1.2배, 10초에 6박 뒤로(추락)", rate: () => 1.2, knock: { t: 10, beats: 6 }, after: 10 },
  { name: "0.9배로 가다 10초부터 1.4배", rate: (t) => (t < 10 ? 0.9 : 1.4), after: 10 },
];

export const syncResults = () => SCENARIOS.map(run);

if (process.argv[1]?.includes("sync")) {
  const r = syncResults();
  console.table(r);
  const ok = r.every((x) => x.recoverBars >= 0 && x.recoverBars <= 4 && x.settled < 0.25);
  if (!ok) process.exitCode = 1;
  console.log(`${ok ? "✓" : "✗"} 자동 박자 맞춤: 놓침·추락·속도 변화 뒤 ${Math.max(...r.map((x) => x.recoverBars))}마디 안에 정박(0.5박 이내)으로 돌아옴`);
}
