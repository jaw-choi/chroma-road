// 제출물 모으기: 검사를 통과한 빌드와 AI 기록 MD, 기획안 PDF를 submit/에 모은다(영상은 직접 녹화해 넣는다).
// 실행: npm run submit  (check → ailog → plan:pdf → 이 스크립트)
import { copyFileSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";

// 개발용 테스트 모드가 켜진 채로 제출하지 않게 막는다
if (/TEST_MODE_DEFAULT = true/.test(readFileSync("src/data/balance.ts", "utf8"))) {
  console.error("✗ src/data/balance.ts의 TEST_MODE_DEFAULT가 true입니다. 제출 전에 false로 바꾸고 다시 빌드하세요.");
  process.exit(1);
}

copyFileSync("dist/index.html", "submit/ECHO_DUEL.html");
const want = ["ECHO_DUEL.html", "AI_과정_기록.md", "기획안.pdf"];
// 안내문: 압축 파일·실행 파일은 제출 불가, 예전 게임 빌드는 섞지 않는다
for (const f of readdirSync("submit"))
  if (/\.(zip|exe|bat|msi)$/i.test(f) || f === "크로마로드.html") {
    rmSync(`submit/${f}`);
    console.log(`  제거: ${f}`);
  }
const have = readdirSync("submit");
for (const f of have) console.log(`  ${f}  ${(statSync(`submit/${f}`).size / 1024 / 1024).toFixed(2)}MB`);
const missing = want.filter((f) => !existsSync(`submit/${f}`));
if (!have.some((f) => f.endsWith(".mp4"))) console.log("  (플레이 영상 MP4는 아직 없음 — docs/VIDEO.md 참고해 녹화 후 submit/에 넣기)");
console.log(missing.length ? `✗ 빠진 제출물: ${missing.join(", ")}` : "✓ 제출물 3종 준비됨(게임 HTML, AI 기록 MD, 기획안 PDF)");
process.exitCode = missing.length ? 1 : 0;
