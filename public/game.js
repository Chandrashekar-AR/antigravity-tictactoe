/* game.js — Anti-Gravity Tic-Tac-Toe · Frontend Logic */
'use strict';

// ── Socket connection ──────────────────────────────────────────
const socket = io();

// ── State ──────────────────────────────────────────────────────
const state = {
  roomId:  null,
  symbol:  null,   // 'X' or 'O'
  board:   Array(9).fill(''),
  turn:    'X',
  scores:  { X: 0, O: 0 },
  status:  'idle'  // idle | waiting | playing | done
};

// ── DOM refs ───────────────────────────────────────────────────
const screens = {
  landing:  document.getElementById('screen-landing'),
  waiting:  document.getElementById('screen-waiting'),
  game:     document.getElementById('screen-game')
};

const $ = id => document.getElementById(id);

const els = {
  btnCreate:       $('btn-create'),
  btnJoin:         $('btn-join'),
  joinInput:       $('join-code-input'),
  joinError:       $('join-error'),
  btnBack:         $('btn-back'),
  btnCopy:         $('btn-copy'),
  shareUrl:        $('share-url'),
  roomCodeText:    $('room-code-text'),
  qrContainer:     $('qr-container'),

  statusBar:       $('status-bar'),
  scoreX:          $('score-x'),
  scoreO:          $('score-o'),
  badgeX:          $('badge-x'),
  badgeO:          $('badge-o'),

  cells:           Array.from(document.querySelectorAll('.cell')),
  winLine:         $('win-line'),

  gameoverOverlay: $('gameover-overlay'),
  gameoverIcon:    $('gameover-icon'),
  gameoverTitle:   $('gameover-title'),
  gameoverSub:     $('gameover-sub'),
  btnPlayAgain:    $('btn-play-again'),
  voteHint:        $('vote-hint'),

  disconnectOverlay: $('disconnect-overlay'),
  btnNewGame:      $('btn-new-game')
};

// ── Screen transitions ─────────────────────────────────────────
function showScreen(name) {
  Object.entries(screens).forEach(([key, el]) => {
    if (key === name) {
      el.classList.remove('exit');
      el.classList.add('active');
    } else {
      el.classList.remove('active');
      el.classList.add('exit');
      setTimeout(() => el.classList.remove('exit'), 500);
    }
  });
}

// ── Haptic ─────────────────────────────────────────────────────
function vibrate(pattern) {
  try { navigator.vibrate && navigator.vibrate(pattern); } catch (_) {}
}

// ── Board rendering ────────────────────────────────────────────
function setFloatVars(cell) {
  // Give each cell piece random animation timing so they drift independently
  cell.style.setProperty('--float-dur',   (2.5 + Math.random() * 2).toFixed(2) + 's');
  cell.style.setProperty('--float-delay', (Math.random() * 1.5).toFixed(2) + 's');
}

function renderBoard(board) {
  els.cells.forEach((cell, i) => {
    const val = board[i];
    cell.innerHTML = '';
    cell.classList.remove('taken', 'winning-cell');

    if (val) {
      const piece = document.createElement('span');
      piece.className = `piece piece-${val.toLowerCase()}`;
      piece.textContent = val;
      setFloatVars(piece);
      cell.appendChild(piece);
      cell.classList.add('taken');
    }
  });
}

function highlightTurn() {
  els.badgeX.classList.toggle('active-turn', state.turn === 'X');
  els.badgeO.classList.toggle('active-turn', state.turn === 'O');
}

function setStatus(msg, color) {
  els.statusBar.textContent = msg;
  els.statusBar.style.color = color || '';
}

// ── Win line ───────────────────────────────────────────────────
// Maps board indices → svg grid coords (col, row) in 0–2 space
const CELL_CENTERS = [
  [0.5,0.5],[1.5,0.5],[2.5,0.5],
  [0.5,1.5],[1.5,1.5],[2.5,1.5],
  [0.5,2.5],[1.5,2.5],[2.5,2.5]
];

function drawWinLine(line) {
  const [a,, c] = line;
  const [x1, y1] = CELL_CENTERS[a];
  const [x2, y2] = CELL_CENTERS[c];

  // Convert to viewBox 0–3 space (gap-adjusted approximation)
  const toVB = (v) => v; // already in 0–3 range

  els.winLine.setAttribute('x1', toVB(x1));
  els.winLine.setAttribute('y1', toVB(y1));
  els.winLine.setAttribute('x2', toVB(x2));
  els.winLine.setAttribute('y2', toVB(y2));

  // Set dash-array to full length and animate dash-offset to 0
  const len = Math.hypot(x2 - x1, y2 - y1);
  els.winLine.style.strokeDasharray = len;
  els.winLine.style.strokeDashoffset = len;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      els.winLine.style.transition = 'stroke-dashoffset 0.65s ease';
      els.winLine.style.strokeDashoffset = '0';
    });
  });

  line.forEach(i => els.cells[i].classList.add('winning-cell'));
}

function clearWinLine() {
  els.winLine.setAttribute('x1','0'); els.winLine.setAttribute('y1','0');
  els.winLine.setAttribute('x2','0'); els.winLine.setAttribute('y2','0');
  els.winLine.style.strokeDashoffset = '10';
  els.winLine.style.transition = 'none';
}

// ── Game over overlay ──────────────────────────────────────────
function showGameOver({ result, winner, line }) {
  state.status = 'done';
  els.voteHint.classList.add('hidden');
  els.btnPlayAgain.disabled = false;

  const isMe = winner === state.symbol;

  if (result === 'win') {
    els.gameoverIcon.textContent  = isMe ? '🏆' : '💀';
    els.gameoverTitle.textContent = isMe ? 'You Win!' : 'You Lose!';
    els.gameoverSub.textContent   = `Player ${winner} wins this round`;
    state.scores[winner]++;
    els.scoreX.textContent = state.scores.X;
    els.scoreO.textContent = state.scores.O;

    // Particle burst from winning cells
    const color = winner === 'X' ? '#00f5ff' : '#ff00c8';
    if (window.__particles) {
      const winEls = line.map(i => els.cells[i]);
      window.__particles.celebrate(winEls, color);
    }

    // Haptic: double pulse for win, long for loss
    vibrate(isMe ? [80, 60, 80] : [300]);

  } else {
    els.gameoverIcon.textContent  = '🌌';
    els.gameoverTitle.textContent = 'Draw!';
    els.gameoverSub.textContent   = 'The cosmos is balanced…';
    vibrate([100, 50, 100]);
  }

  els.gameoverOverlay.classList.remove('hidden');
}

function hideGameOver() {
  els.gameoverOverlay.classList.add('hidden');
  clearWinLine();
}

// ── Waiting room ───────────────────────────────────────────────
function setupWaitingRoom(roomId) {
  state.roomId = roomId;
  els.roomCodeText.textContent = roomId;

  const url = `${location.origin}/#join/${roomId}`;
  els.shareUrl.value = url;

  // QR code
  els.qrContainer.innerHTML = '';
  new QRCode(els.qrContainer, {
    text: url,
    width: 140,
    height: 140,
    colorDark: '#050510',
    colorLight: '#ffffff',
    correctLevel: QRCode.CorrectLevel.M
  });

  showScreen('waiting');
}

// ── Auto-join from URL hash ────────────────────────────────────
function checkHashJoin() {
  const hash = location.hash; // e.g. #join/ABC123
  if (hash.startsWith('#join/')) {
    const roomId = hash.slice(6).toUpperCase().trim();
    if (roomId.length === 6) {
      socket.emit('room:join', { roomId });
    }
  }
}

// ── Cell click handler ─────────────────────────────────────────
function handleCellClick(index) {
  if (state.status !== 'playing') return;
  if (state.turn !== state.symbol) return;
  if (state.board[index]) return;

  socket.emit('game:move', { index });
  vibrate(30); // short tap feedback
}

// ══════════════════════════════════════════════════════════════
//  SOCKET.IO EVENT HANDLERS
// ══════════════════════════════════════════════════════════════

socket.on('room:created', ({ roomId }) => {
  setupWaitingRoom(roomId);
});

socket.on('room:joined', ({ roomId, symbol }) => {
  state.roomId  = roomId;
  state.symbol  = symbol;
  showScreen('game');
  setStatus('Waiting for game to start…');
});

socket.on('room:error', ({ message }) => {
  els.joinError.textContent = message;
  els.joinError.classList.remove('hidden');
});

socket.on('game:start', ({ board, turn }) => {
  state.board   = board;
  state.turn    = turn;
  state.status  = 'playing';
  hideGameOver();
  renderBoard(board);
  highlightTurn();
  const myTurn = state.turn === state.symbol;
  setStatus(myTurn ? '⚡ Your turn' : `Waiting for Player ${turn}…`,
            myTurn ? '#a78bfa' : '');
});

socket.on('game:move', ({ board, turn, index, symbol }) => {
  state.board = board;
  state.turn  = turn;
  renderBoard(board);
  highlightTurn();

  const myTurn = state.turn === state.symbol;
  setStatus(myTurn ? '⚡ Your turn' : `Waiting for Player ${turn}…`,
            myTurn ? '#a78bfa' : '');

  // Haptic for opponent's move arriving
  if (symbol !== state.symbol) vibrate(25);
});

socket.on('game:over', (data) => {
  renderBoard(state.board);
  if (data.line) drawWinLine(data.line);
  setTimeout(() => showGameOver(data), 600); // small delay so line draws first
});

socket.on('game:resetVote', ({ votes }) => {
  els.voteHint.textContent = `Waiting for opponent… (${votes}/2)`;
  els.voteHint.classList.remove('hidden');
  els.btnPlayAgain.disabled = true;
});

socket.on('game:reset', ({ board, turn }) => {
  state.board  = board;
  state.turn   = turn;
  state.status = 'playing';
  hideGameOver();
  renderBoard(board);
  highlightTurn();
  const myTurn = state.turn === state.symbol;
  setStatus(myTurn ? '⚡ Your turn' : `Waiting for Player ${turn}…`,
            myTurn ? '#a78bfa' : '');
  els.cells.forEach(c => c.classList.remove('winning-cell'));
});

socket.on('player:disconnected', ({ message }) => {
  state.status = 'done';
  els.disconnectOverlay.classList.remove('hidden');
  vibrate([200, 100, 200]);
});

socket.on('connect', () => {
  if (state.status === 'idle') checkHashJoin();
});

// ══════════════════════════════════════════════════════════════
//  USER INTERACTION BINDINGS
// ══════════════════════════════════════════════════════════════

// Landing — Create Game
els.btnCreate.addEventListener('click', () => {
  socket.emit('room:create');
  vibrate(20);
});

// Landing — Join Game
function attemptJoin() {
  const code = els.joinInput.value.toUpperCase().trim();
  els.joinError.classList.add('hidden');
  if (code.length !== 6) {
    els.joinError.textContent = 'Room codes are 6 characters.';
    els.joinError.classList.remove('hidden');
    return;
  }
  socket.emit('room:join', { roomId: code });
  vibrate(20);
}
els.btnJoin.addEventListener('click', attemptJoin);
els.joinInput.addEventListener('keydown', e => { if (e.key === 'Enter') attemptJoin(); });

// Waiting room — Back
els.btnBack.addEventListener('click', () => {
  showScreen('landing');
  location.hash = '';
});

// Waiting room — Copy link
els.btnCopy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(els.shareUrl.value);
    els.btnCopy.textContent = '✅';
    setTimeout(() => (els.btnCopy.textContent = '📋'), 2000);
    vibrate(30);
  } catch (_) {
    els.shareUrl.select();
  }
});

// Game cells
els.cells.forEach(cell => {
  const handleInteraction = () => handleCellClick(+cell.dataset.index);
  cell.addEventListener('click', handleInteraction);
  cell.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') handleInteraction(); });
});

// Play Again
els.btnPlayAgain.addEventListener('click', () => {
  socket.emit('game:reset');
  els.voteHint.textContent = 'Waiting for opponent… (1/2)';
  els.voteHint.classList.remove('hidden');
  els.btnPlayAgain.disabled = true;
  vibrate(25);
});

// New Game (after disconnect)
els.btnNewGame.addEventListener('click', () => {
  location.hash = '';
  location.reload();
});
