/**
 * 앱 상태 — settings / game / session 3-레이어 (TRD §3.2)
 * 전역 싱글톤으로 사용합니다.
 * 순수 알고리즘 함수(shuffle, buildLevel0Questions, buildLevel1Queue)도
 * 여기서 export — DOM 의존 없음, 단독 import 가능.
 */

import { DEFAULT_SETTINGS, SCAFFOLD_FADE_RATIO } from './config.js';
import { VOWELS, LEVEL0_ROUNDS } from '../data/vowels.js';

function initialGame() {
  return {
    phase: 'idle',      // 'idle' | 'level0' | 'level1' | 'onboarding' | 'end'
    mode: 'all',        // 'all' | 'sound' | 'shape' — 이번 세션 플레이 모드 (startGame에서 설정)
    // Level 0
    l0Questions: [],    // 이번 세션 Level 0 문항 (셔플 후 추출)
    l0Idx: 0,           // 현재 문항 인덱스
    l0Correct: 0,       // 정답 수
    // Level 1
    l1Queue: [],        // 10개 모음 셔플 후 l1Count개 추출 큐
    l1Idx: 0,
    l1Correct: 0,
    // 공통
    answered: false,    // 현재 문항 답변 완료 여부 (중복 탭 방지)
    scaffoldLevel: 0,   // 0 | 1 — 0=아이콘+레이블+예시, 1=아이콘+레이블
    dragDone: false,    // 드래그 온보딩 완료 여부 (sound 모드는 온보딩 없음 → false)
  };
}

export const state = {
  settings: { ...DEFAULT_SETTINGS },
  game: initialGame(),
  session: {
    startedAt: 0,       // Date.now() — 세션 시작 타임스탬프
  },
};

export function resetGame() {
  state.game = initialGame();
}

export function startSession() {
  state.session.startedAt = Date.now();
}

/* ===== 순수 알고리즘 (TRD §9.1~9.2, §9.4) ===== */

/** Fisher–Yates 셔플 — 원본을 제자리에서 섞고 같은 배열을 반환 */
export function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Level 0 문항 풀 구성 (TRD §9.1)
 * LEVEL0_ROUNDS 셔플 후 vowelCount개 추출 — 정답 모음 세션 내 중복 없음.
 * 각 문항에 choices(정답 + 오답 3개 셔플) 추가.
 */
export function buildLevel0Questions(vowelCount) {
  const shuffled = shuffle([...LEVEL0_ROUNDS]);
  const selected = shuffled.slice(0, vowelCount);
  return selected.map(r => ({
    ...r,
    choices: shuffle([r.answer, ...r.distractors]),
  }));
}

/**
 * Level 1 모음 큐 구성 (TRD §9.2) — 10개 모음 셔플 후 count개 추출
 * count = state.settings.l1Count (5 | 10, 기본 5) — 10이면 전체 1회 순환 (기존 동작)
 * @param {number} count
 */
export function buildLevel1Queue(count) {
  return shuffle([...VOWELS]).slice(0, count);
}

/**
 * Level 1 비계 단계 산출 (TRD §9.4, 2단 비계) — 문항 인덱스(0-based) 기준
 * 전반(idx < ⌊total/2⌋) → 0 (아이콘+레이블+예시) / 후반 ⌈total/2⌉ → 1 (아이콘+레이블)
 * @returns {0|1}
 */
export function getScaffoldLevel(idx, total) {
  return idx >= Math.floor(total * SCAFFOLD_FADE_RATIO) ? 1 : 0;
}

/**
 * 글자 보여주기 문항 수 산출 (TRD §9.5·§9.6) — 설정값(l0RevealCount·l1RevealCount)을 0 ~ total로 보정
 * 저장값은 그대로 두고 쓸 때만 상한 적용 — 문항 수를 10→5→10으로 바꿔도 원래 X 유지.
 * 손상된 저장값(음수·비정수·비숫자)은 fallback으로 대체. idx < 반환값이면 글자 표시, 이후는 음성 전용.
 * @param {*} value 설정 저장값
 * @param {number} total 문항 수
 * @param {number} fallback 기본값 (L0_REVEAL_DEFAULT | L1_REVEAL_DEFAULT)
 * @returns {number}
 */
export function getRevealCount(value, total, fallback) {
  const n = Number.isInteger(value) && value >= 0 ? value : fallback;
  return Math.min(n, total);
}
