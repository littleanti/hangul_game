<!-- Generated: 2026-04-25 | Updated: 2026-04-25 -->

# four-character_idiom_crossword

## Purpose
한국 사자성어(四字成語) 크로스워드 퍼즐 웹 게임. 순수 Vanilla JS + CSS로 구성된 단일 페이지 앱이며, 별도 빌드 없이 정적 파일 서버로 즉시 실행된다. 한글 IME(입력기) 처리가 핵심 난이도로, 키보드 종류(삼성·Gboard·iOS·PC)에 상관없이 동작하도록 **hidden input의 value를 유일한 기준**으로 삼는 입력 구조를 쓴다.

## Key Files

| File | Description |
|------|-------------|
| `index.html` | 게임 진입점. hidden-input 아키텍처 구조 및 DOM 골격 정의 |
| `app.js` | 게임 핵심 로직. IME 이벤트 처리, 셀 입력/커서 이동, 채점, 힌트/정답 공개 |
| `crossword.js` | 크로스워드 레이아웃 생성 알고리즘. `selectWords`, `generateCrossword` 함수 포함 |
| `data.js` | 사자성어 데이터셋. `SAJASUNGO_DATA` 배열 (word, meaning, hint 구조) |
| `style.css` | 전체 스타일. CSS 변수, 반응형 레이아웃(모바일/태블릿), 셀 상태 애니메이션 |
| `package.json` | `npm start` → `npx http-server . -p 4327 --cors -o` |

## Architecture

### Hidden-Input IME 아키텍처
모든 키보드/IME 이벤트를 단일 `<input id="hidden-input">`으로 수집한다. 셀은 `<div>` + `<span class="cell-char">`으로 표시 전용이며 직접 포커스를 받지 않는다. 이 구조로 한글 IME composition이 셀 전환 시 깨지는 문제를 방지한다.

### 입력 run — value 미러링 (받침 유실 방지의 핵심)
- 칸을 고른 뒤 다른 칸을 고르기 전까지 이어서 친 글자들이 하나의 **입력 run**이다.
- run 동안 `hiddenInput.value`는 **절대 수정하지 않는다.** 타이핑 도중 value를 바꾸면 키보드의 조합 상태가 끊겨 받침이 붙지 않는다 (iOS는 조합 이벤트 자체가 없고, Android는 IME가 조합을 리셋한다).
- 모든 `input` / `compositionend`에서 `syncFromInput()`이 value 전체를 읽어 run 시작 칸부터 차례로 칸에 비춘다 (멱등). 조합 이벤트의 `data`는 키보드마다 달라 쓰지 않는다.
- `parseHangulBuffer(value)`: value를 낱자 키 입력열로 풀었다가 두벌식 규칙으로 다시 조립한다. 정상 입력은 그대로(항등), 조합이 끊겨 `가`+`ㄴ`처럼 들어와도 `간`으로 붙인다.
- 마지막 음절은 "조합 중"(받침이 붙거나 다음 글자로 넘어갈 수 있음)이라 커서가 그 칸에 머문다. `state.userAnswers`에는 즉시 저장한다.
- `resetRun(advance)`: run 확정 + value 비우기. **사용자가 직접 한 동작**(칸·힌트 탭, 버튼, 방향키, Enter)에서만 호출한다.
- run이 처음 덮어쓰는 칸은 원래 내용을 `run.orig`에 기억한다. Backspace로 친 글자를 다 지웠을 때, 원래 정답(초록)이나 힌트 글자였으면 그 글자를 되돌리고 그 밖의 예전 입력은 비운다 (잘못 누른 글자를 지울 때 정답·힌트 글자가 같이 날아가지 않도록).

### 커서 이동
`repositionInput()`: CSS geometry만 변경, IME 세션 유지 (타이핑 도중 안전)  
`focusHidden(advance)`: `resetRun` + 포커스. 사용자 탭/클릭/Enter에서만 호출

## For AI Agents

### Working In This Directory
- 빌드 단계 없음. 파일 수정 후 브라우저 새로고침으로 즉시 확인 가능
- 서버 실행: `npm start` (포트 4327)
- 모바일 테스트 필요 시 같은 Wi-Fi에서 로컬 IP로 접속

### IME 코드 수정 시 주의사항
- 타이핑 경로(`input`·composition 핸들러·`syncFromInput`)에서 `hiddenInput.value`를 쓰지 말 것 — 받침 유실이 재발한다. 예외는 한글이 전혀 없는 입력을 버릴 때뿐
- 칸을 옮기는 코드는 반드시 `resetRun()`을 거칠 것 (`selectCellAt`·`focusHidden`·`deleteAtCursor`가 처리)
- 격자 `touchstart`에서는 포커스만 줄 것. 손가락으로 격자를 밀 때(클릭 없음)도 불리므로 여기서 `resetRun()`을 부르면 커서가 방금 친 글자 칸에 남아 다음 글자가 그 칸을 덮어쓴다
- Tab·Enter·방향키는 `handleNavKey()`로 처리. 조합 중에 keyCode 229로 온 키는 건너뛴다(브라우저가 글자를 확정한 뒤 같은 키를 다시 보낸다 — 여기서 처리하면 글자가 다음 칸에 한 번 더 들어간다)
- value에 남은 공백·영문은 지우지 않고 무시한다 (run이 끝날 때 한꺼번에 비워진다)
- 키보드별 이벤트 차이: 삼성(단어 전체가 한 조합, data 누적) / Gboard·PC(음절마다 조합 종료) / **iOS(조합 이벤트 없음, 삭제+삽입 input만)** — 어느 쪽이든 value만 보면 같다
- 버퍼가 빈 상태의 Backspace만 `keydown`(`deleteAtCursor`)에서 처리하고, 나머지는 브라우저가 value를 지운 뒤 동기화된다

### Testing Requirements
- 자동: 저장소 루트에서 `npm run test:crossword` — 키보드 방식 6종(음절 단위 조합·엄격 리셋·삼성식 단어 조합·iOS식 무조합·낱자 입력·조합 끊김)을 흉내 낸 시나리오(`tests/ime-scenarios.mjs`). IME 코드를 고치면 반드시 돌릴 것. 키보드를 흉내 낸 것이라 실기기 확인을 대신하지는 않는다
- 데스크탑: Chrome에서 기본 동작 확인
- 모바일: Samsung Galaxy (Chrome) + iOS Safari 양쪽 테스트 권장 — 받침 있는 글자(천·석·닭), 받침이 다음 글자로 넘어가는 경우(가나), Backspace
- 모바일 로그 수집 필요 시 `log-server.js` 패턴 참고 (이전 디버깅 이력)

### Common Patterns
- 셀 내용 변경: 항상 `setCellChar(r, c, ch)` 사용, span.textContent 직접 수정 금지
- 타이핑으로 칸 채우기: `syncFromInput()` → `writeRunCell()` — state 저장 + display + 정답 표시 일괄 처리
- 셀 좌표 이동: `state.activeRow / state.activeCol` 변경 후 반드시 `refreshHighlights()` 호출
- 크로스워드 데이터: `state.crossword.grid[r][c].char` (정답), `state.userAnswers[r][c]` (사용자 입력)

## Dependencies

### Internal
모든 스크립트는 전역 스코프 공유 (빌드 없음):
- `data.js` → `SAJASUNGO_DATA` 전역 변수
- `crossword.js` → `selectWords`, `generateCrossword` 전역 함수
- `app.js` → 위 두 파일에 의존, IIFE로 자체 스코프 격리

### External
- `http-server` (devDependency, npx로 설치) — 정적 파일 서빙

## Series Context

본 게임은 7단계 시리즈의 앵커 2(최종 단계)로, `1 ~ 6단계` 게임과 달리 자체 `style.css`를 사용한다.  
1 ~ 6단계 게임의 시작·설정·완료 화면은 `1_chosung_quiz` 디자인 시스템(`tokens.css`, `components.css`, `Jua`/`Gowun Dodum` 폰트)을 공통으로 따른다. 본 게임에 인접 단계 디자인 통합이 필요하다면 상위 `../AGENTS.md § Series UI Design Standard` 참조.

<!-- MANUAL: -->
