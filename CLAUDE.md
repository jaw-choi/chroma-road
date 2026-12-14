# 넷마블네오 2026 인턴십 AI 활용 테스트 — 게임 프로젝트

마감: **2026-12-17(목) 23:59**. 계획: `docs/PLAN.md`. 진행 기록: `docs/DEV_LOG.md`.

## 절대 규칙 (어기면 불합격 사유)
- 이 기간에 새로 만든 결과물만. **예전 프로젝트(RollSnow, Project-GGD, VibeCoding2D 등)의 코드·에셋을 복사하지 않는다.** 경험과 절차만 참고한다.
- 게임은 크롬에서 **오프라인 + 더블클릭(file://)** 으로 실행돼야 한다. CDN, fetch로 외부 요청, 외부 링크, 팝업, 다운로드 유도 금지.
- 회사 리소스팩(`../Downloads/[리소스팩]...`)은 과제 용도로만 쓴다. 리소스팩 원본을 따로 공개하거나 git 원격 저장소에 올리지 않는다.
- 결과 HTML에는 회사 아트 리소스와 인게임 튜토리얼이 반드시 들어간다. 플레이 분량은 10~20분.
- git: 커밋은 **작게**(기능 하나, 확인 하나 단위) 나눈다. `npm run check`와 pre-commit 훅을 통과한 커밋은 **로컬에 자동으로** 쌓는다. push도 자동으로 `origin`(GitHub `jaw-choi/chroma-road`, **public**)에 한다. 마일스톤이 끝나면 올린 커밋 목록을 보고한다(2026-12-14 사용자 결정 "push 자동 진행"). push 전에는 `git status`와 훅으로 회사 리소스·개인정보가 없는지 확인한다.
- 자동 진행: `docs/GOALS.md`의 마일스톤을 순서대로 진행하고 검증 기준으로 스스로 확인한다. 마일스톤마다 보고하고, 기획 결정이 필요한 갈림길에서만 멈춘다.
- 저장소가 public이므로 **회사 리소스(GLB, PNG, WebP, JSON, 맵), 안내문 PDF, `dist/`, `docs/ai_log_raw/`는 절대 커밋하지 않는다.** 리소스는 리소스팩 폴더에서 직접 import하고, 추적되는 폴더로 복사하지 않는다. 커밋 전 `git status`로 확인한다.

## 기술 스택
- three.js(npm, 로컬 번들) + TypeScript + Vite + `vite-plugin-singlefile` → `dist/index.html` 하나에 모든 리소스(base64)를 넣는다.
- 물리 엔진은 쓰지 않는다. 충돌은 `map_*_voxels.bin.gz`의 블록 배열과 AABB로 판정한다.
- 텍스처는 `NearestFilter`를 쓴다. 동작은 팩에 든 클립만 쓰고, 타격 시점은 `hit_time_sec`, 이펙트는 `fx_events.json`을 따른다.
- 사운드는 WebAudio로 합성한다(외부 음원 파일 없음). 저장은 localStorage만 쓴다.

## 작업 방식
- 기능 하나를 작게 만들고, **커밋 전에 `npm run check`**(빌드 + 오프라인 크롬 file:// 자동 검사 + `dist/check.png` 스크린샷)를 통과시킨다. 새 기능은 `?selftest` 결과와 `tools/check.mjs` 검사 항목에 추가한다.
- 새로 클론하면 `git config core.hooksPath .githooks`로 커밋 보호 장치를 켠다.
- **진행 기록:** 기능이나 결정이 하나 끝날 때마다 `npm run check -- --snap <번호_이름>`으로 화면을 남기고, `docs/PROGRESS.md`에 시간순 항목(무엇을 / 왜 / 검증 수치 / 이미지 / 회고 메모: 잘된 점, 문제와 해결, AI 활용)을 추가한다. 이미지(`docs/progress/img/`)는 회사 아트가 찍혀 있어 로컬에만 둔다. 마감 전에 이 기록으로 회고록 `docs/RETRO.md`와 기획안 PDF를 만든다.
- 수치(HP, 데미지, 스폰 수, 쿨다운)는 `src/data/balance.ts` 한곳에 모은다. 하드코딩하지 않는다.
- 완료 기준은 "빌드된 단일 HTML에서 동작함"이다. 개발 서버에서만 동작하는 것은 완료가 아니다.
- 중요한 결정은 `docs/DEV_LOG.md`에 한 줄로 남긴다. 기획안 PDF와 AI 기록 MD의 재료가 된다.
- `docs/ai_log_raw/`에는 대화 원본(jsonl)을 보관한다. 개인정보가 들어 있으니 **절대 그대로 제출하지 않는다.** 정리하고 마스킹해서 MD로 만든다.
- 이 폴더 밖에서 연 세션도 파일은 모두 절대경로 `D:\netmable_game_develop\...`에 쓴다.
