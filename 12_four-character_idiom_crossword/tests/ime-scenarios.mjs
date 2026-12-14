/* Keyboard (IME) scenarios for the crossword's hidden-input typing path.
   Run from the repo root with `npm run test:crossword` (see tests/run.mjs).

   Drives the real page in Chromium through Blink's IME pipeline (CDP Input.imeSetComposition /
   Input.insertText) and through composition-less edits (execCommand) to model these keyboards:
     - androidSyl       : per-syllable composition (commitText + setComposingText), IME tolerant of app edits
     - androidSylStrict : same, but the IME resets its composer when the app changes the text under it
     - samsungWord      : whole word kept in one composition (cumulative compositionupdate)
     - ios              : no composition events — delete + insertText replacement; keyboard resets on app edits
     - rawJamo          : no composing at all, every jamo arrives as its own insertText
     - flakyReset       : per-syllable IME that loses its composing state before every final consonant

   These are models of how each keyboard talks to the page, not the keyboards themselves:
   a pass here does not replace trying a real phone. */

export default async function runImeScenarios(page, baseUrl) {
  const URL = baseUrl;

  // The puzzle is random. Seed Math.random (a new seed per page load) so every run sees the same puzzles
  // and a failure can be reproduced.
  await page.addInitScript(() => {
    const n = Number(sessionStorage.getItem('__seed') || 1);
    sessionStorage.setItem('__seed', String(n + 1));
    let a = Math.imul(n, 0x9E3779B9) >>> 0;
    Math.random = () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  });
  const cdp = await page.context().newCDPSession(page);

  // ---------- independent 2-set Hangul model (the "keyboard") ----------
  const CHO = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
  const JUNG = ['ㅏ','ㅐ','ㅑ','ㅒ','ㅓ','ㅔ','ㅕ','ㅖ','ㅗ','ㅘ','ㅙ','ㅚ','ㅛ','ㅜ','ㅝ','ㅞ','ㅟ','ㅠ','ㅡ','ㅢ','ㅣ'];
  const JONG = ['','ㄱ','ㄲ','ㄳ','ㄴ','ㄵ','ㄶ','ㄷ','ㄹ','ㄺ','ㄻ','ㄼ','ㄽ','ㄾ','ㄿ','ㅀ','ㅁ','ㅂ','ㅄ','ㅅ','ㅆ','ㅇ','ㅈ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
  const VV = { 'ㅗㅏ':'ㅘ','ㅗㅐ':'ㅙ','ㅗㅣ':'ㅚ','ㅜㅓ':'ㅝ','ㅜㅔ':'ㅞ','ㅜㅣ':'ㅟ','ㅡㅣ':'ㅢ' };
  const CC = { 'ㄱㅅ':'ㄳ','ㄴㅈ':'ㄵ','ㄴㅎ':'ㄶ','ㄹㄱ':'ㄺ','ㄹㅁ':'ㄻ','ㄹㅂ':'ㄼ','ㄹㅅ':'ㄽ','ㄹㅌ':'ㄾ','ㄹㅍ':'ㄿ','ㄹㅎ':'ㅀ','ㅂㅅ':'ㅄ' };
  const inv = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k]));
  const VVi = inv(VV), CCi = inv(CC);
  const keysOf = str => {              // word → 2-set keystrokes
    const out = [];
    for (const ch of str) {
      const code = ch.charCodeAt(0) - 0xAC00;
      if (code < 0 || code > 11171) { out.push(ch); continue; }
      out.push(CHO[Math.floor(code / 588)]);
      const v = JUNG[Math.floor(code / 28) % 21]; out.push(...(VVi[v] || v));
      const t = JONG[code % 28]; if (t) out.push(...(CCi[t] || t));
    }
    return out;
  };
  class Sim {
    constructor() { this.reset(); }
    reset() { this.cho = ''; this.jung = ''; this.jong = ''; }
    text() {
      if (this.cho && this.jung) return String.fromCharCode(0xAC00 + (CHO.indexOf(this.cho) * 21 + JUNG.indexOf(this.jung)) * 28 + JONG.indexOf(this.jong));
      return this.cho || this.jung || '';
    }
    key(j) {                           // returns text committed by this keystroke
      let committed = '';
      const flush = () => { committed += this.text(); this.reset(); };
      if (JUNG.includes(j)) {
        if (this.cho && !this.jung) this.jung = j;
        else if (this.cho && this.jung && !this.jong) { if (VV[this.jung + j]) this.jung = VV[this.jung + j]; else { flush(); this.jung = j; } }
        else if (this.cho && this.jung && this.jong) {
          const sp = CCi[this.jong]; let carry;
          if (sp) { this.jong = sp[0]; carry = sp[1]; } else { carry = this.jong; this.jong = ''; }
          flush(); this.cho = carry; this.jung = j;
        }
        else if (!this.cho && this.jung) { if (VV[this.jung + j]) this.jung = VV[this.jung + j]; else { flush(); this.jung = j; } }
        else this.jung = j;
      } else {
        if (!this.cho && !this.jung) this.cho = j;
        else if (!(this.cho && this.jung)) { flush(); this.cho = j; }
        else if (!this.jong) { if (JONG.indexOf(j) > 0) this.jong = j; else { flush(); this.cho = j; } }
        else if (CC[this.jong + j]) this.jong = CC[this.jong + j];
        else { flush(); this.cho = j; }
      }
      return committed;
    }
    backspace() {                      // true if a jamo of the composing syllable was removed
      if (this.jong) { this.jong = CCi[this.jong] ? CCi[this.jong][0] : ''; return true; }
      if (this.jung) { this.jung = VVi[this.jung] ? VVi[this.jung][0] : ''; return true; }
      if (this.cho) { this.cho = ''; return true; }
      return false;
    }
  }

  // ---------- page helpers ----------
  const val = () => page.evaluate(() => document.getElementById('hidden-input').value);
  const exec = (cmd, arg) => page.evaluate(([c, a]) => document.execCommand(c, false, a), [cmd, arg || null]);
  const compose = text => cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  const commit = text => cdp.send('Input.insertText', { text });
  const wordCells = () => page.evaluate(() => {
    const cells = [...document.querySelectorAll('.cell.active, .cell.highlighted')];
    cells.sort((a, b) => (a.dataset.row - b.dataset.row) || (a.dataset.col - b.dataset.col));
    return cells.map(d => {
      const s = d.querySelector('.cell-char');
      return {
        r: +d.dataset.row, c: +d.dataset.col,
        t: s.classList.contains('cell-char-preview') ? '' : s.textContent,
        active: d.classList.contains('active'),
        cls: ['correct', 'wrong', 'revealed'].filter(k => d.classList.contains(k)).join('+'),
      };
    });
  });
  const shown = async () => (await wordCells()).map(c => c.t || '_').join('');
  const activeIdx = async () => (await wordCells()).findIndex(c => c.active);
  const answer = () => page.evaluate(() => {
    const li = document.querySelector('.clue-item.active .clue-text');
    const d = SAJASUNGO_DATA.find(x => x.hint === li.textContent);
    return d ? d.word : null;
  });
  const clickCell = async (r, c) => { await page.click(`.cell[data-row="${r}"][data-col="${c}"]`); };
  const fresh = async () => { await page.goto(URL, { waitUntil: 'load' }); await page.waitForSelector('.cell.active'); };

  // ---------- keyboards ----------
  const keyboards = {
    // Per-syllable composition. strict=true: IME drops its composer when the app edited the text under it.
    androidSyl: (strict) => {
      const sim = new Sim(); let believed = '';
      const sync = async () => {
        const actual = await val();
        if (actual === believed + sim.text()) return;
        if (strict) { const t = sim.text(); if (t) await commit(t); sim.reset(); }
        believed = (await val()).slice(0, (await val()).length - sim.text().length);
      };
      return {
        async key(j) {
          await sync();
          const committed = sim.key(j);
          if (committed) { await commit(committed); believed += committed; }
          await compose(sim.text());
          await sync();
        },
        async backspace() {
          await sync();
          if (sim.backspace()) await compose(sim.text());
          else if (believed) { await exec('delete'); believed = believed.slice(0, -1); }
          else await page.keyboard.press('Backspace');
        },
        async restart() { sim.reset(); believed = await val(); },
      };
    },
    // Whole word stays in one composition; compositionupdate data grows ("천" → "천고" → "천고마").
    samsungWord: () => {
      const sim = new Sim(); let done = '';
      const sync = async () => { if ((await val()) !== done + sim.text()) { sim.reset(); done = ''; } };
      return {
        async key(j) { await sync(); done += sim.key(j); await compose(done + sim.text()); },
        async backspace() {
          await sync();
          if (sim.backspace()) await compose(done + sim.text());
          else if (done) { done = done.slice(0, -1); await compose(done); }
          else await page.keyboard.press('Backspace');
        },
        async restart() { sim.reset(); done = ''; },
      };
    },
    // iOS: no composition events. Each keystroke deletes the syllable in progress and inserts the new text.
    ios: () => {
      const sim = new Sim(); let believed = '';
      const sync = async () => { const a = await val(); if (a !== believed) { sim.reset(); believed = a; } };
      return {
        async key(j) {
          await sync();
          const before = sim.text();
          const committed = sim.key(j);
          if (before) { await exec('delete'); believed = believed.slice(0, -before.length); }
          const ins = committed + sim.text();
          await exec('insertText', ins); believed += ins;
        },
        async backspace() {
          await sync();
          const before = sim.text();
          if (before && sim.backspace()) {
            await exec('delete'); believed = believed.slice(0, -before.length);
            if (sim.text()) { await exec('insertText', sim.text()); believed += sim.text(); }
          } else await page.keyboard.press('Backspace'), believed = await val();
        },
        async restart() { sim.reset(); believed = await val(); },
      };
    },
    // No IME composing at all: every jamo is inserted as-is.
    rawJamo: () => ({
      async key(j) { await exec('insertText', j); },
      async backspace() { await page.keyboard.press('Backspace'); },
      async restart() {},
    }),
    // Per-syllable IME that loses its composing state right before each final consonant
    // (models an IME reset in the middle of a syllable).
    flakyReset: () => {
      const sim = new Sim();
      return {
        async key(j) {
          if (!JUNG.includes(j) && sim.cho && sim.jung && !sim.jong) { await commit(sim.text()); sim.reset(); }
          const committed = sim.key(j);
          if (committed) await commit(committed);
          await compose(sim.text());
        },
        async backspace() { if (sim.backspace()) await compose(sim.text()); else await page.keyboard.press('Backspace'); },
        async restart() { sim.reset(); },
      };
    },
  };
  const makers = {
    androidSyl: () => keyboards.androidSyl(false),
    androidSylStrict: () => keyboards.androidSyl(true),
    samsungWord: keyboards.samsungWord,
    ios: keyboards.ios,
    rawJamo: keyboards.rawJamo,
    flakyReset: keyboards.flakyReset,
  };
  const typeWord = async (kb, word) => { for (const j of keysOf(word)) await kb.key(j); };

  // ---------- scenarios ----------
  const WORDS = ['간다라마', '가나다라', '닭값없음', '읽어앉아', '과외원위', '천고마비', '일석이조'];
  const results = {};
  const fail = [];
  const check = (kbName, name, got, want) => {
    const ok = got === want;
    (results[kbName] = results[kbName] || []).push(`${ok ? 'ok ' : 'FAIL'} ${name}: ${got}${ok ? '' : ' (want ' + want + ')'}`);
    if (!ok) fail.push(`${kbName} / ${name}`);
  };

  for (const kbName of Object.keys(makers)) {
    // 1. plain typing of 4-syllable strings into the auto-selected word
    for (const w of WORDS) {
      await fresh();
      const kb = makers[kbName]();
      await typeWord(kb, w);
      check(kbName, `type ${w}`, await shown(), w);
    }

    // 2. the real answer → 확인 → every cell correct (state, not just display)
    await fresh();
    {
      const kb = makers[kbName](), ans = await answer();
      await typeWord(kb, ans);
      await page.click('#check-btn');
      const cells = await wordCells();
      check(kbName, `answer ${ans} → 확인`, cells.map(c => c.cls || '-').join(','), 'correct,correct,correct,correct');
    }

    // 3. wrong word → 확인 → every cell is counted as filled (state saved for all 4, incl. the last)
    await fresh();
    {
      const kb = makers[kbName]();
      await typeWord(kb, '힣힣힣힣');
      await page.click('#check-btn');
      const cells = await wordCells();
      check(kbName, 'filled state after 확인', cells.map(c => (c.cls ? 'F' : '-')).join(''), 'FFFF');
    }

    // 4. backspace walks back through what was typed, then typing continues
    await fresh();
    {
      const kb = makers[kbName]();
      await typeWord(kb, '간다라');
      const steps = [];
      for (let i = 0; i < 12 && (await shown()) !== '____'; i++) { await kb.backspace(); steps.push(await shown()); }
      check(kbName, 'backspace to empty', await shown(), '____');
      check(kbName, 'backspace monotonic', String(steps.every((s, i) => i === 0 || s.replace(/_/g, '').length <= steps[i - 1].replace(/_/g, '').length)), 'true');
      await typeWord(kb, '밤밥');
      check(kbName, 'retype after backspace', await shown(), '밤밥__');
    }

    // 5. start in the middle of the word, and tap away / back mid-syllable
    await fresh();
    {
      const kb = makers[kbName]();
      const cells = await wordCells();
      await clickCell(cells[2].r, cells[2].c); await kb.restart();
      const now = await wordCells();
      const same = now.length === 4 && now[2].active;      // tapped cell may belong to a crossing word
      if (same) {
        await typeWord(kb, '달밤');
        check(kbName, 'start at 3rd cell', await shown(), '__달밤');
      } else (results[kbName] = results[kbName] || []).push('skip start at 3rd cell (crossing word picked)');
    }
    await fresh();
    {
      const kb = makers[kbName]();
      const cells = await wordCells();
      await typeWord(kb, '간');                       // syllable still in progress
      await clickCell(cells[3].r, cells[3].c); await kb.restart();
      await clickCell(cells[0].r, cells[0].c); await kb.restart();
      const back = await wordCells();
      const sameWord = back.length === 4 && back[0].r === cells[0].r && back[0].c === cells[0].c && back[3].r === cells[3].r && back[3].c === cells[3].c;
      if (sameWord) {
        check(kbName, 'in-progress syllable survives tap away', await shown(), '간___');
        await typeWord(kb, '밥');
        check(kbName, 'retype over tapped cell', await shown(), '밥___');
      } else (results[kbName] = results[kbName] || []).push('skip tap-away (crossing word picked)');
    }

    // 6. typing past the end of the word
    await fresh();
    {
      const kb = makers[kbName]();
      await typeWord(kb, '간다라마밥');
      const s = await shown();
      check(kbName, 'overflow keeps first 3', s.slice(0, 3), '간다라');
    }
  }


  // ---------- more scenarios: gestures, undo, navigation keys ----------
  const cellAt = (r, c) => page.evaluate(([r, c]) => {
    const d = document.querySelector(`.cell[data-row="${r}"][data-col="${c}"]`), s = d.querySelector('.cell-char');
    return { t: s.textContent, preview: s.classList.contains('cell-char-preview'), active: d.classList.contains('active'),
             cls: ['correct', 'wrong', 'revealed'].filter(k => d.classList.contains(k)).join('+') };
  }, [r, c]);
  const pan = (r, c) => page.evaluate(([r, c]) => {
    document.querySelector(`.cell[data-row="${r}"][data-col="${c}"]`).dispatchEvent(new Event('touchstart', { bubbles: true }));
  }, [r, c]);
  const eraseTyped = async kb => { for (let i = 0; i < 8 && (await val()) !== ''; i++) await kb.backspace(); };
  const activeClue = () => page.evaluate(() => { const li = document.querySelector('.clue-item.active'); return li.dataset.number + li.dataset.direction; });
  const focusId = () => page.evaluate(() => document.activeElement.id);
  const watchKeys = () => page.evaluate(() => {
    window.__keys = [];
    document.getElementById('hidden-input').addEventListener('keydown', e => window.__keys.push(`${e.key}:${e.keyCode}:${e.isComposing}`), true);
  });
  const notes = [];

  for (const kbName of Object.keys(makers)) {
    // 7. panning the grid (touchstart, no click) must not cut the run
    await fresh();
    {
      const kb = makers[kbName](), cells = await wordCells();
      await typeWord(kb, '간다');
      await pan(cells[3].r, cells[3].c);
      await typeWord(kb, '라마');
      check(kbName, 'pan mid-word', await shown(), '간다라마');
    }

    // 8. typing over a hint cell, then undoing with Backspace, brings the hint back
    await fresh();
    {
      const kb = makers[kbName](), ans = await answer(), cells = await wordCells();
      await page.click('#hint-btn'); await kb.restart();
      const before = await cellAt(cells[0].r, cells[0].c);
      await typeWord(kb, '힣');
      const during = await cellAt(cells[0].r, cells[0].c);
      await eraseTyped(kb);
      const after = await cellAt(cells[0].r, cells[0].c);
      check(kbName, 'hint cell: overwrite then undo', `${before.t}/${before.cls} ${during.t}/${during.cls} ${after.t}/${after.cls}`,
        `${ans[0]}/revealed 힣/ ${ans[0]}/revealed`);
    }

    // 9. same for a cell that was already marked correct
    await fresh();
    {
      const kb = makers[kbName](), ans = await answer(), cells = await wordCells();
      await typeWord(kb, ans);
      await page.click('#check-btn');
      await clickCell(cells[1].r, cells[1].c); await kb.restart();
      await typeWord(kb, '힣');
      const during = await cellAt(cells[1].r, cells[1].c);
      await eraseTyped(kb);
      const after = await cellAt(cells[1].r, cells[1].c);
      check(kbName, 'correct cell: overwrite then undo', `${during.t}/${during.cls} ${after.t}/${after.cls}`, `힣/ ${ans[1]}/correct`);
    }

    // 10. Tab / arrow / Enter pressed while a syllable is still composing
    if (kbName !== 'ios' && kbName !== 'rawJamo') {
      await fresh(); await watchKeys();
      {
        const kb = makers[kbName](), cells = await wordCells(), clue0 = await activeClue();
        await typeWord(kb, '간');
        await page.keyboard.press('Tab'); await page.waitForTimeout(150); await kb.restart();
        notes.push(`${kbName} Tab keydown: ${await page.evaluate(() => window.__keys.join(' '))}`);
        const c0 = await cellAt(cells[0].r, cells[0].c);
        check(kbName, 'Tab mid-syllable', `${await focusId()} moved=${(await activeClue()) !== clue0} ${c0.t}`, 'hidden-input moved=true 간');
        await typeWord(kb, '밥');
        check(kbName, 'type after Tab', (await shown())[0], '밥');
      }
      await fresh();
      {
        const kb = makers[kbName](), cells = await wordCells();
        await typeWord(kb, '간');
        await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150); await kb.restart();
        await typeWord(kb, '밥');
        const a = await cellAt(cells[0].r, cells[0].c), b = await cellAt(cells[1].r, cells[1].c);
        check(kbName, 'ArrowRight mid-syllable', a.t + b.t, '간밥');
      }
      await fresh();
      {
        const kb = makers[kbName](), ans = await answer();
        await typeWord(kb, ans.slice(0, 2));
        await page.keyboard.press('Enter'); await page.waitForTimeout(150); await kb.restart();
        const cs = await wordCells();
        check(kbName, 'Enter mid-syllable', cs.map(c => c.cls || '-').join(',') + ' active=' + cs.findIndex(c => c.active), 'correct,correct,-,- active=2');
        await typeWord(kb, ans.slice(2));
        check(kbName, 'type after Enter', await shown(), ans);
      }
    }
  }

  // 10b. an old unchecked guess is NOT brought back: typing over it and undoing leaves the cell empty
  await fresh();
  {
    const kb = makers.rawJamo(), cells = await wordCells();
    await typeWord(kb, '힣');
    await clickCell(cells[0].r, cells[0].c);            // ends the run; 힣 stays as a plain guess
    const before = await cellAt(cells[0].r, cells[0].c);
    await typeWord(kb, '밥');
    await eraseTyped(kb);
    const after = await cellAt(cells[0].r, cells[0].c);
    check('extra', 'old guess: overwrite then undo', `${before.t}/${before.cls} [${after.t}]/${after.cls}`, '힣/ []/');
  }
  // 11. double final consonant: only the half that carries over is previewed in the next cell
  await fresh();
  {
    const cells = await wordCells();
    await exec('insertText', '갋');
    const nx = await cellAt(cells[1].r, cells[1].c);
    check('extra', 'preview of ㄼ', `${nx.t}/${nx.preview}`, 'ㅂ/true');
  }
  // 12. a 천지인 dot after a syllable does not settle it; a plain consonant does
  await fresh();
  {
    const ans = await answer(), cells = await wordCells();
    await exec('insertText', ans[0]);
    const a = await cellAt(cells[0].r, cells[0].c);
    await exec('insertText', 'ㆍ');
    const b = await cellAt(cells[0].r, cells[0].c);
    await exec('delete'); await exec('insertText', 'ㄸ');
    const c = await cellAt(cells[0].r, cells[0].c);
    check('extra', 'ㆍ does not settle', `${a.cls}|${b.cls}|${c.cls}`, '||correct');
  }
  // 13. keys with no composition at all (desktop)
  await fresh();
  {
    const kb = makers.rawJamo(), ans = await answer();
    await typeWord(kb, ans);
    await page.keyboard.press('Enter');
    let cs = await wordCells();
    check('extra', 'Enter (no composition)', cs.map(c => c.cls || '-').join(','), 'correct,correct,correct,correct');
    await page.keyboard.press('Backspace');
    check('extra', 'Backspace on empty buffer', await shown(), ans.slice(0, 3) + '_');
    await page.keyboard.press('Backspace');
    cs = await wordCells();
    check('extra', 'Backspace moves back', (await shown()) + ' active=' + cs.findIndex(c => c.active), ans.slice(0, 2) + '__ active=2');
    await page.keyboard.press('ArrowLeft');
    cs = await wordCells();
    check('extra', 'ArrowLeft', 'active=' + cs.findIndex(c => c.active), 'active=1');
    const clue0 = await activeClue();
    await page.keyboard.press('Tab');
    check('extra', 'Tab (no composition)', `${await focusId()} moved=${(await activeClue()) !== clue0}`, 'hidden-input moved=true');
    // a space typed after a syllable stays in the buffer but is ignored
    await typeWord(kb, '간'); await exec('insertText', ' '); await typeWord(kb, '밥');
    check('extra', 'space ignored', (await shown()).slice(0, 2), '간밥');
  }

  return { results, failed: fail, notes };
}
