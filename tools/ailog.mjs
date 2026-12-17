// AI 과정 기록 MD 만들기: 대화 원본(jsonl)을 시간순으로 읽어 프롬프트·AI 답변·도구 사용 요약을 남기고 개인정보를 가린다.
// 실행: npm run ailog
//   docs/ai_log_raw/*.jsonl → docs/ai_log_raw/AI_과정_기록_전체본.md (로컬 보관)
//   docs/AI_과정_기록.md(핵심 프롬프트 정리본) → submit/AI_과정_기록.md (제출)
// 원본에는 개인정보가 있으므로 원본은 커밋·제출하지 않고, 이 스크립트의 결과만 제출한다.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { execSync } from "node:child_process";

const RAW = "docs/ai_log_raw";
const OUT = `${RAW}/AI_과정_기록_전체본.md`;
const CURATED = "docs/AI_과정_기록.md";
const SUBMIT = "submit/AI_과정_기록.md";

/** 가릴 것: 이메일, 전화번호, 계정 이름, 사용자 폴더 경로. 계정 이름은 git 설정에서 읽어 목록에 넣는다 */
const git = (k) => {
  try {
    return execSync(`git config ${k}`, { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
};
const SECRET_WORDS = [git("user.name"), git("user.email").split("@")[0], ...(process.env.AILOG_MASK ?? "").split(",")].filter((w) => w && w.length >= 3);
function mask(text) {
  let t = text
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[이메일]")
    .replace(/\b01[016789][- ]?\d{3,4}[- ]?\d{4}\b/g, "[전화번호]")
    .replace(/C:\\Users\\[^\\\s"']+/gi, "C:\\Users\\[사용자]")
    .replace(/\/c\/Users\/[^/\s"']+/gi, "/c/Users/[사용자]");
  for (const w of SECRET_WORDS) t = t.split(w).join("[계정]");
  // 과제와 무관한 다른 작업과 예전 프로젝트 이름(안내문: 전형과 무관한 내용은 삭제·마스킹)
  t = t.replace(/[\w-]*edr-ai-triage-lab[\w-]*/gi, "[다른 작업 폴더]").replace(/\bEDR\b/g, "[다른 작업]").replace(/Project-GGD|\bGGD\b/g, "[예전 프로젝트]");
  t = t.replace(/RollSnow|VibeCoding2D|bit ?saver/gi, "[예전 프로젝트]");
  return t;
}

/** 시스템이 붙인 안내(system-reminder 등)는 대화가 아니라서 뺀다 */
// 다른 모델로 넘어갈 때 앱이 붙이는 인계문은 대화가 아니므로 실제 사용자 문장("User message:" 뒤)만 남긴다.
const stripHandoff = (s) => (/^Context handoff/.test(s) ? (s.split(/\nUser message:\n/)[1] ?? "") : s);
const stripSystem = (s) => stripHandoff(s)
    .replace(/<t3_context[\s\S]*?<\/t3_context>/g, "")
    .replace(/\[Attached file "([^"]+)" is saved at: [^\]]+\]/g, "")
    .replace(/\[File: ([^;\]]+);[^\]]*\]/g, "(첨부: $1)").replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "").replace(/<(command-[\w-]+|local-command-stdout)>[\s\S]*?<\/\1>/g, "").trim();

const toolLine = (p) => {
  const i = p.input ?? {};
  if (p.name.startsWith("codex:")) return `\`${p.name}\` ${i.description}`;
  const what = i.description ?? i.file_path ?? i.pattern ?? i.query ?? "";
  if (p.name === "AskUserQuestion") return null; // 질문은 아래에서 따로 보여 준다
  if (p.name === "mcp__t3-code__send_to_user") return null;
  return `\`${p.name}\` ${what}`.trim();
};

const files = readdirSync(RAW).filter((f) => f.endsWith(".jsonl")).sort();
const seen = new Set();
const rows = [];
// Codex 세션(rollout jsonl)을 Claude 기록과 같은 모양으로 바꾼다. 앱이 붙인 환경 정보와 이전 대화 인계문은 뺀다.
const codexSkip = /^(<environment_context|<user_instructions|Context handoff|\[Historical|# AGENTS\.md)/;
function fromCodex(o, f, n) {
  const p = o.payload ?? {};
  if (o.type !== "response_item") return null;
  const base = { uuid: `${f}:${n}`, timestamp: o.timestamp, agent: "Codex" };
  if (p.type === "message" && p.role === "user") {
    const text = (p.content ?? []).map((c) => c.text ?? "").join("").trim();
    if (!text || codexSkip.test(text)) return null;
    return { ...base, type: "user", message: { content: [{ type: "text", text }] } };
  }
  if (p.type === "message" && p.role === "assistant") {
    const text = (p.content ?? []).map((c) => c.text ?? "").join("").trim();
    return text && !codexSkip.test(text) ? { ...base, type: "assistant", message: { content: [{ type: "text", text }] } } : null;
  }
  if (p.type === "custom_tool_call" || p.type === "function_call") {
    const raw = String(p.input ?? p.arguments ?? "").replace(/\s+/g, " ").slice(0, 110);
    return { ...base, type: "assistant", message: { content: [{ type: "tool_use", name: `codex:${p.name}`, input: { description: raw } }] } };
  }
  return null;
}
for (const f of files) {
  let n = 0;
  for (const line of readFileSync(join(RAW, f), "utf8").split("\n")) {
    if (!line.trim()) continue;
    if (f.startsWith("codex_")) {
      const r = fromCodex(JSON.parse(line), f, n++);
      if (r) rows.push(r);
      continue;
    }
    let o = JSON.parse(line);
    // AI가 작업하는 동안 보낸 프롬프트는 첨부(queued_command)로 남는다
    if (o.type === "attachment" && o.attachment?.type === "queued_command" && !o.isSidechain) {
      const prompt = o.attachment.prompt;
      const text = typeof prompt === "string" ? prompt : (prompt ?? []).map((c) => c.text ?? "").join("");
      if (text.startsWith("<task-notification")) continue;
      o = { uuid: o.uuid, timestamp: o.timestamp, type: "user", message: { content: text } };
    }
    if ((o.type !== "user" && o.type !== "assistant") || o.isSidechain || seen.has(o.uuid)) continue;
    seen.add(o.uuid);
    rows.push(o);
  }
}
rows.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));

const out = [];
const stats = { prompts: 0, answers: 0, tools: {} };
let pendingTools = [];
const flushTools = () => {
  if (!pendingTools.length) return;
  out.push(`<details><summary>도구 사용 ${pendingTools.length}건</summary>\n\n${pendingTools.map((t) => `- ${t}`).join("\n")}\n\n</details>\n`);
  pendingTools = [];
};
let lastDay = "";

for (const o of rows) {
  const day = String(o.timestamp).slice(0, 10);
  const time = new Date(o.timestamp).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Seoul" });
  if (day !== lastDay) {
    flushTools();
    out.push(`\n## ${day}\n`);
    lastDay = day;
  }
  const content = typeof o.message?.content === "string" ? [{ type: "text", text: o.message.content }] : (o.message?.content ?? []);
  if (o.type === "user") {
    if (o.isCompactSummary) {
      flushTools();
      out.push(`> _(${time}) 대화가 길어져 앞부분을 AI가 요약하고 이어서 진행함_\n`);
      continue;
    }
    for (const p of content) {
      if (p.type === "text") {
        const text = stripSystem(p.text);
        if (!text || o.isMeta) continue;
        flushTools();
        stats.prompts++;
        out.push(`### 🧑 프롬프트 (${time})\n\n${mask(text).split("\n").map((l) => `> ${l}`).join("\n")}\n`);
      } else if (p.type === "tool_result") {
        const r = typeof p.content === "string" ? p.content : (p.content ?? []).map((c) => c.text ?? "").join("");
        const m = /Your questions have been answered: ([\s\S]*?)\. You can now continue/.exec(r);
        if (m && m[1].startsWith('"')) {
          flushTools();
          stats.prompts++;
          out.push(`### 🧑 선택지 답변 (${time})\n\n${mask(m[1]).split('", "').map((l) => `> - ${l.replace(/^"|"$/g, "")}`).join("\n")}\n`);
        }
      } else if (p.type === "document") {
        flushTools();
        out.push(`> _(첨부: 과제 안내문 PDF)_\n`);
      }
    }
  } else {
    for (const p of content) {
      if (p.type === "text" && p.text.trim()) {
        flushTools();
        stats.answers++;
        out.push(`**🤖 ${o.agent ?? "Claude"} (${time})**\n\n${mask(p.text.trim())}\n`);
      } else if (p.type === "tool_use") {
        stats.tools[p.name] = (stats.tools[p.name] ?? 0) + 1;
        if (p.name === "AskUserQuestion") {
          flushTools();
          const qs = (p.input?.questions ?? []).map((q) => `- **${q.question}**\n${q.options.map((op) => `  - ${op.label}: ${op.description}`).join("\n")}`).join("\n");
          out.push(`**🤖 Claude가 선택지로 질문 (${time})**\n\n${mask(qs)}\n`);
        } else if (p.name === "mcp__t3-code__send_to_user") {
          flushTools();
          out.push(`**🤖 Claude (${time}, 제안서)**\n\n${mask(p.input?.message ?? "")}\n`);
        } else {
          const line = toolLine(p);
          if (line) pendingTools.push(mask(line).replace(/\n/g, " "));
        }
      }
    }
  }
}
flushTools();

const toolTable = Object.entries(stats.tools).sort((a, b) => b[1] - a[1]).map(([n, c]) => `| ${n} | ${c} |`).join("\n");
const head = `# AI 과정 기록 — ECHO DUEL (초기 기획: 크로마 로드)

넷마블네오 2026 인턴십 AI 활용 테스트. 작업 시작부터 끝까지 AI와 나눈 대화를 시간순으로 정리했습니다.

## 사용한 AI 도구

| 도구 | 용도 |
|---|---|
| Claude Code (모델: Claude Opus 5.5), T3 Code 앱에서 실행 | 기획 토론, 초기 게임(크로마 로드)과 엔진, 2.5D 이동·공중 공격·달리기, 조작 변경, 문서와 제출 자동화. 로컬 저장소의 파일 읽기·쓰기와 터미널 명령을 AI가 직접 실행 |
| Codex (OpenAI), T3 Code 앱에서 실행 | 장르 전환(액션 → 과거의 나와 결투), 결투 시뮬레이션, 습관 학습 AI, 패링·저장·리플레이, 30전 캠페인 |
| (AI가 만든) 자동 완주 시뮬레이션·오프라인 크롬 검사 스크립트 | AI가 작성한 검증 도구. 30전 완주, 저장 복원 프레임 일치, 오프라인 실행을 자동 확인 |

외부 생성형 이미지·음악 AI는 쓰지 않았습니다. 효과음은 코드(WebAudio)로 합성합니다.

## 정리 방식
- 원본: Claude Code와 Codex 대화 기록(jsonl). 원본은 제출하지 않습니다. 같은 기간 이 과제와 무관한 Codex 세션(다른 작업)은 넣지 않았습니다.
- 남긴 것: 사용자 프롬프트 전부, AI 답변 글 전부, AI가 선택지로 물은 질문과 답, AI가 실행한 도구(명령·파일)는 한 줄 요약.
- 뺀 것: 도구 실행 결과(빌드 로그 등), AI 내부 추론, 시스템 안내문.
- 가린 것: 이메일, 전화번호, 계정 이름, 사용자 폴더 경로.
- 통계: 프롬프트·답변 ${stats.prompts}개, AI 답변 ${stats.answers}개, 도구 사용 ${Object.values(stats.tools).reduce((a, b) => a + b, 0)}건.

| 도구 이름 | 사용 횟수 |
|---|---|
${toolTable}
`;
mkdirSync("submit", { recursive: true });
writeFileSync(OUT, head + out.join("\n"));
const leaks = (head + out.join("\n")).match(/[\w.+-]+@[\w-]+\.[\w.]+/g);
console.log(`${OUT} 작성: 프롬프트 ${stats.prompts}, 답변 ${stats.answers}, 도구 ${Object.values(stats.tools).reduce((a, b) => a + b, 0)}${leaks ? ` — 이메일 남음: ${leaks.length}` : ""}`);
// 제출본의 인용은 대화 원본에 있는 문장이어야 한다(… 로 줄인 부분은 조각마다 확인).
const curated = readFileSync(CURATED, "utf8");
const squash = (t) => t.replace(/[>\s]+/g, "");
const source = squash(out.filter((b) => b.startsWith("### 🧑")).join("\n"));
const missing = curated.split("\n").filter((l) => l.startsWith("> ")).flatMap((l) => l.slice(2).split("…")).map(squash).filter((q) => q && !source.includes(q));
if (missing.length || mask(curated) !== curated) {
  console.error("✗ 제출본 확인 필요:", missing.length ? "원본에 없는 인용 " + missing.join(" | ") : "가려야 할 내용이 있음");
  process.exit(1);
}
writeFileSync(SUBMIT, curated);
console.log(`${SUBMIT} 작성: 인용 원문 일치, 마스킹 대상 없음`);
