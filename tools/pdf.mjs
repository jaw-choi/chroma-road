// 기획안 PDF 만들기: docs/plan/기획안.html → submit/기획안.pdf (헤드리스 크롬 인쇄)
// 확인: 10쪽 이하, 본문 글자 11pt 이상(HTML의 font-size 선언 중 11pt 미만이 없는지)
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SRC = resolve("docs/plan/기획안.html");
const OUT = resolve("submit/기획안.pdf");
const chrome = [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"].find((p) => p && existsSync(p));
if (!chrome) throw new Error("크롬을 찾지 못했습니다(CHROME_PATH)");

mkdirSync("submit", { recursive: true });
rmSync(OUT, { force: true });
spawnSync(chrome, ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--allow-file-access-from-files", `--print-to-pdf=${OUT}`, pathToFileURL(SRC).href], { stdio: "ignore", timeout: 60000 });
if (!existsSync(OUT)) throw new Error("PDF가 만들어지지 않았습니다");

const pdf = readFileSync(OUT, "latin1");
const pages = (pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
const html = readFileSync(SRC, "utf8");
const sizes = [...html.matchAll(/font-size:\s*([\d.]+)pt/g)].map((m) => Number(m[1]));
const small = sizes.filter((s) => s < 11);
const missing = [...html.matchAll(/src="([^"]+)"/g)].map((m) => m[1]).filter((p) => !existsSync(resolve("docs/plan", p)));
console.log(`${OUT}: ${pages}쪽 ${pages <= 10 ? "✓" : "✗ 10쪽 초과"}, 가장 작은 글자 ${Math.min(...sizes)}pt ${small.length ? "✗ 11pt 미만 있음" : "✓"}${missing.length ? `, ✗ 없는 이미지 ${missing.join(", ")}` : ", 이미지 모두 있음 ✓"}`);
process.exitCode = pages <= 10 && !small.length && !missing.length ? 0 : 1;
