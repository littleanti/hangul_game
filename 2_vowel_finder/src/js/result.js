/**
 * 세션 마감 — 기록 저장 + 완료 화면 (PRD §6.1·§9.2, TRD §8.1)
 * 플레이 모드별 진입:
 *   all   — 드래그 온보딩 완료 후 (onboarding.js)
 *   sound — 소리 찾기 마지막 문항 정답 후 (level0.js)
 *   shape — 드래그 온보딩 완료 후 (onboarding.js)
 * 플레이하지 않은 레벨의 정답률은 null — 별점·완료 화면·리더보드에서 제외.
 */

import { state } from './state.js';
import { saveScore, calcStars } from './storage.js';
import { goTo } from './ui.js';

// 완료 화면 피드백 — 종합 정답률 ≥ 80% 축하, 미달 시 해당 모드 반복 권장 (PRD §9.2)
const END_FEEDBACK = {
  all:   { pass: '정말 멋져요! 모음 소리를 모두 익혔어요!', retry: '조금만 더! 소리 찾기를 한 번 더 연습해요!' },
  sound: { pass: '정말 멋져요! 모음 소리를 모두 익혔어요!', retry: '조금만 더! 소리 찾기를 한 번 더 연습해요!' },
  shape: { pass: '정말 멋져요! 세로 모음과 가로 모음을 잘 나눴어요!', retry: '조금만 더! 모양 나누기를 한 번 더 연습해요!' },
};

/** 세션 마감 — 호출부에서 이탈 가드(phase 확인) 후 호출 */
export function finishGame() {
  const g = state.game;
  g.phase = 'end';

  const playedL0 = g.mode !== 'shape';
  const playedL1 = g.mode !== 'sound';
  const l0Total = playedL0 ? (g.l0Questions.length || 1) : 0;
  const l1Total = playedL1 ? (g.l1Queue.length || 1) : 0;
  const l0Acc = playedL0 ? g.l0Correct / l0Total : null;
  const l1Acc = playedL1 ? g.l1Correct / l1Total : null;
  const stars = calcStars(l0Acc, l1Acc, g.dragDone);

  saveScore({
    ts: Date.now(),
    mode: g.mode,
    l0Accuracy: l0Acc,
    l1Accuracy: l1Acc,
    dragDone: g.dragDone,
    durationMs: Date.now() - state.session.startedAt,
    stars,
  });

  const correct = (playedL0 ? g.l0Correct : 0) + (playedL1 ? g.l1Correct : 0);
  renderEndScreen(g.mode, correct / (l0Total + l1Total), stars);
  goTo('end-screen');
}

/** 완료 화면 — 종합 정답률(플레이한 레벨만)·별점 + 모드별 피드백 */
function renderEndScreen(mode, overallAcc, stars) {
  document.getElementById('end-accuracy').textContent = `${Math.round(overallAcc * 100)}%`;

  const starsEl = document.getElementById('end-stars');
  starsEl.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const span = document.createElement('span');
    span.textContent = '★';
    if (i >= stars) span.className = 'off';
    starsEl.appendChild(span);
  }
  starsEl.setAttribute('aria-label', `별 3개 중 ${stars}개`);

  const msg = END_FEEDBACK[mode] || END_FEEDBACK.all;
  document.getElementById('end-feedback').textContent = overallAcc >= 0.8 ? msg.pass : msg.retry;
}
