/**
 * 설정 화면 (M3·M7·M8·M9, TRD §2.3 — state.js·storage.js 의존)
 * TTS·효과음 토글 + 난이도 칩(vowelCount 5/10, l1Count 5/10)
 * + 글자 보여주기 스테퍼(l0RevealCount·l1RevealCount) 바인딩.
 * 변경 즉시 saveSettings() → localStorage 반영 — 새로고침 후에도 유지.
 * vowelCount는 startGame → initLevel0 → buildLevel0Questions(vowelCount),
 * l1Count는 initLevel1 → buildLevel1Queue(l1Count)로 연동,
 * l0RevealCount·l1RevealCount는 각 레벨 renderQuestion의 음성 전용 시작 인덱스로 연동 (TRD §9.5·§9.6).
 */

import { state, getRevealCount } from './state.js';
import { saveSettings } from './storage.js';
import { TTS_AVAILABLE } from './tts.js';
import { L0_REVEAL_DEFAULT, L1_REVEAL_DEFAULT } from './config.js';

// 글자 보여주기 스테퍼 정의 — 레벨별 설정 키·문항 수 키·기본값·DOM id 접두사
const REVEAL = {
  l0: { key: 'l0RevealCount', countKey: 'vowelCount', fallback: L0_REVEAL_DEFAULT },
  l1: { key: 'l1RevealCount', countKey: 'l1Count',    fallback: L1_REVEAL_DEFAULT },
};

/**
 * 설정 토글 (TTS·효과음) — 즉시 저장
 * @param {'ttsEnabled'|'sfxEnabled'} key
 * @param {HTMLElement} el 토글 DOM (.toggle)
 */
export function toggleSetting(key, el) {
  state.settings[key] = !state.settings[key];
  el.classList.toggle('on', state.settings[key]);
  saveSettings();
  if (key === 'ttsEnabled') syncRevealUI(); // TTS OFF면 글자 항상 표시 — 안내 문구 갱신
}

/**
 * 난이도 칩 (Level 0 소리 찾기 모음 수 5/10) — 즉시 저장
 * 글자 보여주기 저장값은 그대로 두고 표시·적용만 새 문항 수로 상한 (getRevealCount)
 * @param {5|10} count
 */
export function selectCount(count) {
  state.settings.vowelCount = count;
  document.querySelectorAll('#count-chips .chip').forEach(chip => {
    chip.classList.toggle('active', Number(chip.dataset.count) === count);
  });
  saveSettings();
  syncRevealUI();
}

/**
 * 난이도 칩 (Level 1 모양 나누기 문항 수 5/10) — 즉시 저장 (M7)
 * @param {5|10} count
 */
export function selectL1Count(count) {
  state.settings.l1Count = count;
  document.querySelectorAll('#l1-count-chips .chip').forEach(chip => {
    chip.classList.toggle('active', Number(chip.dataset.count) === count);
  });
  saveSettings();
  syncRevealUI();
}

/**
 * 글자 보여주기 스테퍼 — 첫 X문항만 글자 표시, 나머지는 ? + 소리만 (즉시 저장)
 * 범위 0 ~ 해당 레벨 문항 수. 0이면 전 문항 음성 전용, 문항 수면 전 문항 글자 표시.
 * @param {'l0'|'l1'} level
 * @param {-1|1} delta
 */
export function stepRevealCount(level, delta) {
  const def = REVEAL[level];
  if (!def) return;
  const max = state.settings[def.countKey];
  const cur = getRevealCount(state.settings[def.key], max, def.fallback);
  state.settings[def.key] = Math.max(0, Math.min(max, cur + delta));
  saveSettings();
  syncRevealUI();
}

/** 글자 보여주기 스테퍼 값·버튼 활성 상태·안내 문구 갱신 (두 레벨 모두) */
function syncRevealUI() {
  const ttsOn = TTS_AVAILABLE && state.settings.ttsEnabled;
  Object.entries(REVEAL).forEach(([level, def]) => {
    const total = state.settings[def.countKey];
    const x = getRevealCount(state.settings[def.key], total, def.fallback);
    const valueEl = document.getElementById(`${level}-reveal-value`);
    const minus = document.getElementById(`${level}-reveal-minus`);
    const plus = document.getElementById(`${level}-reveal-plus`);
    const hint = document.getElementById(`${level}-reveal-hint`);
    if (valueEl) valueEl.textContent = `${x}개`;
    if (minus) minus.disabled = x <= 0;
    if (plus) plus.disabled = x >= total;
    if (hint) hint.textContent = revealHint(level, x, total, ttsOn);
  });
}

/** 안내 문구 — 레벨별 "소리로 찾아요"(소리 찾기) / "소리로 나눠요"(모양 나누기) */
function revealHint(level, x, total, ttsOn) {
  if (!ttsOn) return '소리 듣기가 꺼져 있으면 모든 문제에 글자가 보여요';
  const verb = level === 'l0' ? '소리로 찾아요' : '소리만 듣고 통을 골라요';
  if (x >= total) return `${total}문제 모두 글자가 보여요`;
  if (x === 0) return `${total}문제 모두 ?만 보이고 ${verb}`;
  return `처음 ${x}문제는 글자가 보이고, 나머지 ${total - x}문제는 ?만 보이고 ${verb}`;
}

/** 저장된 설정값을 설정 화면 UI에 반영 (초기 1회 호출) */
export function syncSettingsUI() {
  const ttsToggle = document.getElementById('toggle-tts');
  const sfxToggle = document.getElementById('toggle-sfx');
  if (ttsToggle) ttsToggle.classList.toggle('on', state.settings.ttsEnabled);
  if (sfxToggle) sfxToggle.classList.toggle('on', state.settings.sfxEnabled);
  document.querySelectorAll('#count-chips .chip').forEach(chip => {
    chip.classList.toggle('active', Number(chip.dataset.count) === state.settings.vowelCount);
  });
  document.querySelectorAll('#l1-count-chips .chip').forEach(chip => {
    chip.classList.toggle('active', Number(chip.dataset.count) === state.settings.l1Count);
  });

  // TTS 미지원 브라우저 — 토글 자동 비활성화 (graceful degradation, PRD §9.3)
  if (!TTS_AVAILABLE && ttsToggle) {
    state.settings.ttsEnabled = false;
    ttsToggle.classList.remove('on');
    ttsToggle.style.opacity = '0.4';
    ttsToggle.style.pointerEvents = 'none';
    const hint = document.getElementById('tts-hint');
    if (hint) hint.textContent = '이 기기에서는 소리 읽기를 지원하지 않아요';
  }
  syncRevealUI();
}
