// Symulacja pełnej gry trzema botami na przyspieszonych timerach.
// Uruchamia serwer na wolnym porcie z TIME_SCALE=0.05 i sprawdza kluczowe zasady.
import { spawn } from 'node:child_process';
import { io, type Socket } from 'socket.io-client';
import { DAILY_START, dailyTopicId, dayNumber, nextDailyAt, warsawDate } from '../server/daily.ts';
import { TOPICS } from '../server/topics.ts';

const PORT = 3999;
const server = spawn(process.execPath, ['server/index.ts'], {
  env: { ...process.env, PORT: String(PORT), TIME_SCALE: '0.2' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise<void>((resolve) => server.stdout!.on('data', (d) => String(d).includes('działa') && resolve()));

let failures = 0;
function check(cond: unknown, msg: string) {
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${msg}`);
  if (!cond) failures++;
}

type State = any;
interface Bot {
  name: string;
  token: string;
  socket: Socket;
  id: string;
  state: State;
  waiters: { pred: (s: State) => boolean; resolve: (s: State) => void }[];
}

function makeBot(name: string, token = `${name}-token-123456`): Bot {
  const bot: Bot = { name, token, socket: io(`http://localhost:${PORT}`, { transports: ['websocket'] }), id: '', state: null, waiters: [] };
  bot.socket.on('state', (s) => {
    bot.state = s;
    bot.waiters = bot.waiters.filter((w) => (w.pred(s) ? (w.resolve(s), false) : true));
  });
  return bot;
}

function until(bot: Bot, pred: (s: State) => boolean, timeout = 15000): Promise<State> {
  if (bot.state && pred(bot.state)) return Promise.resolve(bot.state);
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${bot.name}: timeout`)), timeout);
    bot.waiters.push({ pred, resolve: (s) => (clearTimeout(t), resolve(s)) });
  });
}

const emit = (bot: Bot, ev: string, payload: unknown): Promise<any> =>
  new Promise((resolve) => bot.socket.emit(ev, payload, resolve));
const act = (bot: Bot, type: string, data: object = {}) => emit(bot, 'act', { type, ...data });
const sc2 = (s: State, id: string) => s.players.find((p: any) => p.id === id).score;

try {
  const A = makeBot('Ania');
  const B = makeBot('Bartek');
  const C = makeBot('Celina');

  const created = await emit(A, 'create', { token: A.token, nick: 'Ania' });
  check(/^[A-Z]{4}$/.test(created.code), `pokój utworzony z kodem ${created.code}`);
  A.id = created.playerId;
  B.id = (await emit(B, 'join', { code: created.code.toLowerCase(), token: B.token, nick: 'Bartek' })).playerId;
  C.id = (await emit(C, 'join', { code: created.code, token: C.token, nick: 'Celina' })).playerId;
  const bad = await emit(makeBot('X'), 'join', { code: 'QQQQ', token: 'x-token-123456', nick: 'X' });
  check(bad.error, `zły kod odrzucony: ${bad.error}`);
  const notHost = await act(B, 'start');
  check(notHost.error, 'tylko gospodarz może zacząć');

  // Złote mają własny scenariusz; tu sprawdzamy samą punktację za stawkę.
  await act(A, 'settings', { settings: { categories: ['geografia'], golden: false } });
  await act(A, 'settings', { settings: { times: { answerPerItem: 6, turn: 99, vote: 3 } } });
  {
    const st = await until(A, (s) => s.settings.times.answerPerItem === 6);
    check(st.settings.times.turn === 30, 'czas spoza zakresu przycięty do maksimum (30 s)');
    check(st.settings.times.vote === 10, 'czas głosowania przycięty do minimum (10 s)');
    check((await act(B, 'settings', { settings: { times: { turn: 5 } } })).error, 'czasy zmienia tylko gospodarz');
    await act(A, 'settings', { settings: { times: { turn: 6, vote: 13 } } });
    const fine = await until(A, (s) => s.settings.times.turn === 6);
    check(fine.settings.times.vote === 13, 'czasy ustawia się co 1 s (6 s i 13 s)');
    await act(A, 'settings', { settings: { times: { answerPerItem: 4, turn: 10, vote: 10 } } });
    await until(A, (s) => s.settings.times.turn === 10);
  }
  await act(A, 'start');
  let s = await until(A, (s) => s.phase === 'topic');
  check(s.round.starterId === A.id, 'rundę 1 zaczyna pierwszy gracz');
  check(s.totalRounds === 6, 'gra ma 2 rundy na gracza (6)');
  check(s.round.topic.kategoria === 'geografia', 'temat z włączonej kategorii');
  check(!('odpowiedzi' in s.round.topic), 'lista odpowiedzi nie trafia do przeglądarki');

  // --- Runda 1: Ania licytuje 3, reszta pasuje, Ania wymienia ---
  s = await until(A, (s) => s.phase === 'bidding');
  check((await act(A, 'pass')).error, 'zaczynający nie może spasować bez stawki');
  await act(A, 'bid', { amount: 3 });
  check((await act(B, 'bid', { amount: 3 })).error, 'stawka musi być wyższa o co najmniej 1');
  await act(B, 'pass');
  await act(C, 'pass');
  s = await until(A, (s) => s.phase === 'sold');
  check(s.round.answererId === A.id, 'koniec licytacji → młotek („sprzedane”)');
  check((await act(A, 'answer', { text: 'Polska' })).error, 'w trakcie młotka nie da się jeszcze odpowiadać');
  s = await until(A, (s) => s.phase === 'answering');
  check(s.round.answererId === A.id && s.round.target === 3, 'Ania wymienia 3');

  const topic = TOPICS.find((t) => t.nazwa === s.round.topic.nazwa)!;
  const long = topic.odpowiedzi.find((x, i) => i > 0 && x[0].length >= 7)!;
  const typo = long[0].slice(0, 2) + long[0].slice(3); // jedna litera mniej
  await act(A, 'answer', { text: topic.odpowiedzi[0][0].toUpperCase() });
  await act(A, 'answer', { text: topic.odpowiedzi[0][0] });
  await act(A, 'answer', { text: typo });
  await act(A, 'answer', { text: 'Xyzzyland' });
  s = await until(A, (s) => s.round.answers.length === 4);
  const st = s.round.answers.map((a: any) => a.status).join(',');
  check(st === 'ok,rejected,ok,pending', `statusy: ok/powtórzenie/literówka/spoza listy → ${st}`);
  check(s.round.answers[2].display === long[0], `literówka „${typo}” zaliczona jako „${long[0]}”`);

  await act(B, 'challenge', { answerId: 2 });
  s = await until(A, (s) => s.round.answers[2].status === 'pending');
  check(s.round.answers[2].challengedBy === 'Bartek', 'Bartek kwestionuje odpowiedź');

  check((await act(A, 'answer', { text: 'test' })).ok, 'odpowiadający dalej może pisać');
  await act(A, 'finish');
  s = await until(A, (s) => s.phase === 'voting');
  check(true, 'koniec wymieniania → głosowanie');
  // pending: #2 (zakwestionowana), #3 Xyzzyland, #4 test
  await act(A, 'vote', { answerId: 3, accept: true });
  await act(B, 'vote', { answerId: 2, accept: true });
  await act(C, 'vote', { answerId: 2, accept: true });
  await act(B, 'vote', { answerId: 3, accept: true });
  await act(C, 'vote', { answerId: 3, accept: false }); // 1:1 → remis dla odpowiadającego
  await act(B, 'vote', { answerId: 4, accept: false });
  await act(C, 'vote', { answerId: 4, accept: false });
  s = await until(A, (s) => s.phase === 'result');
  check(s.round.answers[3].status === 'ok', 'remis w głosowaniu = zaliczone');
  check(s.round.answers[4].status === 'rejected', 'większość na nie = odrzucone');
  check(s.round.result.success && s.players.find((p: any) => p.id === A.id).score === 3, 'Ania +3');

  // --- Runda 2: Bartek 2, Celina 5, Ania pas, Bartek pas → Celina nie daje rady, Bartek przejmuje ---
  await act(A, 'next');
  s = await until(A, (s) => s.phase === 'bidding' && s.round.no === 2);
  check(s.round.starterId === B.id, 'rundę 2 zaczyna następny gracz (Bartek)');
  await act(B, 'bid', { amount: 2 });
  await act(C, 'bid', { amount: 5 });
  await act(A, 'pass');
  await act(B, 'pass');
  s = await until(A, (s) => s.phase === 'answering');
  check(s.round.answererId === C.id && s.round.target === 5, 'Celina wymienia 5');
  const topic2 = TOPICS.find((t) => t.nazwa === s.round.topic.nazwa)!;
  await act(C, 'answer', { text: topic2.odpowiedzi[0][0] });
  await until(A, (s) => s.round.answers.length === 1);

  // Rozłączenie i powrót Celiny z tym samym tokenem.
  C.socket.disconnect();
  await until(A, (s) => s.players.find((p: any) => p.id === C.id)?.connected === false);
  const C2 = makeBot('Celina', C.token);
  const back = await emit(C2, 'join', { code: created.code, token: C.token, nick: 'ktoś' });
  check(back.playerId === C.id, 'po powrocie Celina ma to samo id');
  await act(C2, 'visibility', { hidden: true });
  s = await until(A, (s) => s.round.awayCount === 1);
  check(s.players.find((p: any) => p.id === C.id).away, 'wyjście z karty widoczne dla wszystkich');
  await act(C2, 'visibility', { hidden: false });
  await act(C2, 'finish');
  s = await until(A, (s) => s.phase === 'steal');
  const score = (id: string) => s.players.find((p: any) => p.id === id).score;
  check(s.round.steal.playerId === B.id && s.round.steal.needed === 4 && s.round.steal.stage === 'intro', 'przejęcie: Bartek, brakuje 4');
  check(score(C.id) === -3 && !s.round.result, 'Celina −3, wynik czeka na koniec przejęcia');
  check(!('odpowiedzi' in s.round.topic) && !('draft' in s.round), 'przy przejęciu lista odpowiedzi nie trafia do przeglądarki');
  check((await act(B, 'answer', { text: topic2.odpowiedzi[1][0] })).error, 'w trakcie zapowiedzi nie da się jeszcze odpowiadać');
  check((await act(A, 'answer', { text: topic2.odpowiedzi[1][0] })).error, 'odpowiada tylko przejmujący');
  s = await until(A, (s) => s.round.steal?.stage === 'answering');
  check(s.timerTotal === Math.round((5000 + 4000 * 4) * 0.2), 'czas przejęcia: 5 s + 4 s × 4 brakujące');
  await act(B, 'answer', { text: topic2.odpowiedzi[0][0] });
  await act(B, 'answer', { text: 'Xyzzyland' });
  for (let i = 1; i <= 4; i++) await act(B, 'answer', { text: topic2.odpowiedzi[i][0] });
  s = await until(A, (s) => s.phase === 'result');
  const sa = s.round.steal.answers.map((a: any) => a.status).join(',');
  check(sa === 'rejected,rejected,ok,ok,ok,ok', `przejęcie: powtórka i spoza listy odrzucone, 4 trafione → ${sa}`);
  check(s.round.result.steal.success && score(B.id) === 3, 'udane przejęcie: Bartek + połowa stawki (3)');
  check(score(C.id) === -3 && score(A.id) === 3, 'pozostali bez zmian');

  // --- Pauza ---
  await act(A, 'next');
  await until(A, (s) => s.phase === 'topic' && s.round.no === 3);
  await act(A, 'pause', { paused: true });
  await new Promise((r) => setTimeout(r, 1500));
  check(A.state.phase === 'topic' && A.state.paused, 'pauza zatrzymuje timer');
  await act(A, 'pause', { paused: false });

  // --- Reszta gry sama: zaczynający gra o 1, nikt nic nie wpisuje ---
  s = await until(A, (s) => s.phase === 'gameover', 150000);
  check(s.winners.length >= 1, `koniec gry, wygrywa: ${s.winners.map((id: string) => s.players.find((p: any) => p.id === id).nick).join(', ')}`);
  console.log('Wyniki:', s.players.map((p: any) => `${p.nick} ${p.score}`).join(', '));
  check(s.stats?.highestBid && s.stats.highestBid.amount >= 5, `ciekawostka: najwyższa stawka ${s.stats?.highestBid?.amount}`);
  check(s.stats?.bestRound?.playerId === A.id && s.stats.bestRound.ok >= 3, 'ciekawostka: najlepsza runda Ani (3 trafione)');
  check(s.stats?.biggestFail && s.stats.biggestFail.target - s.stats.biggestFail.ok >= 1, 'ciekawostka: największa wtopa zapisana');
  {
    const h = s.history;
    const regular = h.filter((r: any) => !r.tiebreak);
    check(regular.length === s.roundNo && regular.every((r: any, i: number) => r.no === i + 1), `historia: ${h.length} rund w kolejności`);
    check(h[1].steal?.player === 'Bartek' && h[1].steal.answers.length === 6 && h[1].answerer === 'Celina', 'historia: runda 2 z przejęciem Bartka i jego odpowiedziami');
    check(h.every((r: any) => r.answers.every((x: any) => !('key' in x) && !('item' in x))), 'historia: bez kluczy i numerów pozycji');
  }

  for (const b of [A, B, C2]) b.socket.disconnect();

  // --- Tryby gry, długość gry i filtr trudności ---
  {
    const P = makeBot('Patryk', 'Patryk-token-pr1');
    const R = makeBot('Róża', 'Roza-token-pr1');
    const room = await emit(P, 'create', { token: P.token, nick: 'Patryk' });
    P.id = room.playerId;
    R.id = (await emit(R, 'join', { code: room.code, token: R.token, nick: 'Róża' })).playerId;
    let w = await until(P, (s) => s.players.length === 2);
    const k = w.presets.klasyczna;
    check(
      w.settings.preset === 'klasyczna' && w.settings.roundsPerPlayer === 2 && w.settings.difficulty.length === 3 && w.settings.times.turn === k.times.turn,
      'nowy pokój: tryb klasyczny (dotychczasowe domyślne)',
    );
    await act(P, 'settings', { settings: { preset: 'szybka' } });
    w = await until(P, (s) => s.settings.preset === 'szybka');
    const q = w.presets.szybka;
    check(
      w.settings.roundsPerPlayer === q.roundsPerPlayer && !w.settings.steal && !w.settings.openTopics && w.settings.times.answerPerItem === q.times.answerPerItem && w.settings.difficulty.join() === '1,2',
      'tryb szybki ustawia swoje wartości',
    );
    await act(P, 'settings', { settings: { categories: ['geografia', 'polska'] } });
    w = await until(P, (s) => s.settings.categories.length === 2);
    check(w.settings.preset === 'szybka', 'zmiana kategorii nie zmienia trybu');
    check((await act(P, 'settings', { settings: { difficulty: [] } })).error, 'bez żadnej trudności: błąd');
    await act(P, 'settings', { settings: { difficulty: [3, 7], roundsPerPlayer: 9 } });
    w = await until(P, (s) => s.settings.preset === 'wlasna');
    check(w.settings.difficulty.join() === '3' && w.settings.roundsPerPlayer === 3, 'inna zmiana → „Własna”; trudność odfiltrowana, rundy przycięte do 3');
    check(w.settings.times.answerPerItem === q.times.answerPerItem, '„Własna” zaczyna od wartości poprzedniego trybu');
    await act(P, 'settings', { settings: { roundsPerPlayer: 1 } });
    await until(P, (s) => s.settings.roundsPerPlayer === 1);
    await act(P, 'start');
    w = await until(P, (s) => s.phase === 'topic');
    check(w.totalRounds === 2, `każdy zaczyna 1× → ${w.totalRounds} rundy przy 2 graczach`);
    check(w.round.topic.trudnosc === 3 && ['geografia', 'polska'].includes(w.round.topic.kategoria), `filtr trudności: ${w.round.topic.nazwa} (${w.round.topic.trudnosc})`);
    for (const b of [P, R]) b.socket.disconnect();
  }

  // --- Przejęcie nieudane, limit 40 s i wyłączona opcja ---
  {
    const D = makeBot('Dorota', 'Dorota-token-st1');
    const E = makeBot('Emil', 'Emil-token-st1');
    const room = await emit(D, 'create', { token: D.token, nick: 'Dorota' });
    D.id = room.playerId;
    E.id = (await emit(E, 'join', { code: room.code, token: E.token, nick: 'Emil' })).playerId;
    // Przejęcie istnieje tylko przy temacie z listą.
    await act(D, 'settings', { settings: { openTopics: false } });
    await until(D, (s) => s.settings.openTopics === false);
    await act(D, 'start');
    await until(D, (s) => s.phase === 'bidding');
    await act(D, 'bid', { amount: 19 });
    await act(E, 'bid', { amount: 20 });
    await act(D, 'pass');
    await until(D, (s) => s.phase === 'answering');
    await act(E, 'finish');
    let w = await until(D, (s) => s.phase === 'steal' && s.round.steal.stage === 'answering');
    check(w.round.steal.playerId === D.id && w.timerTotal === 40000 * 0.2, 'przejęcie 20 pozycji: czas obcięty do 40 s');
    await act(D, 'answer', { text: 'Xyzzyland' });
    await act(D, 'finish');
    w = await until(D, (s) => s.phase === 'result');
    const sc = (id: string) => w.players.find((p: any) => p.id === id).score;
    check(!w.round.result.steal.success && sc(D.id) === 1 && sc(E.id) === -10, 'nieudane przejęcie: +1, licytujący −10');

    await act(D, 'lobby');
    await until(D, (s) => s.phase === 'lobby');
    await act(D, 'settings', { settings: { steal: false } });
    await until(D, (s) => s.settings.steal === false);
    await act(D, 'start');
    await until(D, (s) => s.phase === 'bidding');
    await act(D, 'bid', { amount: 2 });
    await act(E, 'bid', { amount: 3 });
    await act(D, 'pass');
    await until(D, (s) => s.phase === 'answering');
    await act(E, 'finish');
    w = await until(D, (s) => s.phase === 'result' || s.phase === 'steal');
    check(w.phase === 'result' && w.round.result.secondId === D.id && !w.round.result.steal && sc2(w, D.id) === 1, 'bez przejęcia: +1 dla drugiej stawki jak dotąd');
    D.socket.disconnect();
    E.socket.disconnect();
  }

  // --- Własne tematy i tematy otwarte ---
  {
    const H = makeBot('Hania', 'Hania-token-ct1');
    const I = makeBot('Igor', 'Igor-token-ct1');
    const room = await emit(H, 'create', { token: H.token, nick: 'Hania' });
    H.id = room.playerId;
    I.id = (await emit(I, 'join', { code: room.code, token: I.token, nick: 'Igor' })).playerId;
    await act(H, 'settings', { settings: { topicSource: 'custom' } });
    await until(H, (s) => s.settings.topicSource === 'custom');
    check((await act(H, 'start')).error, 'tylko własne bez tematów: start odrzucony');
    check((await act(I, 'addTopic', { name: 'Rzeczy w plecaku' })).error, 'tematy dodaje tylko gospodarz');
    check((await act(H, 'addTopic', { name: 'ab' })).error, 'temat krótszy niż 3 znaki odrzucony');
    check((await act(H, 'addTopic', { name: 'x'.repeat(61) })).error, 'temat dłuższy niż 60 znaków odrzucony');
    check(!(await act(H, 'addTopic', { name: '  Rzeczy  w plecaku ' })).error, 'temat dodany');
    check((await act(H, 'addTopic', { name: 'rzeczy w PLECAKU!' })).error, 'powtórzony temat odrzucony');
    for (let i = 1; i < 20; i++) await act(H, 'addTopic', { name: `Temat numer ${i}` });
    check((await act(H, 'addTopic', { name: 'Temat ponad limit' })).error, 'najwyżej 20 własnych tematów');
    let w = await until(I, (s) => s.settings.customTopics.length === 20);
    check(w.settings.customTopics[0] === 'Rzeczy w plecaku', 'gracze widzą listę, spacje przycięte');
    check((await act(I, 'removeTopic', { name: 'Temat numer 1' })).error, 'tematy usuwa tylko gospodarz');
    for (let i = 1; i < 20; i++) await act(H, 'removeTopic', { name: `Temat numer ${i}` });
    w = await until(H, (s) => s.settings.customTopics.length === 1);
    await act(H, 'settings', { settings: { times: { vote: 20 } } });
    await until(H, (s) => s.settings.times.vote === 20);

    await act(H, 'start');
    w = await until(H, (s) => s.phase === 'topic');
    check(w.round.topic.nazwa === 'Rzeczy w plecaku' && w.round.topic.otwarty, 'runda z własnym tematem, oznaczonym jako otwarty');
    await until(H, (s) => s.phase === 'bidding');
    const [first, second] = w.round.starterId === H.id ? [H, I] : [I, H];
    await act(first, 'bid', { amount: 2 });
    await act(second, 'bid', { amount: 3 });
    await act(first, 'pass');
    await until(H, (s) => s.phase === 'answering');
    for (const text of ['Kanapka', 'kanapka!', 'Zeszyt', 'Xyzzy']) await act(second, 'answer', { text });
    w = await until(H, (s) => s.round.answers.length === 4);
    const st = w.round.answers.map((a: any) => a.status).join(',');
    check(st === 'pending,rejected,pending,pending', `temat otwarty: wszystko do sprawdzenia, powtórka raz (${st})`);
    await act(second, 'finish');
    w = await until(H, (s) => s.phase === 'voting');
    check(w.timerTotal === (20000 + 2000 * 3) * 0.2, 'głosowanie: ustawione 20 s + 2 s za każdą odpowiedź do sprawdzenia');
    const xyzzy = w.round.answers.find((a: any) => a.text === 'Xyzzy');
    await act(first, 'vote', { answerId: xyzzy.id, accept: false });
    await act(first, 'votingDone');
    w = await until(H, (s) => s.phase === 'result' || s.phase === 'steal');
    check(w.phase === 'result' && !w.round.result.steal, 'temat otwarty: bez przejęcia');
    check(w.round.result.missed.length === 0, 'temat otwarty: bez próbki „nie padło”');
    check(sc2(w, second.id) === -2 && sc2(w, first.id) === 1, 'odrzucona w głosowaniu: 2/3, wtopa −2, druga stawka +1');

    await act(H, 'lobby');
    await until(H, (s) => s.phase === 'lobby');
    await act(H, 'settings', { settings: { topicSource: 'base', openTopics: false } });
    w = await until(H, (s) => s.settings.topicSource === 'base' && !s.settings.openTopics);
    await act(H, 'start');
    w = await until(H, (s) => s.phase === 'topic');
    check(!w.round.topic.otwarty && w.round.topic.nazwa !== 'Rzeczy w plecaku', 'tylko baza bez tematów otwartych: temat z listą');
    await act(H, 'lobby');
    await until(H, (s) => s.phase === 'lobby');
    await act(H, 'settings', { settings: { openTopics: true, categories: ['imprezowe'] } });
    await until(H, (s) => s.settings.openTopics && s.settings.categories.length === 1);
    await act(H, 'start');
    w = await until(H, (s) => s.phase === 'topic');
    check(w.round.topic.otwarty && w.round.topic.kategoria === 'imprezowe', `temat otwarty z bazy: „${w.round.topic.nazwa}”`);
    H.socket.disconnect();
    I.socket.disconnect();
  }

  // --- Złote odpowiedzi ---
  {
    const J = makeBot('Jola', 'Jola-token-gold');
    const K = makeBot('Karol', 'Karol-token-gold');
    const room = await emit(J, 'create', { token: J.token, nick: 'Jola' });
    J.id = room.playerId;
    K.id = (await emit(K, 'join', { code: room.code, token: K.token, nick: 'Karol' })).playerId;
    let w = await until(J, (s) => s.players.length === 2);
    check(w.settings.golden === true, 'złote odpowiedzi domyślnie włączone');
    await act(J, 'settings', { settings: { categories: ['geografia'] } });
    await act(J, 'start');
    w = await until(J, (s) => s.phase === 'bidding');
    const topicOf = (st: State) => TOPICS.find((t) => t.nazwa === st.round.topic.nazwa)!;
    let t = topicOf(w);
    const golds = (t.zlote ?? []).slice();
    const plain = t.odpowiedzi.map((x) => x[0]).find((n) => !golds.includes(n))!;
    check(golds.length >= 3 && !('zlote' in w.round.topic) && !('gold' in w.round.topic), `temat „${t.nazwa}”: złote nie trafiają do przeglądarki`);
    check(!golds.some((g) => JSON.stringify(w).includes(g)), 'stan gry nie zdradza nazw złotych odpowiedzi');
    await act(J, 'bid', { amount: 3 });
    await act(K, 'pass');
    await until(J, (s) => s.phase === 'answering');
    for (const text of [golds[0], plain]) await act(J, 'answer', { text });
    w = await until(K, (s) => s.round.answers.length === 2);
    const flags = w.round.answers.map((a: any) => `${a.status}${a.gold ? '+złota' : ''}`).join(',');
    check(flags === 'ok+złota,ok', `złota widoczna dopiero przy zaliczonej (${flags})`);
    await act(K, 'challenge', { answerId: 0 });
    w = await until(K, (s) => s.round.answers[0].status === 'pending');
    check(!w.round.answers[0].gold, 'zakwestionowana złota odpowiedź traci znacznik');
    for (const text of [golds[1], golds[2]]) await act(J, 'answer', { text });
    await until(K, (s) => s.phase === 'voting');
    await act(K, 'vote', { answerId: 0, accept: false });
    await act(K, 'votingDone');
    w = await until(J, (s) => s.phase === 'result');
    let res = w.round.result;
    check(res.success && res.delta === 3 && res.gold[J.id] === 2 && res.deltas[J.id] === 5 && sc2(w, J.id) === 5,
      'udana runda: +3 za stawkę i osobno +2 za złote (pierwsza odrzucona w głosowaniu)');
    check(w.stats.mostGold?.playerId === J.id && w.stats.mostGold.count === 2, 'ciekawostki: najwięcej złotych');

    // Runda 2: Karol zaczyna, Jola licytuje 6 i nie daje rady, Karol przejmuje.
    await act(J, 'next');
    w = await until(J, (s) => s.phase === 'bidding' && s.round.no === 2);
    t = topicOf(w);
    const g2 = (t.zlote ?? []).slice();
    await act(K, 'bid', { amount: 5 });
    await act(J, 'bid', { amount: 6 });
    await act(K, 'pass');
    await until(J, (s) => s.phase === 'answering');
    await act(J, 'answer', { text: g2[0] });
    await act(J, 'finish');
    await until(K, (s) => s.phase === 'steal' && s.round.steal.stage === 'answering');
    await act(K, 'answer', { text: g2[1] });
    w = await until(K, (s) => s.round.steal.answers.length === 1);
    check(w.round.steal.answers[0].gold === true, 'przejęcie: zaliczona złota odpowiedź błyska');
    await act(K, 'finish');
    w = await until(J, (s) => s.phase === 'result' && s.round.no === 2);
    res = w.round.result;
    check(!res.success && res.gold[J.id] === 1 && res.deltas[J.id] === -3 + 1, 'nieudana runda: −3 za stawkę, ale +1 za złotą');
    check(!res.steal.success && res.gold[K.id] === 1 && res.deltas[K.id] === 1 + 1, 'nieudane przejęcie: +1 i +1 za złotą');
    check(w.stats.mostGold.count === 3 && w.stats.mostGold.playerId === J.id, 'najwięcej złotych liczy całą grę');

    await act(J, 'lobby');
    await until(J, (s) => s.phase === 'lobby');
    await act(J, 'settings', { settings: { golden: false } });
    await until(J, (s) => s.settings.golden === false);
    await act(J, 'start');
    w = await until(J, (s) => s.phase === 'bidding');
    t = topicOf(w);
    await act(J, 'bid', { amount: 1 });
    await act(K, 'pass');
    await until(J, (s) => s.phase === 'answering');
    await act(J, 'answer', { text: t.zlote![0] });
    w = await until(J, (s) => s.phase === 'result');
    check(!w.round.answers[0].gold && !Object.keys(w.round.result.gold).length && sc2(w, J.id) === 1, 'wyłączone złote: bez znacznika i bez bonusu');
    J.socket.disconnect();
    K.socket.disconnect();
  }

  // --- Walkower: zostaje jeden gracz ---
  {
    const P = makeBot('Piotr', 'Piotr-token-wo1');
    const Q = makeBot('Kasia', 'Kasia-token-wo1');
    const R = makeBot('Rysiek', 'Rysiek-token-wo1');
    const room = await emit(P, 'create', { token: P.token, nick: 'Piotr' });
    P.id = room.playerId;
    Q.id = (await emit(Q, 'join', { code: room.code, token: Q.token, nick: 'Kasia' })).playerId;
    R.id = (await emit(R, 'join', { code: room.code, token: R.token, nick: 'Rysiek' })).playerId;
    await act(P, 'start');
    await until(P, (s) => s.phase === 'topic');

    R.socket.emit('leave');
    let w = await until(P, (s) => s.players.find((p: any) => p.id === R.id)?.connected === false);
    check(w.phase !== 'gameover' && !w.aloneDeadline, 'po wyjściu jednego z trzech gra toczy się dalej');

    Q.socket.disconnect();
    w = await until(P, (s) => !!s.aloneDeadline);
    check(w.phase !== 'gameover', 'po rozłączeniu gra czeka na powrót (odliczanie walkowera)');
    const Q2 = makeBot('Kasia', Q.token);
    await emit(Q2, 'join', { code: room.code, token: Q.token, nick: 'Kasia' });
    w = await until(P, (s) => !s.aloneDeadline);
    check(w.phase !== 'gameover', 'powrót gracza przerywa odliczanie');

    Q2.socket.disconnect();
    w = await until(P, (s) => s.phase === 'gameover', 15000);
    check(w.walkover && w.winners.length === 1 && w.winners[0] === P.id, 'po 30 s (×0,2) Piotr wygrywa walkowerem');
    P.socket.disconnect();

    // „Wyjdź” jedynego przeciwnika: walkower od razu.
    const X = makeBot('Xawery', 'Xawery-token-wo2');
    const Y = makeBot('Yga', 'Yga-token-wo2');
    const room2 = await emit(X, 'create', { token: X.token, nick: 'Xawery' });
    X.id = room2.playerId;
    Y.id = (await emit(Y, 'join', { code: room2.code, token: Y.token, nick: 'Yga' })).playerId;
    await act(X, 'start');
    await until(Y, (s) => s.phase === 'topic');
    X.socket.emit('leave');
    w = await until(Y, (s) => s.phase === 'gameover', 2000);
    check(w.walkover && w.winners[0] === Y.id && w.hostId === Y.id, 'po „Wyjdź” gospodarza Yga wygrywa od razu i zostaje gospodarzem');
    Y.socket.disconnect();
  }

  // --- Wyzwanie dnia: wybór tematu ---
  {
    check(warsawDate(Date.UTC(2026, 11, 17, 23, 30)) === '2026-12-18', 'data wyzwania w strefie Warszawy (zima: 23:30 UTC = następny dzień)');
    check(warsawDate(Date.UTC(2027, 6, 1, 22, 30)) === '2027-07-02', 'data wyzwania w strefie Warszawy (lato: 22:30 UTC = następny dzień)');
    check(warsawDate(Date.UTC(2026, 11, 17, 22, 30)) === '2026-12-17', '22:30 UTC zimą to jeszcze ten sam dzień');
    check(dayNumber(DAILY_START) === 1 && dayNumber('2027-01-16') === 31, 'numer wyzwania: #1 w dniu startu, #31 po 30 dniach');
    check(nextDailyAt(Date.UTC(2026, 11, 17, 12)) === Date.UTC(2026, 11, 17, 23), 'następne wyzwanie o północy czasu polskiego (zima 23:00 UTC)');
    check(nextDailyAt(Date.UTC(2027, 6, 1, 12)) === Date.UTC(2027, 6, 1, 22), 'następne wyzwanie o północy czasu polskiego (lato 22:00 UTC)');
    check(dailyTopicId('2027-03-05') === dailyTopicId('2027-03-05'), 'temat dnia jest stały dla daty');
    let prev = dailyTopicId(DAILY_START);
    let repeats = 0;
    const seen = new Set([prev]);
    for (let i = 1; i <= 120; i++) {
      const d = new Date(Date.parse(`${DAILY_START}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10);
      const id = dailyTopicId(d);
      if (id === prev) repeats++;
      seen.add(id);
      prev = id;
    }
    check(repeats === 0, 'temat nigdy nie powtarza się dzień po dniu (120 dni)');
    check(seen.size > 30, `tematy się zmieniają (${seen.size} różnych w 121 dni)`);
    const open = new Set(TOPICS.filter((t) => t.otwarty).map((t) => t.id));
    let openPicked = 0;
    for (let i = 0; i < 365; i++) if (open.has(dailyTopicId(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)))) openPicked++;
    check(openPicked === 0, `wyzwanie dnia nie losuje tematów otwartych (${open.size} w bazie)`);
    check(dailyTopicId('2027-01-01', ['a', 'b', 'c']) === dailyTopicId('2027-01-01', ['a', 'b', 'c']), 'wybór zależy tylko od daty i listy id');
  }

  // --- Wyzwanie dnia: jedna próba ---
  {
    const G = makeBot('Gosia', 'Gosia-token-daily');
    const dstate = (bot: Bot) => new Promise<any>((res) => bot.socket.once('daily:state', res));
    check((await emit(G, 'daily:act', { type: 'start' })).error, 'bez otwarcia wyzwania nie da się zacząć');
    let j = await emit(G, 'daily:join', { token: G.token });
    check(j.state.stage === 'ready' && j.state.topic === null && j.state.number === dayNumber(warsawDate()), 'przed startem temat jest ukryty');
    const started = dstate(G);
    await emit(G, 'daily:act', { type: 'start' });
    let d = await started;
    const dt = TOPICS.find((t) => t.nazwa === d.topic.nazwa)!;
    check(dt.id === dailyTopicId(warsawDate()) && d.stage === 'playing', `start: temat dnia „${dt.nazwa}”`);
    check(d.timerTotal === 60000 * 0.2 && !('odpowiedzi' in d.topic), '60 s (×0,2), lista odpowiedzi nie trafia do przeglądarki');
    check((await emit(G, 'daily:act', { type: 'start' })).error, 'drugi start w trakcie odrzucony');
    const dGold = dt.zlote![0];
    for (const text of [dt.odpowiedzi[0][0], dt.odpowiedzi[0][0], 'Xyzzyland', dt.odpowiedzi[1][0], dGold]) {
      await emit(G, 'daily:act', { type: 'answer', text });
    }
    // Odświeżenie: nowe połączenie z tym samym tokenem wraca do trwającej próby.
    const G2 = makeBot('Gosia', G.token);
    j = await emit(G2, 'daily:join', { token: G.token });
    const ds = j.state.answers.map((a: any) => a.status).join(',');
    check(j.state.stage === 'playing' && ds === 'ok,rejected,rejected,ok,ok' && j.state.ok === 3, `po odświeżeniu ta sama próba: ${ds}`);
    const goldNames = new Set(dt.zlote ?? []);
    const expectGold = [dt.odpowiedzi[0][0], dt.odpowiedzi[1][0], dGold].filter((n) => goldNames.has(n)).length;
    check(j.state.gold === expectGold && j.state.answers.filter((a: any) => a.gold).length === expectGold, `wyzwanie: licznik złotych (${expectGold})`);
    check(!('zlote' in j.state.topic), 'wyzwanie: lista złotych nie trafia do przeglądarki');
    d = await new Promise<any>((res) => G2.socket.on('daily:state', (s) => s.stage === 'done' && res(s)));
    check(d.ok === 3 && d.listSize === dt.odpowiedzi.length && d.missed.length > 0, 'po 60 s koniec: 3 trafione i „nie padło”');
    check(d.nextAt === nextDailyAt(), 'wynik podaje czas następnego wyzwania');
    j = await emit(G2, 'daily:join', { token: G.token });
    check(j.state.stage === 'done' && (await emit(G2, 'daily:act', { type: 'start' })).error, 'drugi raz tego samego dnia: tylko wynik');
    G.socket.disconnect();
    G2.socket.disconnect();
  }
} catch (e) {
  console.error(e);
  failures++;
} finally {
  server.kill();
}
console.log(failures ? `\n${failures} błędów` : '\nWszystko działa.');
process.exit(failures ? 1 : 0);
