// 제출물 모으기: 검사를 통과한 빌드와 AI 기록 MD, 기획안 PDF를 submit/에 모은다(영상은 직접 녹화해 넣는다).
// 실행: npm run submit  (check → ailog → plan:pdf → 이 스크립트)
import { copyFileSync, existsSync, readdirSync, statSync } from "node:fs";

copyFileSync("dist/index.html", "submit/크로마로드.html");
const want = ["크로마로드.html", "AI_과정_기록.md", "기획안.pdf"];
const have = readdirSync("submit");
for (const f of have) console.log(`  ${f}  ${(statSync(`submit/${f}`).size / 1024 / 1024).toFixed(2)}MB`);
const missing = want.filter((f) => !existsSync(`submit/${f}`));
if (!have.some((f) => f.endsWith(".mp4"))) console.log("  (플레이 영상 MP4는 아직 없음 — docs/VIDEO.md 참고해 녹화 후 submit/에 넣기)");
console.log(missing.length ? `✗ 빠진 제출물: ${missing.join(", ")}` : "✓ 제출물 3종 준비됨(게임 HTML, AI 기록 MD, 기획안 PDF)");
process.exitCode = missing.length ? 1 : 0;
