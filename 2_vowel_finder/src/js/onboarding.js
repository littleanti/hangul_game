/**
 * 드래그 온보딩 1스텝 (PRD §7.4, TRD §5.2)
 * ㅏ 카드 1장 + 목표 네모 칸 (이동 거리 ≈ 화면 폭 20%).
 * 점선 화살표 + TTS "이쪽으로 끌어봐요!" 안내.
 * 스냅 성공 → 완료 애니메이션 → finishGame()(result.js: 세션 기록 저장 → end-screen).
 * 스냅 실패(±20dp 초과) → 카드 원위치 + 재시도 안내.
 */

import { state } from './state.js';
import { speak } from './tts.js';
import { playCorrect } from './sound.js';
import { goTo } from './ui.js';
import { initDrag } from './drag.js';
import { finishGame } from './result.js';

const GUIDE_TEXT = '이쪽으로 끌어봐요!';
const RETRY_TEXT = '조금만 더! 네모 칸까지 끌어봐요!';

/** 드래그 온보딩 시작 */
export function initOnboarding() {
  const g = state.game;
  g.phase = 'onboarding';
  g.answered = false;
  goTo('drag-onboarding');

  const card = document.getElementById('ob-card');
  const target = document.getElementById('ob-target');
  card.classList.remove('correct', 'snapping', 'dragging');
  card.style.transform = '';
  target.classList.remove('done', 'hover-active');
  document.getElementById('ob-feedback').textContent = GUIDE_TEXT;

  initDrag(card, [{ id: 'target', el: target }], {
    canDrag: () => g.phase === 'onboarding' && !g.answered,
    onDrop() {
      g.answered = true;
      completeOnboarding();
    },
    onMiss() {
      // 카드 원위치 복귀는 drag.js resetCard가 수행 — 재시도 안내만
      document.getElementById('ob-feedback').textContent = RETRY_TEXT;
      speak(RETRY_TEXT);
    },
  });

  speak(GUIDE_TEXT);
}

/** 스냅 성공 — 완료 애니메이션 + 칭찬 → 완료 화면 */
function completeOnboarding() {
  document.getElementById('ob-target').classList.add('done');
  document.getElementById('ob-card').classList.add('correct');
  document.getElementById('ob-feedback').textContent = '참 잘했어요!';
  playCorrect();
  speak('참 잘했어요!');
  setTimeout(() => {
    if (state.game.phase !== 'onboarding') return; // 도중 이탈 가드
    state.game.dragDone = true;
    finishGame();
  }, 900);
}
