'use strict';

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const { nanoid } = require('nanoid');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

// Serve frontend
app.use(express.static(path.join(__dirname, '..', 'public')));

// Redirect /join/:roomId to index with hash so frontend can read it
app.get('/join/:roomId', (req, res) => {
  res.redirect(`/#join/${req.params.roomId}`);
});

// ── Room state ────────────────────────────────────────────────────────────────
// Map<roomId, RoomState>
// RoomState = { players: [socketId, socketId?], board: string[9], turn: 'X'|'O',
//               status: 'waiting'|'playing'|'done', playAgainVotes: Set }
const rooms = new Map();

const WIN_LINES = [
  [0,1,2],[3,4,5],[6,7,8], // rows
  [0,3,6],[1,4,7],[2,5,8], // cols
  [0,4,8],[2,4,6]          // diagonals
];

function checkWin(board) {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }
  return null;
}

function checkDraw(board) {
  return board.every(cell => cell !== '');
}

function createRoom(creatorSocketId) {
  const roomId = nanoid(6).toUpperCase();
  rooms.set(roomId, {
    players: [creatorSocketId],   // index 0 = X, index 1 = O
    board: Array(9).fill(''),
    turn: 'X',
    status: 'waiting',
    playAgainVotes: new Set()
  });
  return roomId;
}

function getPlayerSymbol(room, socketId) {
  const idx = room.players.indexOf(socketId);
  return idx === 0 ? 'X' : idx === 1 ? 'O' : null;
}

function broadcastToRoom(roomId, event, payload) {
  const room = rooms.get(roomId);
  if (!room) return;
  for (const pid of room.players) {
    io.to(pid).emit(event, payload);
  }
}

function resetBoard(room) {
  room.board = Array(9).fill('');
  room.turn = 'X';
  room.status = 'playing';
  room.playAgainVotes.clear();
}

// ── Socket handlers ───────────────────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log(`[+] connected: ${socket.id}`);

  // ── Create room ─────────────────────────────────────────────────────────────
  socket.on('room:create', () => {
    const roomId = createRoom(socket.id);
    socket.join(roomId);
    socket.data.roomId = roomId;
    socket.data.symbol = 'X';
    socket.emit('room:created', { roomId });
    console.log(`[room] created ${roomId} by ${socket.id}`);
  });

  // ── Join room ────────────────────────────────────────────────────────────────
  socket.on('room:join', ({ roomId }) => {
    const room = rooms.get(roomId);

    if (!room) {
      socket.emit('room:error', { message: 'Room not found.' });
      return;
    }
    if (room.status !== 'waiting') {
      socket.emit('room:error', { message: 'Room is already full.' });
      return;
    }

    room.players.push(socket.id);
    room.status = 'playing';
    socket.join(roomId);
    socket.data.roomId = roomId;
    socket.data.symbol = 'O';

    // Tell each player their symbol
    io.to(room.players[0]).emit('room:joined', { roomId, symbol: 'X' });
    io.to(room.players[1]).emit('room:joined', { roomId, symbol: 'O' });

    // Start game
    broadcastToRoom(roomId, 'game:start', {
      board: room.board,
      turn: room.turn
    });
    console.log(`[room] ${roomId} started`);
  });

  // ── Make a move ──────────────────────────────────────────────────────────────
  socket.on('game:move', ({ index }) => {
    const roomId = socket.data.roomId;
    const room = rooms.get(roomId);

    if (!room || room.status !== 'playing') return;

    const symbol = getPlayerSymbol(room, socket.id);
    if (!symbol) return;
    if (room.turn !== symbol) return;           // not your turn
    if (room.board[index] !== '') return;       // cell taken

    room.board[index] = symbol;
    room.turn = symbol === 'X' ? 'O' : 'X';

    broadcastToRoom(roomId, 'game:move', {
      index,
      symbol,
      board: room.board,
      turn: room.turn
    });

    // Check result
    const winResult = checkWin(room.board);
    if (winResult) {
      room.status = 'done';
      broadcastToRoom(roomId, 'game:over', {
        result: 'win',
        winner: winResult.winner,
        line: winResult.line
      });
      return;
    }
    if (checkDraw(room.board)) {
      room.status = 'done';
      broadcastToRoom(roomId, 'game:over', { result: 'draw' });
    }
  });

  // ── Play Again vote ──────────────────────────────────────────────────────────
  socket.on('game:reset', () => {
    const roomId = socket.data.roomId;
    const room = rooms.get(roomId);
    if (!room) return;

    room.playAgainVotes.add(socket.id);

    if (room.playAgainVotes.size >= 2) {
      resetBoard(room);
      broadcastToRoom(roomId, 'game:reset', {
        board: room.board,
        turn: room.turn
      });
      console.log(`[room] ${roomId} reset`);
    } else {
      // Notify the other player that one voted
      broadcastToRoom(roomId, 'game:resetVote', {
        votes: room.playAgainVotes.size
      });
    }
  });

  // ── Disconnect ───────────────────────────────────────────────────────────────
  socket.on('disconnect', () => {
    console.log(`[-] disconnected: ${socket.id}`);
    const roomId = socket.data.roomId;
    if (!roomId) return;

    const room = rooms.get(roomId);
    if (!room) return;

    broadcastToRoom(roomId, 'player:disconnected', {
      message: 'Your opponent left the game.'
    });
    rooms.delete(roomId);
  });
});

// ── Start ─────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🚀 Anti-Gravity Tic-Tac-Toe running at http://localhost:${PORT}`);
});
