/* =========================================================
   사자성어 크로스워드 — app.js
   Hidden-input architecture: one <input id="hidden-input">
   captures all keyboard / IME events. Cell divs use a
   <span class="cell-char"> for display only.
   The input's value is the single source of truth while typing:
   it is never modified mid-word, and every input event mirrors
   the whole value onto the cells (see "typing run").
   ========================================================= */

(function () {
  'use strict';

  /* ---------- Hangul tables (두벌식 기준) ---------- */
  var CHO  = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
  var JUNG = ['ㅏ','ㅐ','ㅑ','ㅒ','ㅓ','ㅔ','ㅕ','ㅖ','ㅗ','ㅘ','ㅙ','ㅚ','ㅛ','ㅜ','ㅝ','ㅞ','ㅟ','ㅠ','ㅡ','ㅢ','ㅣ'];
  var JONGSEONG = ['','ㄱ','ㄲ','ㄳ','ㄴ','ㄵ','ㄶ','ㄷ','ㄹ','ㄺ','ㄻ','ㄼ','ㄽ','ㄾ','ㄿ','ㅀ','ㅁ','ㅂ','ㅄ','ㅅ','ㅆ','ㅇ','ㅈ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
  // 두 번 눌러 만드는 겹모음 / 겹받침
  var JUNG_PAIR = { 'ㅗㅏ':'ㅘ', 'ㅗㅐ':'ㅙ', 'ㅗㅣ':'ㅚ', 'ㅜㅓ':'ㅝ', 'ㅜㅔ':'ㅞ', 'ㅜㅣ':'ㅟ', 'ㅡㅣ':'ㅢ' };
  var JONG_PAIR = { 'ㄱㅅ':'ㄳ', 'ㄴㅈ':'ㄵ', 'ㄴㅎ':'ㄶ', 'ㄹㄱ':'ㄺ', 'ㄹㅁ':'ㄻ', 'ㄹㅂ':'ㄼ', 'ㄹㅅ':'ㄽ', 'ㄹㅌ':'ㄾ', 'ㄹㅍ':'ㄿ', 'ㄹㅎ':'ㅀ', 'ㅂㅅ':'ㅄ' };
  function invertPairs(pairs) {
    var out = {};
    Object.keys(pairs).forEach(function (k) { out[pairs[k]] = k; });
    return out;
  }
  var JUNG_SPLIT = invertPairs(JUNG_PAIR);
  var JONG_SPLIT = invertPairs(JONG_PAIR);

  /* 음절은 아니지만 한글 입력 도중에 나타나는 문자 — 옛 자모, 조합형 자모, 천지인의 ㆍ·‥ */
  function isPartialHangul(code) {
    return (code >= 0x3164 && code <= 0x318E) || (code >= 0x1100 && code <= 0x11FF) ||
           (code >= 0xA960 && code <= 0xA97F) || (code >= 0xD7B0 && code <= 0xD7FF) ||
           code === 0x00B7 || code === 0x2025;
  }

  /* hidden input의 value 전체를 읽어 "칸에 들어갈 음절 목록 + 아직 음절이 안 된 자모"로 바꾼다.
     - value를 낱자(자모) 키 입력열로 풀었다가 두벌식 규칙으로 다시 조립한다.
       키보드가 이미 조립해 준 글자는 그대로 돌아오고(항등), 키보드의 조합 상태가 중간에 끊겨
       "가" 뒤에 "ㄴ"이 따로 들어온 경우에도 "간"으로 붙는다 (받침 유실 방지).
     - syls: 완성 음절 배열. 마지막 음절은 아직 받침이 붙거나 떨어질 수 있다.
     - pending: 맨 끝에 남은 낱자모(예: 다음 글자의 초성 "ㄱ"). 중간에 낀 낱자모는 버린다. */
  function parseHangulBuffer(raw) {
    var out = [];                       // { ch, syl }
    var cho = '', jung = '', jong = '';
    function flush() {
      if (cho && jung) {
        out.push({
          ch: String.fromCharCode(0xAC00 + (CHO.indexOf(cho) * 21 + JUNG.indexOf(jung)) * 28 + JONGSEONG.indexOf(jong)),
          syl: true
        });
      } else if (cho || jung) {
        out.push({ ch: cho || jung, syl: false });
      }
      cho = jung = jong = '';
    }
    function consonant(c) {
      if (cho && jung) {
        if (!jong && JONGSEONG.indexOf(c) > 0) { jong = c; return; }                 // 받침으로 붙는다
        if (jong && JONG_PAIR[jong + c]) { jong = JONG_PAIR[jong + c]; return; }     // 겹받침
      }
      flush();
      cho = c;
    }
    function vowel(v) {
      if (cho && jung && jong) {
        // 받침(겹받침이면 뒤쪽 하나)이 다음 글자의 초성으로 넘어간다
        var sp = JONG_SPLIT[jong], carry;
        if (sp) { jong = sp[0]; carry = sp[1]; } else { carry = jong; jong = ''; }
        flush();
        cho = carry; jung = v;
        return;
      }
      if (jung) {
        if (JUNG_PAIR[jung + v]) { jung = JUNG_PAIR[jung + v]; return; }             // 겹모음
        flush();
      }
      jung = v;
    }
    function feed(j) {
      var keys, k;
      if (JUNG.indexOf(j) >= 0) {
        keys = JUNG_SPLIT[j] || j;
        for (k = 0; k < keys.length; k++) vowel(keys[k]);
      } else {
        keys = JONG_SPLIT[j] || j;
        for (k = 0; k < keys.length; k++) consonant(keys[k]);
      }
    }

    var s = raw.normalize ? raw.normalize('NFC') : raw;
    var i;
    for (i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code >= 0xAC00 && code <= 0xD7A3) {
        var n = code - 0xAC00;
        feed(CHO[Math.floor(n / 588)]);
        feed(JUNG[Math.floor(n / 28) % 21]);
        if (n % 28) feed(JONGSEONG[n % 28]);
      } else if (code >= 0x3131 && code <= 0x3163) {
        feed(s[i]);
      } else if (isPartialHangul(code)) {
        flush();
        out.push({ ch: s[i], syl: false });
      } else {
        flush();                        // 공백·영문·숫자 등은 조합을 끊고 버린다
      }
    }
    flush();

    var syls = [], pending = '';
    for (i = 0; i < out.length; i++) {
      if (out[i].syl) { syls.push(out[i].ch); pending = ''; }
      else pending += out[i].ch;
    }
    return { syls: syls, pending: pending.slice(-2) };
  }

  /* ---------- typing run ----------
     한 번의 "입력 run" = 칸을 고른 뒤 다른 칸을 고르기 전까지 이어서 친 글자들.
     run 동안 hidden input의 value는 절대 건드리지 않고(키보드 조합 상태 보호),
     value 전체를 run 시작 칸부터 차례로 칸에 비춘다. */
  var MAX_BUFFER = 48;        // 단어 끝을 넘겨 계속 치는 경우의 안전 상한
  var composing = false;      // compositionstart ~ compositionend
  var run = null;             // { pl, start, slots, cells: [{ch, settled}], orig: {}, pendingIdx }
  var resetting = false;      // resetRun이 value를 비우는 동안 동기적으로 끼어드는 input/compositionend 무시
  var previewCell = null;     // 받침 미리 보기를 띄운 다음 칸 { r, c }
  var lastBackspaceAt = -1e9; // keydown에서 Backspace를 처리한 시각 (beforeinput 중복 방지)

  function clearPreview() {
    if (!previewCell) return;
    var pd = getCellDiv(previewCell.r, previewCell.c);
    var ps = pd && pd.querySelector('.cell-char');
    if (ps) {
      ps.textContent = state.userAnswers[previewCell.r][previewCell.c] || '';
      ps.classList.remove('cell-char-preview');
    }
    previewCell = null;
  }

  /* ---------- State ---------- */
  var state = {
    crossword:       null,   // { grid, placements, width, height }
    userAnswers:     null,   // 2-D array of entered chars ('')
    revealed:        null,   // 2-D array of booleans
    activeRow:       -1,
    activeCol:       -1,
    activeDirection: 'across',
    score:           0,
    hintsUsed:       0,
    fullyRevealed:   false   // true after 정답(reveal-all) — blocks win modal/score
  };

  function isModalOpen() {
    return !resultModal.classList.contains('hidden');
  }

  /* ---------- DOM refs ---------- */
  var gridEl       = document.getElementById('crossword-grid');
  var acrossClues  = document.getElementById('across-clues');
  var downClues    = document.getElementById('down-clues');
  var scoreEl      = document.getElementById('score');
  var checkBtn     = document.getElementById('check-btn');
  var hintBtn      = document.getElementById('hint-btn');
  var revealBtn    = document.getElementById('reveal-btn');
  var newGameBtn   = document.getElementById('new-game-btn');
  var resultModal  = document.getElementById('result-modal');
  var resultEmoji  = document.getElementById('result-emoji');
  var resultTitle  = document.getElementById('result-title');
  var resultMsg    = document.getElementById('result-message');
  var modalNewGame = document.getElementById('modal-new-game-btn');
  var wordPopup    = document.getElementById('word-popup');
  var popupNumber  = document.getElementById('popup-number');
  var popupHint    = document.getElementById('popup-hint');
  var hiddenInput  = document.getElementById('hidden-input');

  /* =====================================================
     INIT
     ===================================================== */
  function init() {
    // 이전 판의 입력 run은 버린다 (새 격자에 옛 좌표로 쓰지 않도록)
    run = null;
    previewCell = null;

    var words = selectWords(SAJASUNGO_DATA, 6);
    var cw = generateCrossword(words);
    var tries = 0;
    while (cw.placements.length < 3 && tries++ < 6) {
      words = selectWords(SAJASUNGO_DATA, 6);
      cw = generateCrossword(words);
    }

    state.crossword       = cw;
    state.userAnswers     = make2D(cw.height, cw.width, '');
    state.revealed        = make2D(cw.height, cw.width, false);
    state.activeRow       = -1;
    state.activeCol       = -1;
    state.activeDirection = 'across';
    state.hintsUsed       = 0;
    state.fullyRevealed   = false;

    renderGrid();
    renderClues();
    hideModal();
    hidePopup();

    // Auto-select first placement
    var first = cw.placements.find(function (p) { return p.direction === 'across'; })
             || cw.placements[0];
    if (first) selectPlacement(first);
  }

  function make2D(rows, cols, val) {
    var a = [];
    for (var r = 0; r < rows; r++) {
      a[r] = [];
      for (var c = 0; c < cols; c++) a[r][c] = val;
    }
    return a;
  }

  /* =====================================================
     GRID RENDERING  (span-based, no per-cell inputs)
     ===================================================== */
  function renderGrid() {
    var cw = state.crossword;
    gridEl.innerHTML = '';
    gridEl.style.gridTemplateColumns = 'repeat(' + cw.width  + ', var(--cell-size))';
    gridEl.style.gridTemplateRows    = 'repeat(' + cw.height + ', var(--cell-size))';

    for (var r = 0; r < cw.height; r++) {
      for (var c = 0; c < cw.width; c++) {
        var cell = cw.grid[r][c];
        var div  = document.createElement('div');
        div.className  = 'cell';
        div.dataset.row = r;
        div.dataset.col = c;

        if (cell.char === null) {
          div.classList.add('black');
        } else {
          // Cell number badge
          if (cell.cellNumber) {
            var num = document.createElement('span');
            num.className   = 'cell-number';
            num.textContent = cell.cellNumber;
            div.appendChild(num);
          }
          // Character display span
          var cs = document.createElement('span');
          cs.className = 'cell-char';
          if (state.revealed[r][c]) {
            cs.textContent = cell.char;
            div.classList.add('revealed');
          } else if (state.userAnswers[r][c]) {
            cs.textContent = state.userAnswers[r][c];
          }
          div.appendChild(cs);
          div.addEventListener('click', onCellClick);
        }
        gridEl.appendChild(div);
      }
    }
  }

  /* =====================================================
     CLUES RENDERING
     ===================================================== */
  function renderClues() {
    acrossClues.innerHTML = '';
    downClues.innerHTML   = '';
    state.crossword.placements.forEach(function (pl) {
      var li    = document.createElement('li');
      li.className          = 'clue-item';
      li.dataset.number     = pl.number;
      li.dataset.direction  = pl.direction;

      var badge = document.createElement('span');
      badge.className   = 'clue-num-badge';
      badge.textContent = pl.number;

      var text = document.createElement('span');
      text.className   = 'clue-text';
      text.textContent = pl.hint;

      li.appendChild(badge);
      li.appendChild(text);
      li.addEventListener('click', function () { selectPlacement(pl); });

      (pl.direction === 'across' ? acrossClues : downClues).appendChild(li);
    });
  }

  /* =====================================================
     CELL HELPERS
     ===================================================== */
  function getCellDiv(r, c) {
    return gridEl.querySelector('.cell[data-row="' + r + '"][data-col="' + c + '"]');
  }

  function setCellChar(r, c, ch) {
    var div = getCellDiv(r, c);
    if (!div) return;
    var span = div.querySelector('.cell-char');
    if (span) span.textContent = ch;
  }

  /* =====================================================
     SELECTION  (direction lives in state, not in DOM)
     ===================================================== */
  /* Returns true if every cell of the placement has a correct answer */
  function isPlacementComplete(pl) {
    if (!pl) return false;
    var cw = state.crossword;
    for (var i = 0; i < pl.word.length; i++) {
      var r = pl.direction === 'across' ? pl.row     : pl.row + i;
      var c = pl.direction === 'across' ? pl.col + i : pl.col;
      if (state.userAnswers[r][c] !== cw.grid[r][c].char) return false;
    }
    return true;
  }

  /* Pick the best direction for a cell:
     - prefer 'across' when both are incomplete or both are complete
     - prefer the incomplete direction when only one is incomplete */
  function bestDirection(r, c) {
    var acrossPl = getPlacementAt(r, c, 'across');
    var downPl   = getPlacementAt(r, c, 'down');
    if (!acrossPl && !downPl) return state.activeDirection;
    if (!acrossPl) return 'down';
    if (!downPl)   return 'across';
    var acrossDone = isPlacementComplete(acrossPl);
    var downDone   = isPlacementComplete(downPl);
    if (acrossDone && !downDone) return 'down';
    if (downDone && !acrossDone) return 'across';
    return 'across'; // both same state → default across
  }

  function onCellClick(e) {
    focusHidden();  // call first — ensures virtual keyboard on foldable large screens
    var div = e.currentTarget;
    var r = parseInt(div.dataset.row);
    var c = parseInt(div.dataset.col);

    // Tap same cell → toggle only if other direction exists
    if (r === state.activeRow && c === state.activeCol) {
      var other = state.activeDirection === 'across' ? 'down' : 'across';
      if (getPlacementAt(r, c, other)) {
        state.activeDirection = other;
        refreshHighlights();
        return;
      }
    }
    selectCellAt(r, c);
  }

  function selectCellAt(r, c) {
    resetRun(false);   // 칸이 바뀌면 새 입력 run
    var acrossPl = getPlacementAt(r, c, 'across');
    var downPl   = getPlacementAt(r, c, 'down');
    if (!acrossPl && !downPl) {
      // no placement covers this cell — shouldn't happen for non-black cells
      state.activeRow = r; state.activeCol = c;
      refreshHighlights(); return;
    }
    // Choose direction by completion priority
    state.activeDirection = bestDirection(r, c);
    // Fallback: if chosen direction has no placement, flip
    if (!getPlacementAt(r, c, state.activeDirection)) {
      state.activeDirection = state.activeDirection === 'across' ? 'down' : 'across';
    }
    state.activeRow = r;
    state.activeCol = c;
    refreshHighlights();
  }

  function selectPlacement(pl) {
    state.activeRow       = pl.row;
    state.activeCol       = pl.col;
    state.activeDirection = pl.direction;
    refreshHighlights();
    focusHidden();
  }

  /* =====================================================
     HIGHLIGHTS
     ===================================================== */
  function refreshHighlights() {
    // Clear
    gridEl.querySelectorAll('.cell').forEach(function (d) {
      d.classList.remove('active', 'highlighted');
    });
    updateClueHighlight();
    showPopup();

    var pl = activePlacement();
    if (!pl) {
      var d = getCellDiv(state.activeRow, state.activeCol);
      if (d) d.classList.add('active');
      return;
    }
    for (var i = 0; i < pl.word.length; i++) {
      var r = pl.direction === 'across' ? pl.row     : pl.row + i;
      var c = pl.direction === 'across' ? pl.col + i : pl.col;
      var d = getCellDiv(r, c);
      if (d) d.classList.add(r === state.activeRow && c === state.activeCol ? 'active' : 'highlighted');
    }
  }

  function updateClueHighlight() {
    document.querySelectorAll('.clue-item').forEach(function (li) { li.classList.remove('active'); });
    var pl = activePlacement();
    if (!pl) return;
    var li = document.querySelector(
      '.clue-item[data-number="' + pl.number + '"][data-direction="' + pl.direction + '"]'
    );
    if (li) {
      li.classList.add('active');
      // Scroll within section only — prevents window-level scroll on foldable large screens
      var section = li.closest('#across-section') || li.closest('#down-section');
      if (section) {
        var sr = section.getBoundingClientRect();
        var lr = li.getBoundingClientRect();
        if (lr.top < sr.top) section.scrollTop -= (sr.top - lr.top) + 4;
        else if (lr.bottom > sr.bottom) section.scrollTop += (lr.bottom - sr.bottom) + 4;
      }
    }
  }

  /* =====================================================
     PLACEMENT HELPERS
     ===================================================== */
  function activePlacement() {
    if (state.activeRow < 0) return null;
    return getPlacementAt(state.activeRow, state.activeCol, state.activeDirection);
  }

  function getPlacementAt(r, c, dir) {
    var ps = state.crossword.placements;
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i];
      if (p.direction !== dir) continue;
      if (dir === 'across') {
        if (p.row === r && c >= p.col && c < p.col + p.word.length) return p;
      } else {
        if (p.col === c && r >= p.row && r < p.row + p.word.length) return p;
      }
    }
    return null;
  }

  /* =====================================================
     HIDDEN INPUT — all keyboard / IME routed here
     ===================================================== */

  // Reposition input over the active cell — safe to call mid-composition
  // (CSS geometry only; does not restart focus or disrupt IME state).
  function repositionInput() {
    if (!hiddenInput) return;
    var cellDiv = (state.activeRow >= 0) ? getCellDiv(state.activeRow, state.activeCol) : null;
    if (cellDiv) {
      var rect = cellDiv.getBoundingClientRect();
      hiddenInput.style.left   = rect.left + 'px';
      hiddenInput.style.top    = rect.top  + 'px';
      hiddenInput.style.width  = Math.max(rect.width,  1) + 'px';
      hiddenInput.style.height = Math.max(rect.height, 1) + 'px';
    }
  }

  // 사용자가 칸·힌트·버튼을 직접 눌렀을 때만 호출한다. 진행 중인 입력 run을 확정하고 버퍼를 비운다.
  // advance=true: 방금 친 글자 칸에 커서가 있으면 다음 칸으로 옮긴다 (확인·힌트·Enter 뒤 이어 치기).
  function focusHidden(advance) {
    if (!hiddenInput) return;
    resetRun(advance === true);
    repositionInput();
    hiddenInput.focus({ preventScroll: true });
  }

  /* ---------- typing run: hidden input value → cells ---------- */
  function runPos(i) {
    var k = run.start + i, pl = run.pl;
    return pl.direction === 'across' ? { r: pl.row, c: pl.col + k } : { r: pl.row + k, c: pl.col };
  }

  function beginRun() {
    var r = state.activeRow, c = state.activeCol, cw = state.crossword;
    if (r < 0 || c < 0 || !cw || !cw.grid[r] || cw.grid[r][c].char === null) return false;
    var pl = activePlacement() || { direction: 'across', row: r, col: c, word: ' ' };
    var start = pl.direction === 'across' ? c - pl.col : r - pl.row;
    run = { pl: pl, start: start, slots: pl.word.length - start, cells: [], orig: {}, pendingIdx: -1 };
    return true;
  }

  function writeRunCell(i, w) {
    var p = runPos(i), r = p.r, c = p.c, d = getCellDiv(r, c), key = r + ',' + c;
    // 이 run이 처음 건드리는 칸이면 원래 내용을 기억해 둔다 (eraseRunCell에서 복원 여부를 정한다)
    if (!run.orig[key]) {
      run.orig[key] = {
        ch: state.userAnswers[r][c],
        revealed: state.revealed[r][c],
        correct: !!(d && d.classList.contains('correct'))
      };
    }
    // revealed 칸도 입력 허용 — 직접 타이핑하면 revealed를 해제해 채점이 정직하게 이뤄지도록 함
    if (state.revealed[r][c]) {
      state.revealed[r][c] = false;
      if (d) d.classList.remove('revealed');
    }
    state.userAnswers[r][c] = w.ch;
    setCellChar(r, c, w.ch);
    if (!d) return;
    d.classList.remove('correct', 'wrong');
    if (w.ch === state.crossword.grid[r][c].char) {
      // 조합 중인 글자는 받침이 붙었다 떨어지며 바뀔 수 있다 → 단어의 마지막 칸이 아니면 확정된 뒤에 표시
      if (w.settled || i === run.slots - 1) d.classList.add('correct');
    } else if (w.settled && run.orig[key].correct) {
      d.classList.add('wrong');   // 정답이던 칸을 틀린 글자로 덮어쓰면 즉시 빨강으로 경고
    }
  }

  // Backspace로 친 글자가 사라진 칸: 이 run이 덮어쓰기 전에 정답(초록)이나 힌트 글자가 있었으면 그 글자를 되돌리고
  // (잘못 누른 글자를 지우다 같이 날아가지 않도록), 그 밖의 예전 입력은 그냥 비운다.
  function eraseRunCell(i) {
    var p = runPos(i), r = p.r, c = p.c, d = getCellDiv(r, c);
    var o = run.orig[r + ',' + c];
    var keep = !!o && (o.revealed || o.correct);
    state.userAnswers[r][c] = keep ? o.ch : '';
    state.revealed[r][c] = keep && o.revealed;
    setCellChar(r, c, keep ? o.ch : '');
    if (!d) return;
    d.classList.remove('wrong');
    d.classList.toggle('correct', keep && o.correct);
    d.classList.toggle('revealed', keep && o.revealed);
  }

  function restorePendingCell() {
    if (!run || run.pendingIdx < 0) return;
    var p = runPos(run.pendingIdx);
    setCellChar(p.r, p.c, state.userAnswers[p.r][p.c] || '');
    run.pendingIdx = -1;
  }

  // hidden input의 현재 value를 칸에 반영한다. 몇 번을 불러도 결과가 같다(멱등).
  function syncFromInput() {
    if (resetting) return;
    if (isModalOpen()) { resetRun(false); return; }
    var raw = hiddenInput.value || '';
    if (raw.length > MAX_BUFFER) { resetRun(false); return; }
    var parsed = parseHangulBuffer(raw);
    if (!run) {
      if (!parsed.syls.length && !parsed.pending) {
        if (raw && !composing) hiddenInput.value = '';   // 한글이 없는 입력(영문·숫자·공백)은 버린다
        return;
      }
      if (!beginRun()) return;
    }
    clearPreview();
    restorePendingCell();

    var syls = parsed.syls, slots = run.slots, want = [], i;
    // 뒤에 낱자모(ㄱ, ㅏ …)가 따로 붙었으면 앞 글자는 확정이다. 천지인의 ㆍ 같은 중간 문자는
    // 앞 글자의 받침을 끌고 갈 수 있어(간ㆍ → 가너) 확정으로 보지 않는다.
    var firmPending = /^[\u3131-\u3163]+$/.test(parsed.pending);
    var n = Math.min(syls.length, slots);
    for (i = 0; i < n; i++) {
      // 단어 끝을 넘겨 치면 마지막 칸이 가장 최근 글자를 보여 준다 (Backspace로 되돌릴 수 있음)
      var overflow = (i === slots - 1 && syls.length > slots);
      var isLast = overflow || i === syls.length - 1;
      want.push({ ch: overflow ? syls[syls.length - 1] : syls[i], settled: !isLast || firmPending });
    }
    for (i = 0; i < want.length; i++) {
      var prev = run.cells[i];
      if (!prev || prev.ch !== want[i].ch || prev.settled !== want[i].settled) writeRunCell(i, want[i]);
    }
    for (i = want.length; i < run.cells.length; i++) eraseRunCell(i);   // Backspace로 줄어든 만큼 비운다
    run.cells = want;

    var cursor;
    if (parsed.pending) {
      // 아직 음절이 안 된 자모는 들어갈 칸에 표시만 한다 (state에는 저장하지 않음)
      cursor = Math.min(want.length, slots - 1);
      var q = runPos(cursor);
      setCellChar(q.r, q.c, parsed.pending);
      run.pendingIdx = cursor;
    } else {
      cursor = Math.max(want.length - 1, 0);
      if (want.length && cursor + 1 < slots) {
        // 조합 중인 글자의 받침은 다음 글자의 초성이 될 수 있다 → 다음 칸에 흐리게 미리 보기
        var jong = JONGSEONG[(want[cursor].ch.charCodeAt(0) - 0xAC00) % 28];
        if (JONG_SPLIT[jong]) jong = JONG_SPLIT[jong][1];   // 겹받침은 뒤쪽 하나만 넘어간다
        var np = runPos(cursor + 1);
        var ns = jong && getCellDiv(np.r, np.c) && getCellDiv(np.r, np.c).querySelector('.cell-char');
        if (ns) {
          previewCell = np;
          ns.textContent = jong;
          ns.classList.add('cell-char-preview');
        }
      }
    }
    var pos = runPos(cursor);
    if (pos.r !== state.activeRow || pos.c !== state.activeCol) {
      state.activeRow = pos.r;
      state.activeCol = pos.c;
      refreshHighlights();
      repositionInput();  // re-anchor IME without resetting composition state
    }
    if (!want.length && !parsed.pending) run = null;   // 다 지웠으면 run 종료 — 다음 입력은 현재 칸에서 새로 시작
  }

  // 입력 run을 끝낸다: 마지막 글자를 확정하고 버퍼(value)를 비운다.
  // 칸을 옮기거나 버튼을 누르는 등 "사용자가 직접 한 동작"에서만 호출할 것 —
  // 타이핑 도중에 value를 바꾸면 키보드의 조합 상태가 끊겨 받침이 붙지 않는다.
  function resetRun(advance) {
    clearPreview();
    if (run) {
      restorePendingCell();
      var lastI = run.cells.length - 1;
      if (lastI >= 0) {
        var lastCell = run.cells[lastI];
        if (!lastCell.settled) { lastCell.settled = true; writeRunCell(lastI, lastCell); }
        var lp = runPos(lastI);
        if (advance && lastI + 1 < run.slots && lp.r === state.activeRow && lp.c === state.activeCol) {
          var np = runPos(lastI + 1);
          state.activeRow = np.r;
          state.activeCol = np.c;
          refreshHighlights();
        }
      }
      run = null;
    }
    if (hiddenInput.value !== '') {
      resetting = true;
      try { hiddenInput.value = ''; } finally { resetting = false; }
    }
    composing = false;   // value를 비우면 조합도 끝난다 — compositionend를 안 보내는 경우 대비
  }

  hiddenInput.addEventListener('compositionstart', function () { composing = true; });
  hiddenInput.addEventListener('blur', function () { composing = false; });
  // 조합 이벤트의 data는 키보드마다 제각각이라 쓰지 않는다. 항상 value가 기준.
  hiddenInput.addEventListener('compositionend', function () { composing = false; syncFromInput(); });
  // iOS 한글 키보드는 composition 이벤트 없이 input만 보낸다 → 모든 input에서 동기화
  hiddenInput.addEventListener('input', function () { syncFromInput(); });

  // 버퍼가 빈 상태의 Backspace: 현재 칸을 지우고, 이미 비어 있으면 앞 칸으로 이동하며 지운다
  function deleteAtCursor() {
    resetRun(false);
    var r = state.activeRow, c = state.activeCol;
    if (r < 0 || c < 0) return;
    if (state.userAnswers[r][c]) {
      state.userAnswers[r][c] = '';
      setCellChar(r, c, '');
      var d = getCellDiv(r, c);
      if (d) d.classList.remove('correct', 'wrong');
    } else {
      moveToPrev(r, c);
    }
  }

  var NAV_KEYS = { Tab: 1, Enter: 1, ArrowRight: 1, ArrowLeft: 1, ArrowUp: 1, ArrowDown: 1 };

  function handleNavKey(key, shiftKey) {
    if (isModalOpen() || state.activeRow < 0) return;
    if (key === 'Tab') cycleWord(shiftKey);
    else if (key === 'Enter') { focusHidden(true); checkAnswers(); }
    else navigateArrow(key);
  }

  hiddenInput.addEventListener('keydown', function (e) {
    if (isModalOpen()) {
      // Esc는 별도 document 리스너에서 처리 (모달 닫기)
      if (e.key !== 'Escape') e.preventDefault();
      return;
    }
    if (state.activeRow < 0) return;

    var imeKey = e.keyCode === 229;                    // 키보드(IME)가 가져간 키
    var midComposition = e.isComposing || composing;

    if (NAV_KEYS[e.key]) {
      // 조합 중 + 229: 키보드가 글자를 확정한 뒤 같은 키를 한 번 더 보낸다(PC Chrome) → 그때 처리.
      // 브라우저도 229 키로는 기본 동작(Tab 포커스 이동 등)을 하지 않는다.
      if (midComposition && imeKey) return;
      e.preventDefault();                              // Tab이 포커스를 hidden input 밖으로 옮기지 않도록
      if (midComposition) {
        // 이 키로 확정되는 글자가 value에 먼저 반영되도록 한 박자 늦춘다
        var navKey = e.key, navShift = e.shiftKey;
        setTimeout(function () { handleNavKey(navKey, navShift); }, 0);
      } else {
        handleNavKey(e.key, e.shiftKey);
      }
      return;
    }

    // 글자·Backspace 키: 조합 중이면 건드리지 않는다 — 결과는 input 이벤트로 들어온다
    if (midComposition || imeKey) return;

    if (e.key === 'Backspace') {
      // 버퍼에 글자가 있으면 브라우저가 지우고 input 이벤트로 칸에 반영된다
      if (hiddenInput.value) return;
      e.preventDefault();
      lastBackspaceAt = e.timeStamp;
      deleteAtCursor();
    }
  });

  // Backspace를 key 이벤트 없이 보내는 가상 키보드 대비 (버퍼가 비어 있을 때만)
  hiddenInput.addEventListener('beforeinput', function (e) {
    if (e.inputType !== 'deleteContentBackward' || hiddenInput.value) return;
    if (isModalOpen() || state.activeRow < 0) return;
    if (e.timeStamp - lastBackspaceAt < 80) return;
    deleteAtCursor();
  });

  // 버퍼는 항상 끝에 이어 쓴다 — 하드웨어 키보드로 커서가 중간에 가면 끝으로 되돌린다
  hiddenInput.addEventListener('keyup', function () {
    if (composing) return;
    var len = hiddenInput.value.length;
    try {
      if (hiddenInput.selectionStart !== len) hiddenInput.setSelectionRange(len, len);
    } catch (err) { /* 무시 */ }
  });

  /* ---------- backspace: move cursor back within current word ---------- */
  function moveToPrev(r, c) {
    var pl = getPlacementAt(r, c, state.activeDirection);
    if (!pl) return;
    var idx = pl.direction === 'across' ? c - pl.col : r - pl.row;
    if (idx <= 0) return;

    var pr = pl.direction === 'across' ? r : pl.row + idx - 1;
    var pc = pl.direction === 'across' ? pl.col + idx - 1 : c;

    if (!state.revealed[pr][pc]) {
      state.userAnswers[pr][pc] = '';
      setCellChar(pr, pc, '');
      var d = getCellDiv(pr, pc);
      if (d) d.classList.remove('correct', 'wrong');
    }
    state.activeRow = pr;
    state.activeCol = pc;
    refreshHighlights();
    repositionInput();  // re-anchor IME without resetting composition state
  }

  /* ---------- arrow-key navigation ---------- */
  function navigateArrow(key) {
    var r = state.activeRow, c = state.activeCol;
    var cw = state.crossword;
    var nr = r + (key === 'ArrowDown' ? 1 : key === 'ArrowUp'   ? -1 : 0);
    var nc = c + (key === 'ArrowRight'? 1 : key === 'ArrowLeft' ? -1 : 0);

    if (nr < 0 || nr >= cw.height || nc < 0 || nc >= cw.width) return;
    if (!cw.grid[nr] || cw.grid[nr][nc].char === null) return;

    // Update direction based on arrow axis
    if (key === 'ArrowLeft' || key === 'ArrowRight') state.activeDirection = 'across';
    if (key === 'ArrowUp'   || key === 'ArrowDown')  state.activeDirection = 'down';

    selectCellAt(nr, nc);
  }

  /* ---------- Tab cycles through words (완성된 placement은 스킵) ---------- */
  function cycleWord(reverse) {
    var ps  = state.crossword.placements;
    if (ps.length === 0) return;
    var cur = activePlacement();
    var idx = cur ? ps.indexOf(cur) : -1;
    var step = reverse ? -1 : 1;
    for (var i = 1; i <= ps.length; i++) {
      var n = ((idx + i * step) % ps.length + ps.length) % ps.length;
      if (!isPlacementComplete(ps[n])) { selectPlacement(ps[n]); return; }
    }
    // 모든 placement이 완성된 경우엔 그대로 stay (다음 칸 없음)
  }

  /* =====================================================
     CHECK / HINT / REVEAL
     ===================================================== */
  function checkAnswers() {
    // 정답(reveal-all) 후엔 채점/승리 모달을 막아 컨닝 점수를 0점으로 고정
    if (state.fullyRevealed) {
      state.score = 0;
      scoreEl.textContent = state.score;
      return;
    }

    var cw = state.crossword;
    var correct = 0, allCorrect = true, allFilled = true;

    for (var r = 0; r < cw.height; r++) {
      for (var c = 0; c < cw.width; c++) {
        if (cw.grid[r][c].char === null) continue;
        var d    = getCellDiv(r, c);
        var user = state.userAnswers[r][c];

        if (!user) {
          allFilled = allCorrect = false;
          if (d) d.classList.remove('correct', 'wrong');
          continue;
        }
        if (user === cw.grid[r][c].char || state.revealed[r][c]) {
          correct++;
          if (d) { d.classList.remove('wrong'); d.classList.add('correct'); }
        } else {
          allCorrect = false;
          if (d) { d.classList.remove('correct'); d.classList.add('wrong'); }
        }
      }
    }

    state.score = Math.max(0, correct * 10 - state.hintsUsed * 5);
    scoreEl.textContent = state.score;
    if (allCorrect && allFilled) setTimeout(showWin, 400);
  }

  function giveHint() {
    var cw = state.crossword, pl = activePlacement(), target = null;

    // Prefer an unfilled cell in the active word
    if (pl) {
      for (var i = 0; i < pl.word.length && !target; i++) {
        var r = pl.direction === 'across' ? pl.row     : pl.row + i;
        var c = pl.direction === 'across' ? pl.col + i : pl.col;
        if (!state.revealed[r][c] && state.userAnswers[r][c] !== cw.grid[r][c].char)
          target = { r: r, c: c };
      }
    }
    // Fallback: first unfilled cell in the whole grid
    if (!target) {
      outer: for (var r = 0; r < cw.height; r++) {
        for (var c = 0; c < cw.width; c++) {
          if (cw.grid[r][c].char !== null && !state.revealed[r][c]
              && state.userAnswers[r][c] !== cw.grid[r][c].char) {
            target = { r: r, c: c }; break outer;
          }
        }
      }
    }
    if (!target) return;

    state.hintsUsed++;
    state.revealed[target.r][target.c]    = true;
    state.userAnswers[target.r][target.c] = cw.grid[target.r][target.c].char;
    setCellChar(target.r, target.c, cw.grid[target.r][target.c].char);
    var d = getCellDiv(target.r, target.c);
    if (d) { d.classList.add('revealed'); d.classList.remove('correct', 'wrong'); }
  }

  function revealAll() {
    resetRun(false);
    state.fullyRevealed = true;
    var cw = state.crossword;
    for (var r = 0; r < cw.height; r++) {
      for (var c = 0; c < cw.width; c++) {
        if (cw.grid[r][c].char === null) continue;
        state.revealed[r][c]    = true;
        state.userAnswers[r][c] = cw.grid[r][c].char;
        setCellChar(r, c, cw.grid[r][c].char);
        var d = getCellDiv(r, c);
        if (d) { d.classList.add('revealed'); d.classList.remove('correct', 'wrong'); }
      }
    }
  }

  /* =====================================================
     POPUP / MODAL
     ===================================================== */
  function showPopup() {
    var pl = activePlacement();
    if (!pl) { hidePopup(); return; }
    popupNumber.textContent = pl.number + (pl.direction === 'across' ? '가로' : '세로');
    popupHint.textContent   = pl.hint;
    wordPopup.classList.remove('hidden');
  }
  function hidePopup()  { wordPopup.classList.add('hidden'); }
  function hideModal()  { resultModal.classList.add('hidden'); }

  function showWin() {
    resultEmoji.textContent = state.score >= 50 ? '🏆' : '🎉';
    resultTitle.textContent = '완성! 대단해요!';
    resultMsg.textContent   = '점수: ' + state.score + '점  •  힌트: ' + state.hintsUsed + '회';
    resultModal.classList.remove('hidden');
  }

  /* =====================================================
     BUTTON EVENTS
     ===================================================== */
  // focusHidden(true)를 먼저 — 조합 중이던 마지막 글자를 확정한 뒤 채점/힌트
  checkBtn.addEventListener('click', function () {
    focusHidden(true);
    checkAnswers();
  });
  hintBtn.addEventListener('click', function () {
    focusHidden(true);
    giveHint();
  });
  revealBtn.addEventListener('click', revealAll);
  newGameBtn.addEventListener('click', function () {
    state.score = 0; scoreEl.textContent = '0'; init();
  });
  function closeModalAndRestart() {
    hideModal(); state.score = 0; scoreEl.textContent = '0'; init();
  }
  modalNewGame.addEventListener('click', closeModalAndRestart);
  // backdrop 클릭 시도 새 게임 시작 — 모달만 닫히고 revealed 상태로 잠기는 UX 막기
  resultModal.querySelector('.modal-backdrop').addEventListener('click', closeModalAndRestart);
  // Escape 키로 모달 닫기 + 새 게임
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && isModalOpen()) {
      e.preventDefault();
      closeModalAndRestart();
    }
  });

  // touchstart fires before click — ensures keyboard on foldable large screens.
  // 포커스만 준다: 격자를 손가락으로 밀 때(클릭 없음)도 불리므로 여기서 입력 run을 끊으면
  // 커서가 방금 친 글자 칸에 남아 다음 글자가 그 칸을 덮어쓴다. run 정리는 click 쪽이 맡는다.
  gridEl.addEventListener('touchstart', function (e) {
    var cell = e.target.closest ? e.target.closest('.cell') : null;
    if (cell && !cell.classList.contains('black')) {
      repositionInput();
      hiddenInput.focus({ preventScroll: true });
    }
  });

  /* =====================================================
     START
     ===================================================== */
  init();

})();
