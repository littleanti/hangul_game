/**
 * 앱 전역 상수 — 순수 상수만 (의존성 없음, 최하위 모듈)
 */

// 드래그 자성 스냅 반경 (dp) — Stage 2 자모 슬롯 드래그와 동일 반경 유지 (TRD §5.2)
export const SNAP_RADIUS = 20;

// Level 0 기본 출제 모음 수 (설정 vowelCount 기본값)
export const L0_COUNT_DEFAULT = 5;

// Level 1 기본 출제 문항 수 (설정 l1Count 기본값) — 10이면 10개 모음 전체 1회 순환
export const L1_COUNT_DEFAULT = 5;

// Level 1 비계(scaffold) 페이딩 — 후반 구간 비율 (TRD §9.4, 2단 비계)
//   1단계 시작 인덱스 = Math.floor(전체 문항 수 * SCAFFOLD_FADE_RATIO)
//   전반(idx < 시작): 0단계 (아이콘 + 통 이름 레이블 + 예시 모음)
//   후반(idx >= 시작): 1단계 (아이콘 + 통 이름 레이블 — 예시 모음 숨김)
//   5문항 기준: idx 0~1 = 0단계, idx 2~4(3문항) = 1단계 / 10문항 기준: idx 0~4 = 0단계, idx 5~9 = 1단계
export const SCAFFOLD_FADE_RATIO = 0.5;

// Level 0 음성 전용 페이딩 — 글자 보여주기 문항 수 기본값 (TRD §9.5, 설정 l0RevealCount)
//   전반(idx < X): 글자 카드 + TTS  /  후반(idx >= X): TTS만 (카드는 물음표 ? placeholder)
//   X = state.settings.l0RevealCount (0 ~ vowelCount) — 0이면 전 문항 음성 전용, X ≥ 문항 수면 전 문항 글자 표시
//   기본 2 → 5문항이면 1~2번 글자 표시, 3~5번(3문항) 음성 전용
//   TTS 불가(설정 OFF 또는 Web Speech API 미지원) 시 페이딩 비활성화 — 카드 항상 표시
export const L0_REVEAL_DEFAULT = 2;

// Level 1 음성 전용 페이딩 — 글자 보여주기 문항 수 기본값 (TRD §9.6, 설정 l1RevealCount)
//   규칙은 Level 0과 같음 (첫 X문항만 글자, 나머지는 ? + 소리만 듣고 세로/가로 분류)
//   기본 10 = Level 1 최대 문항 수 → 5·10문항 모두 전 문항 글자 표시 (페이딩 없음, 기존 동작)
//   소리→글자 모양 인출 + 분류를 한 번에 요구하는 상위 난이도라 보호자가 켜는 opt-in
export const L1_REVEAL_DEFAULT = 10;

// 플레이 모드 (시작 화면 버튼 3개 — 탭 즉시 해당 모드 시작, 완료 화면 "다시 하기"는 같은 모드 반복)
//   all   = 소리 찾기 → 모양 나누기 → 드래그 온보딩 (기존 전체 흐름)
//   sound = 소리 찾기만 / shape = 모양 나누기 → 드래그 온보딩
export const PLAY_MODES = ['all', 'sound', 'shape'];

// 피드백 타이밍 (ms) — TRD §5.4
export const FEEDBACK_DELAY_CORRECT = 800;   // 정답 탭 → 다음 문항
export const FEEDBACK_DELAY_WRONG   = 1200;  // 오답 탭 → 재시도 허용
export const SNAP_FEEDBACK_DELAY    = 600;   // 스냅 성공 → 정오답 판정

// 리더보드 세션 기록 최대 보존 수 (최신 N건 유지, TRD §8.1)
export const SCORE_MAX = 20;

// 설정 기본값 (TRD §3.2 settings 레이어)
export const DEFAULT_SETTINGS = {
  ttsEnabled: true,            // TTS 켜기/끄기
  sfxEnabled: true,            // 효과음 켜기/끄기
  vowelCount: L0_COUNT_DEFAULT, // Level 0 출제 모음 수 (5 | 10)
  l1Count: L1_COUNT_DEFAULT,    // Level 1 출제 문항 수 (5 | 10, 기본 5)
  l0RevealCount: L0_REVEAL_DEFAULT, // Level 0 글자 보여주기 문항 수 (0 ~ vowelCount, 기본 2)
  l1RevealCount: L1_REVEAL_DEFAULT, // Level 1 글자 보여주기 문항 수 (0 ~ l1Count, 기본 10 = 전부)
};
