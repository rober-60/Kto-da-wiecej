import express from 'express';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { DailyRun, warsawDate, type DailyAction } from './daily.ts';
import { Room, type Action } from './game.ts';
import { TOPICS } from './topics.ts';

const PORT = Number(process.env.PORT ?? 3000);
const CODE_LETTERS = 'ABCDEFGHJKLMNPRSTUWXYZ'; // bez I, O, Q, V – łatwe do pomylenia

const app = express();
// Na hostingu (np. Render) serwer stoi za proxy: dzięki temu req.protocol to https.
app.set('trust proxy', true);

// Strona główna z pełnym adresem w znacznikach podglądu linku (og:image musi być
// bezwzględnym adresem, a domena zależy od tego, gdzie gra jest wdrożona).
const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));
const INDEX_HTML = readFileSync(`${PUBLIC_DIR}index.html`, 'utf8');
app.get(['/', '/index.html'], (req, res) => {
  res.type('html').send(INDEX_HTML.replaceAll('%ORIGIN%', `${req.protocol}://${req.get('host')}`));
});
app.use(express.static(PUBLIC_DIR, { index: false }));
app.get('/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size, topics: TOPICS.length });
});

const http = createServer(app);
const io = new Server(http, {
  // Telefony na wykładzie gubią Wi-Fi: dłuższy ping, żeby krótka przerwa nie wyrzucała z gry.
  pingInterval: 10000,
  pingTimeout: 20000,
});

const rooms = new Map<string, Room>();

function newCode(): string {
  for (;;) {
    const code = Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join('');
    if (!rooms.has(code)) return code;
  }
}

function broadcast(room: Room) {
  io.to(room.code).emit('state', room.publicState());
}

// Wyzwanie dnia: jedna próba na gracza (token) i dzień. Kanał socketu „daily:<token>”
// łączy wszystkie karty gracza, więc odświeżenie wraca do trwającej próby.
const dailyRuns = new Map<string, DailyRun>();
const dailyChannel = (token: string) => `daily:${token}`;

function dailyRun(token: string): DailyRun {
  const date = warsawDate();
  const key = `${token}|${date}`;
  let run = dailyRuns.get(key);
  if (!run) {
    run = new DailyRun(date, (r) => io.to(dailyChannel(token)).emit('daily:state', r.publicState()));
    dailyRuns.set(key, run);
  }
  return run;
}

type Ack = (res: { ok?: boolean; error?: string; code?: string; playerId?: string; state?: unknown }) => void;

io.on('connection', (socket) => {
  let room: Room | null = null;
  let playerId: string | null = null;

  const leaveCurrent = () => {
    if (!room) return;
    room.disconnect(socket.id);
    socket.leave(room.code);
    room.changed();
    room = null;
    playerId = null;
  };

  const enter = (target: Room, token: unknown, nick: unknown, ack: Ack) => {
    if (typeof token !== 'string' || token.length < 8 || token.length > 64) return ack({ error: 'Błędny identyfikator gracza.' });
    if (room && room !== target) leaveCurrent();
    const res = target.join(token, String(nick ?? ''), socket.id);
    if (typeof res === 'string') return ack({ error: res });
    room = target;
    playerId = res.id;
    socket.join(target.code);
    ack({ ok: true, code: target.code, playerId: res.id });
    target.changed();
  };

  socket.on('create', (msg: { token?: string; nick?: string }, ack: Ack) => {
    if (typeof ack !== 'function') return;
    const code = newCode();
    const created = new Room(code, broadcast);
    rooms.set(code, created);
    enter(created, msg?.token, msg?.nick, ack);
    if (!created.players.length) rooms.delete(code);
  });

  socket.on('join', (msg: { code?: string; token?: string; nick?: string }, ack: Ack) => {
    if (typeof ack !== 'function') return;
    const code = String(msg?.code ?? '').trim().toUpperCase();
    const target = rooms.get(code);
    if (!target) return ack({ error: `Nie ma pokoju ${code || 'o tym kodzie'}.` });
    enter(target, msg?.token, msg?.nick, ack);
  });

  socket.on('act', (action: Action, ack?: Ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    if (!room || !playerId) return reply({ error: 'Nie jesteś w żadnym pokoju.' });
    const error = room.act(playerId, action);
    reply(error ? { error } : { ok: true });
    room.changed();
  });

  // ---------- wyzwanie dnia ----------
  let dailyToken: string | null = null;

  socket.on('daily:join', (msg: { token?: string }, ack: Ack) => {
    if (typeof ack !== 'function') return;
    const token = msg?.token;
    if (typeof token !== 'string' || token.length < 8 || token.length > 64) return ack({ error: 'Błędny identyfikator gracza.' });
    if (dailyToken) socket.leave(dailyChannel(dailyToken));
    dailyToken = token;
    socket.join(dailyChannel(token));
    ack({ ok: true, state: dailyRun(token).publicState() });
  });

  socket.on('daily:act', (action: DailyAction, ack?: Ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    if (!dailyToken) return reply({ error: 'Najpierw otwórz wyzwanie dnia.' });
    const run = dailyRun(dailyToken);
    const error = run.act(action);
    reply(error ? { error } : { ok: true });
    io.to(dailyChannel(dailyToken)).emit('daily:state', run.publicState());
  });

  socket.on('leave', () => {
    if (room && playerId) {
      room.leave(playerId);
      socket.leave(room.code);
      room.changed();
    }
    room = null;
    playerId = null;
  });

  socket.on('disconnect', () => {
    if (!room) return;
    room.disconnect(socket.id);
    room.changed();
  });
});

// Sprzątanie pustych pokoi i prób wyzwania z poprzednich dni.
setInterval(() => {
  const now = Date.now();
  const today = warsawDate(now);
  for (const [key, run] of dailyRuns) {
    if (run.date !== today && run.stage !== 'playing') {
      run.dispose();
      dailyRuns.delete(key);
    }
  }
  for (const [code, room] of rooms) {
    const empty = room.players.every((p) => !p.connected);
    if (empty && now - room.lastActive > 10 * 60 * 1000) {
      room.dispose();
      rooms.delete(code);
    }
  }
}, 60 * 1000).unref();

http.listen(PORT, () => {
  console.log(`Kto da więcej – działa: http://localhost:${PORT}  (tematów: ${TOPICS.length})`);
});
