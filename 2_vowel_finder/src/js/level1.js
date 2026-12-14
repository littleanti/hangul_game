/**
 * Level 1 — 모음 형태 분류 (PRD §5·§7.3, TRD §9.2·§9.4)
 * 모음 카드 1장 → 세로형 통 / 가로형 통에 탭 또는 드래그로 분류.
 * 비계(scaffold) 0~1단계 (2단): 전반 ⌊N/2⌋ → 아이콘+레이블+예시, 후반 ⌈N/2⌉ → 아이콘+레이블.
 * 음성 전용 페이딩 (TRD §9.6): 첫 X문항(l1RevealCount, 기본 전부)만 카드 글자 표시, 이후는 ? + 소리만.
 */

import { state, buildLevel1Queue, getScaffoldLevel, getRevealCount } from './state.js';
import {
  FEEDBACK_DELAY_CORRECT,
  FEEDBACK_DELAY_WRONG,
  SNAP_FEEDBACK_DELAY,
  L1_REVEAL_DEFAULT,
} from './config.js';
import { speak, TTS_AVAILABLE } from './tts.js';
import { playCorrect, playWrong } from './sound.js';
import { goTo, updateHud } from './ui.js';
import { initDrag, resetCard } from './drag.js';
import { initOnboarding } from './onboarding.js';

let firstTry = true; // 첫 시도 기준 정답률 (level0과 동일 정책)

const HUD_LABEL = '🧺 모양 나누기';
const SHAPE_NAME = { vertical: '세로', horizontal: '가로' };

/** Level 1 시작 — 셔플 후 l1Count개 추출 큐 + 비계 초기화 + 첫 문항 렌더링 */
export function initLevel1() {
  const g = state.game;
  g.phase = 'level1';
  g.l1Queue = buildLevel1Queue(state.settings.l1Count);
  g.l1Idx = 0;
  g.l1Correct = 0;
  g.answered = false;
  g.scaffoldLevel = 0;
  goTo('game-level1');
  renderBucketQuestion(0);
}

/** 문항 렌더링 — 모음 카드 + 세로형/가로형 통 2구역 + 비계 단계 반영 */
export function renderBucketQuestion(idx) {
  const g = state.game;
  g.l1Idx = idx;
  g.answered = false;
  firstTry = true;
  g.scaffoldLevel = getScaffoldLevel(idx, g.l1Queue.length); // 자동 전환 (TRD §9.4)

  const v = g.l1Queue[idx];

  updateHud(`${idx + 1} / ${g.l1Queue.length}`, HUD_LABEL, g.l1Correct);

  const card = document.getElementById('l1-card');
  // ----- 음성 전용 페이딩 (TRD §9.6): 첫 X문항만 글자 표시 — Level 0(§9.5)과 같은 규칙·fallback -----
  // 글자를 숨기면 소리 → 모음 글자 인출 → 모양(세로/가로) 판단을 한 번에 요구 (상위 난이도, 기본 OFF)
  // TTS 불가(설정 OFF·미지원)면 소리 단서가 없으므로 항상 글자 표시
  const audioOnlyStart = getRevealCount(state.settings.l1RevealCount, g.l1Queue.length, L1_REVEAL_DEFAULT);
  const audioOnly = idx >= audioOnlyStart && TTS_AVAILABLE && state.settings.ttsEnabled;
  if (audioOnly) {
    card.textContent = '?';
    card.setAttribute('aria-label', '소리를 듣고 어느 통인지 골라요');
    card.classList.add('audio-only');
  } else {
    card.textContent = v.char;
    card.setAttribute('aria-label', `${v.char} ${v.sound} 카드`);
    card.classList.remove('audio-only');
  }
  card.classList.remove('correct', 'snapping', 'dragging');
  card.style.transform = '';

  // 비계 단계 클래스 — game.css가 scaffold-1에서 .bucket-example 숨김
  document.getElementById('l1-buckets').className = `buckets scaffold-${g.scaffoldLevel}`;
  document.querySelectorAll('#l1-buckets .bucket').forEach(b => {
    b.classList.remove('correct', 'wrong', 'shake', 'hover-active');
  });

  document.getElementById('l1-feedback').textContent = '';

  // 탭과 드래그 병행 — 카드를 통으로 끌어도 분류 가능 (PRD §5 Level 1)
  initDrag(card, [
    { id: 'vertical',   el: document.getElementById('bucket-vertical') },
    { id: 'horizontal', el: document.getElementById('bucket-horizontal') },
  ], {
    canDrag: () => g.phase === 'level1' && !g.answered,
    onDrop(zoneId) {
      // 스냅 흡착 600ms 후 정오답 판정 (TRD §5.4)
      g.answered = true;
      setTimeout(() => {
        if (g.phase !== 'level1') return;
        judge(zoneId, true);
      }, SNAP_FEEDBACK_DELAY);
    },
  });

  speak(v.sound);
}

/** 현재 문항 모음 다시 듣기 (TTS 버튼) */
export function speakCurrentL1() {
  const v = state.game.l1Queue[state.game.l1Idx];
  if (v) speak(v.sound);
}

/**
 * 통 탭 — answered 가드로 중복 탭 방지
 * @param {'vertical'|'horizontal'} shape
 */
export function tapBucket(shape) {
  const g = state.game;
  if (g.phase !== 'level1' || g.answered) return;
  judge(shape, false);
}

/** 정오답 판정 공통 (탭·드래그) */
function judge(shape, viaDrag) {
  const g = state.game;
  const v = g.l1Queue[g.l1Idx];
  const card = document.getElementById('l1-card');
  const bucket = document.getElementById(`bucket-${shape}`);
  const fb = document.getElementById('l1-feedback');

  if (shape === v.shape) {
    // ----- 정답 → 800ms 후 다음 문항 / 완료 시 드래그 온보딩 -----
    g.answered = true;
    if (firstTry) g.l1Correct += 1;
    // 음성 전용 카드였다면 정답 시 글자 공개 — 소리·글자·모양 연결 재강화 (Level 0과 동일)
    if (card.classList.contains('audio-only')) {
      card.classList.remove('audio-only');
      card.textContent = v.char;
      card.setAttribute('aria-label', `${v.char} ${v.sound} 카드`);
    }
    card.classList.add('correct');
    bucket.classList.add('correct');
    playCorrect();
    fb.textContent = `딩동댕! ${v.char}는 ${SHAPE_NAME[shape]} 모음이에요!`;
    updateHud(`${g.l1Idx + 1} / ${g.l1Queue.length}`, HUD_LABEL, g.l1Correct);

    setTimeout(() => {
      if (g.phase !== 'level1') return;
      bucket.classList.remove('correct');
      const next = g.l1Idx + 1;
      if (next < g.l1Queue.length) {
        renderBucketQuestion(next);
      } else {
        initOnboarding(); // Level 1 완료 → goTo('drag-onboarding')
      }
    }, FEEDBACK_DELAY_CORRECT);
  } else {
    // ----- 오답: 통 흔들기 + 카드 원위치(드래그) → 1200ms 후 재시도 -----
    g.answered = true;
    firstTry = false;
    bucket.classList.add('wrong', 'shake');
    if (viaDrag) resetCard(card);
    playWrong();
    fb.textContent = '음… 다른 통에 들어갈 것 같아요!';

    setTimeout(() => {
      if (g.phase !== 'level1') return;
      bucket.classList.remove('wrong', 'shake');
      fb.textContent = '';
      g.answered = false;
    }, FEEDBACK_DELAY_WRONG);
  }
}
