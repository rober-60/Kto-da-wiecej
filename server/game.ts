import { randomBytes } from 'node:crypto';
import { matchAnswer, matchKey } from './match.ts';
import { CATEGORIES, TOPICS, customTopic, type Topic } from './topics.ts';

export type Phase = 'lobby' | 'topic' | 'bidding' | 'sold' | 'answering' | 'voting' | 'steal' | 'result' | 'gameover';

export interface Player {
  id: string;
  token: string;
  nick: string;
  score: number;
  sockets: Set<string>;
  connected: boolean;
  away: boolean;
  /** Sam kliknął „Wyjdź” w trakcie gry (nie czekamy na jego powrót). */
  left: boolean;
}

export interface Answer {
  id: number;
  text: string;
  key: string;
  status: 'ok' | 'rejected' | 'pending';
  item: number | null;
  display: string | null;
  note: string | null;
  challengedBy: string | null;
}

/** Wynik przejęcia po wtopie (gracz z drugą stawką próbował dokończyć). */
interface StealResult {
  playerId: string;
  needed: number;
  ok: number;
  success: boolean;
  delta: number;
  reason: string | null;
}

/** Odpowiedź w wersji dla przeglądarek: bez klucza dopasowania i numeru pozycji. */
interface PublicAnswer {
  text: string;
  status: Answer['status'];
  display: string | null;
  note: string | null;
  gold: boolean;
}

/** Zapis zakończonej rundy do historii na ekranie końca gry. Nicki zapisane, bo gracz mógł już wyjść. */
interface RoundRecord {
  no: number;
  tiebreak: boolean;
  topic: string;
  answerer: string;
  target: number;
  ok: number;
  success: boolean;
  delta: number;
  gold: number;
  answers: PublicAnswer[];
  steal: { player: string; needed: number; ok: number; success: boolean; delta: number; answers: PublicAnswer[] } | null;
}

interface RoundResult {
  success: boolean;
  answererId: string;
  ok: number;
  target: number;
  delta: number;
  secondId: string | null;
  reason: string | null;
  listSize: number;
  /** Losowa próbka pozycji, które nie padły (do 4). */
  missed: string[];
  /** Ile pozycji z listy w ogóle nie padło (razem z próbką). */
  unnamed: number;
  /** Łączna zmiana punktów w rundzie (stawka + złote). */
  deltas: Record<string, number>;
  /** Złote bonusy w rundzie: gracz → liczba złotych (każda +1), osobno od punktów za stawkę. */
  gold: Record<string, number>;
  steal: StealResult | null;
}

/** Przejęcie: najpierw zapowiedź (`intro`), potem czas na dopisanie brakujących pozycji. */
interface Steal {
  playerId: string;
  /** Ile pozycji brakowało licytującemu do stawki. */
  needed: number;
  stage: 'intro' | 'answering';
  answers: Answer[];
  awayCount: number;
}

interface Round {
  no: number;
  tiebreak: boolean;
  topic: Topic;
  starterId: string;
  eligible: string[];
  bids: Record<string, number>;
  highBid: number;
  highBidder: string | null;
  passed: string[];
  turnId: string | null;
  answererId: string | null;
  target: number;
  answers: Answer[];
  awayCount: number;
  votes: Record<number, Record<string, boolean>>;
  votingDone: string[];
  result: RoundResult | null;
  steal: Steal | null;
  /** Wynik licytującego czekający na koniec przejęcia (nie idzie do przeglądarek). */
  draft: RoundResult | null;
}

/** Czasy (s), które gospodarz ustawia suwakami w lobby. Reszta czasów jest stała (T). */
export interface Times {
  turn: number; // decyzja w licytacji
  answerPerItem: number; // wymienianie: sekundy za każdą zadeklarowaną pozycję
  vote: number; // głosowanie: podstawa, do której dochodzi T.voteAnswer za każdą odpowiedź do sprawdzenia
}

export type PresetId = 'klasyczna' | 'szybka';

export interface Settings {
  /** Gotowy tryb albo „własna”, gdy gospodarz zmienił cokolwiek poza kategoriami. */
  preset: PresetId | 'wlasna';
  endMode: 'rounds' | 'points';
  /** Przy endMode 'rounds': ile razy każdy gracz zaczyna licytację (1–3). */
  roundsPerPlayer: number;
  /** Dozwolone poziomy trudności tematów z bazy (1–3); własne tematy ich nie mają. */
  difficulty: number[];
  categories: string[];
  awayLoses: boolean;
  /** Przejęcie po wtopie przez gracza z drugą stawką. */
  steal: boolean;
  /** Złote odpowiedzi: +1 za każdą zaliczoną, niezależnie od wyniku rundy. */
  golden: boolean;
  /** Skąd losujemy tematy: baza + własne, tylko własne, tylko baza. */
  topicSource: 'mixed' | 'custom' | 'base';
  /** Czy wbudowane tematy otwarte (bez listy) mogą wypaść. */
  openTopics: boolean;
  /** Własne tematy gospodarza (same nazwy). */
  customTopics: string[];
  times: Times;
}

export const MAX_CUSTOM_TOPICS = 20;
export const CUSTOM_TOPIC_LEN = { min: 3, max: 60 };

/** Zakresy suwaków. `def` to wartość domyślna z planu gry. */
export const TIME_RANGES: Record<keyof Times, { min: number; max: number; step: number; def: number }> = {
  turn: { min: 5, max: 30, step: 1, def: 10 },
  answerPerItem: { min: 3, max: 10, step: 1, def: 4 },
  vote: { min: 10, max: 60, step: 1, def: 10 },
};
export const ROUNDS_PER_PLAYER = { min: 1, max: 3 };

/** Wartości, które ustawia gotowy tryb. Kategorie, źródło tematów i własne tematy zostają bez zmian. */
type PresetValues = Pick<Settings, 'endMode' | 'roundsPerPlayer' | 'difficulty' | 'steal' | 'golden' | 'openTopics' | 'awayLoses' | 'times'>;

export const PRESETS: Record<PresetId, PresetValues> = {
  // Klasyczna = dotychczasowe ustawienia domyślne.
  klasyczna: {
    endMode: 'rounds',
    roundsPerPlayer: 2,
    difficulty: [1, 2, 3],
    steal: true,
    golden: true,
    openTopics: true,
    awayLoses: false,
    times: { turn: TIME_RANGES.turn.def, answerPerItem: TIME_RANGES.answerPerItem.def, vote: TIME_RANGES.vote.def },
  },
  // Szybka: mniej rund, bez trudnych tematów i bez etapów, które wydłużają rundę (przejęcie, tematy otwarte).
  szybka: {
    endMode: 'rounds',
    roundsPerPlayer: 1,
    difficulty: [1, 2],
    steal: false,
    golden: true,
    openTopics: false,
    awayLoses: false,
    times: { turn: 10, answerPerItem: 3, vote: 10 },
  },
};

const presetValues = (id: PresetId): PresetValues => structuredClone(PRESETS[id]);

export type Action =
  | { type: 'start' }
  | { type: 'settings'; settings: Partial<Settings> }
  | { type: 'bid'; amount: number }
  | { type: 'pass' }
  | { type: 'answer'; text: string }
  | { type: 'finish' }
  | { type: 'challenge'; answerId: number }
  | { type: 'vote'; answerId: number; accept: boolean }
  | { type: 'votingDone' }
  | { type: 'visibility'; hidden: boolean }
  | { type: 'pause'; paused: boolean }
  | { type: 'next' }
  | { type: 'lobby' }
  | { type: 'addTopic'; name: string }
  | { type: 'removeTopic'; name: string };

// TIME_SCALE pozwala przyspieszyć timery w testach (np. 0.05).
const SCALE = Number(process.env.TIME_SCALE ?? 1) || 1;
// Czasy stałe (ms). Ustawiane przez gospodarza są w settings.times.
const T = {
  topic: 5000,
  sold: 2600, // animacja młotka: „po raz pierwszy, po raz drugi, sprzedane!”
  answerBase: 15000,
  // Głosowanie: settings.times.vote + voteAnswer za każdą odpowiedź do sprawdzenia, najwyżej o voteExtraMax więcej.
  voteAnswer: 2000,
  voteExtraMax: 30000,
  review: 6000,
  result: 9000,
  lobbyGrace: 15000,
  alone: 30000, // tyle czekamy na powrót innych, zanim zostały gracz wygra walkowerem
  stealIntro: 2500, // zapowiedź „Przejęcie! … ma szansę”
  stealBase: 5000, // przejęcie: podstawa + czas na odpowiedź × brakujące pozycje
  stealMax: 40000,
};
const ms = (n: number) => Math.round(n * SCALE);

export const MAX_PLAYERS = 10;
export const POINTS_TO_WIN = 30;
const MAX_BID = 99;

/** Ciekawostki z całej gry, pokazywane na ekranie końcowym. */
export interface GameStats {
  /** Najwyższa stawka, za którą ktoś wygrał licytację. */
  highestBid: { playerId: string; amount: number; topic: string } | null;
  /** Najwięcej zaliczonych odpowiedzi w jednej rundzie. */
  bestRound: { playerId: string; ok: number; topic: string } | null;
  /** Największa różnica między stawką a wynikiem w przegranej rundzie. */
  biggestFail: { playerId: string; target: number; ok: number; topic: string } | null;
  /** Najwięcej złotych odpowiedzi w całej grze (także przy przejęciu). */
  mostGold: { playerId: string; count: number } | null;
}

const emptyStats = (): GameStats => ({ highestBid: null, bestRound: null, biggestFail: null, mostGold: null });

export class Room {
  code: string;
  players: Player[] = [];
  hostId = '';
  phase: Phase = 'lobby';
  settings: Settings = {
    preset: 'klasyczna',
    ...presetValues('klasyczna'),
    categories: CATEGORIES.map((c) => c.id),
    topicSource: 'mixed',
    customTopics: [],
  };
  roundNo = 0;
  totalRounds = 0;
  round: Round | null = null;
  winners: string[] = [];
  walkover = false;
  stats: GameStats = emptyStats();
  /** Złote odpowiedzi graczy w bieżącej grze. */
  private goldTotals: Record<string, number> = {};
  /** Zakończone rundy tej gry; przeglądarki dostają je dopiero na ekranie końca gry. */
  private history: RoundRecord[] = [];
  paused = false;
  lastActive = Date.now();

  private usedTopics = new Set<string>();
  private deadline: number | null = null;
  private timerTotal = 0;
  private pausedRemaining = 0;
  private timer: NodeJS.Timeout | null = null;
  private timerFn: (() => void) | null = null;
  // Osobny timer na walkower: działa niezależnie od timera fazy i od pauzy.
  private aloneTimer: NodeJS.Timeout | null = null;
  private aloneDeadline: number | null = null;
  private onChange: (room: Room) => void;

  constructor(code: string, onChange: (room: Room) => void) {
    this.code = code;
    this.onChange = onChange;
  }

  changed() {
    this.lastActive = Date.now();
    this.onChange(this);
  }

  dispose() {
    this.cancelAlone();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.timerFn = null;
  }

  // ---------- timery (serwer jest jedynym źródłem prawdy dla czasu) ----------

  private schedule(duration: number, fn: () => void, total = duration) {
    this.clearTimer();
    this.timerFn = fn;
    this.timerTotal = total;
    this.deadline = Date.now() + duration;
    if (this.paused) {
      this.pausedRemaining = duration;
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      this.timerFn = null;
      this.deadline = null;
      fn();
      this.changed();
    }, duration);
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.timerFn = null;
    this.deadline = null;
  }

  private setPaused(paused: boolean) {
    if (paused === this.paused || this.phase === 'lobby' || this.phase === 'gameover') return;
    if (paused) {
      this.pausedRemaining = Math.max(0, (this.deadline ?? Date.now()) - Date.now());
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      this.paused = true;
    } else {
      this.paused = false;
      const fn = this.timerFn;
      if (fn) this.schedule(this.pausedRemaining, fn, this.timerTotal);
    }
  }

  // ---------- gracze ----------

  player(id: string | null) {
    return this.players.find((p) => p.id === id);
  }

  private connected() {
    return this.players.filter((p) => p.connected);
  }

  join(token: string, nickRaw: string, socketId: string): Player | string {
    const existing = this.players.find((p) => p.token === token);
    if (existing) {
      existing.sockets.add(socketId);
      existing.connected = true;
      existing.left = false;
      this.checkAlone();
      return existing;
    }
    if (this.phase !== 'lobby') return 'Gra już trwa. Dołączyć można tylko w lobby.';
    if (this.players.length >= MAX_PLAYERS) return `Pokój jest pełny (max ${MAX_PLAYERS} graczy).`;

    let nick = String(nickRaw ?? '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Gracz';
    const base = nick;
    for (let i = 2; this.players.some((p) => p.nick.toLowerCase() === nick.toLowerCase()); i++) {
      nick = `${base.slice(0, 14)} ${i}`;
    }
    const p: Player = {
      id: randomBytes(4).toString('hex'),
      token,
      nick,
      score: 0,
      sockets: new Set([socketId]),
      connected: true,
      away: false,
      left: false,
    };
    this.players.push(p);
    if (!this.player(this.hostId)?.connected) this.hostId = p.id;
    return p;
  }

  /** Gracz zamknął kartę albo stracił połączenie. */
  disconnect(socketId: string) {
    const p = this.players.find((x) => x.sockets.has(socketId));
    if (!p) return;
    p.sockets.delete(socketId);
    if (p.sockets.size > 0) return;
    p.connected = false;
    p.away = false;

    const r = this.round;
    if (r && this.phase === 'bidding' && r.turnId === p.id && !this.paused) this.autoTurn();
    if (this.phase === 'voting') this.checkVotingDone();
    this.checkAlone();

    setTimeout(() => {
      if (p.connected) return;
      if (this.phase === 'lobby') this.players = this.players.filter((x) => x !== p);
      if (this.hostId === p.id) this.hostId = this.connected()[0]?.id ?? this.players[0]?.id ?? '';
      this.changed();
    }, ms(T.lobbyGrace));
  }

  /** Gracz sam wyszedł z pokoju. */
  leave(playerId: string) {
    const p = this.player(playerId);
    if (!p) return;
    if (this.inGame()) p.left = true;
    for (const s of [...p.sockets]) this.disconnect(s);
    if (this.phase === 'lobby') this.players = this.players.filter((x) => x !== p);
    if (this.hostId === p.id) this.hostId = this.connected()[0]?.id ?? '';
    this.checkAlone();
  }

  private inGame() {
    return this.phase !== 'lobby' && this.phase !== 'gameover';
  }

  /**
   * Gdy w trakcie gry zostaje jeden obecny gracz, czekamy T.alone na powrót
   * pozostałych, a potem kończymy grę walkowerem. Jeśli wszyscy nieobecni sami
   * kliknęli „Wyjdź”, walkower jest od razu.
   */
  private checkAlone() {
    const online = this.connected();
    if (!this.inGame() || online.length >= 2) return this.cancelAlone();
    const gone = this.players.filter((p) => !p.connected);
    if (online.length === 1 && gone.every((p) => p.left)) return this.finishWalkover();
    if (this.aloneTimer) return;
    this.aloneDeadline = Date.now() + ms(T.alone);
    this.aloneTimer = setTimeout(() => {
      this.aloneTimer = null;
      this.aloneDeadline = null;
      if (this.inGame() && this.connected().length < 2) {
        this.finishWalkover();
        this.changed();
      }
    }, ms(T.alone));
  }

  private cancelAlone() {
    if (this.aloneTimer) clearTimeout(this.aloneTimer);
    this.aloneTimer = null;
    this.aloneDeadline = null;
  }

  private finishWalkover() {
    const winner = this.connected()[0];
    this.finishGame();
    if (!winner) return;
    this.winners = [winner.id];
    this.walkover = true;
    this.hostId = winner.id;
  }

  // ---------- akcje ----------

  act(playerId: string, a: Action): string | null {
    const p = this.player(playerId);
    if (!p) return 'Nie ma cię w tym pokoju.';
    const isHost = p.id === this.hostId;
    const blocked = () => (this.paused ? 'Gra jest wstrzymana.' : null);

    switch (a?.type) {
      case 'start':
        if (!isHost) return 'Grę rozpoczyna gospodarz.';
        return this.start();
      case 'settings':
        if (!isHost) return 'Ustawienia zmienia gospodarz.';
        return this.updateSettings(a.settings);
      case 'pause':
        if (!isHost) return 'Pauzę włącza gospodarz.';
        this.setPaused(!!a.paused);
        return null;
      case 'next':
        if (!isHost) return null;
        if (this.phase !== 'result') return null;
        this.clearTimer();
        this.paused = false;
        this.nextRound();
        return null;
      case 'lobby':
        if (!isHost) return 'Do lobby wraca gospodarz.';
        this.clearTimer();
        this.cancelAlone();
        this.walkover = false;
        this.paused = false;
        this.phase = 'lobby';
        this.round = null;
        this.players = this.players.filter((x) => x.connected);
        return null;
      case 'visibility':
        return this.visibility(p, !!a.hidden);
      case 'addTopic':
        if (!isHost) return 'Tematy dodaje gospodarz.';
        return this.addTopic(String(a.name ?? ''));
      case 'removeTopic':
        if (!isHost) return 'Tematy usuwa gospodarz.';
        return this.removeTopic(String(a.name ?? ''));
      case 'bid':
        return blocked() ?? this.bid(p.id, Number(a.amount));
      case 'pass':
        return blocked() ?? this.pass(p.id);
      case 'answer':
        if (this.phase === 'steal') return blocked() ?? this.stealAnswer(p.id, String(a.text ?? ''));
        return blocked() ?? this.answer(p.id, String(a.text ?? ''));
      case 'finish':
        if (this.phase === 'steal' && this.round?.steal?.stage === 'answering' && this.round.steal.playerId === p.id) {
          return blocked() ?? (this.endSteal(null), null);
        }
        if (this.phase !== 'answering' || this.round?.answererId !== p.id) return null;
        return blocked() ?? (this.endAnswering(null), null);
      case 'challenge':
        return blocked() ?? this.challenge(p, Number(a.answerId));
      case 'vote':
        return blocked() ?? this.vote(p.id, Number(a.answerId), !!a.accept);
      case 'votingDone':
        if (this.phase !== 'voting' || this.round?.answererId === p.id) return null;
        if (!this.round!.votingDone.includes(p.id)) this.round!.votingDone.push(p.id);
        this.checkVotingDone();
        return null;
      default:
        return 'Nieznana akcja.';
    }
  }

  private updateSettings(s: Partial<Settings>): string | null {
    if (this.phase !== 'lobby' && this.phase !== 'gameover') return 'Ustawienia można zmienić tylko przed grą.';
    if (Array.isArray(s.difficulty)) {
      const valid = [1, 2, 3].filter((d) => s.difficulty!.includes(d));
      if (valid.length === 0) return 'Zostaw włączony co najmniej jeden poziom trudności.';
    }
    if (s.preset === 'klasyczna' || s.preset === 'szybka') {
      Object.assign(this.settings, presetValues(s.preset));
      this.settings.preset = s.preset;
    } else if (s.preset === 'wlasna') {
      this.settings.preset = 'wlasna';
    }
    // Zmiana czegokolwiek poza kategoriami i samym trybem oznacza tryb „Własna”.
    if (Object.keys(s).some((k) => k !== 'preset' && k !== 'categories')) this.settings.preset = 'wlasna';
    if (s.endMode === 'rounds' || s.endMode === 'points') this.settings.endMode = s.endMode;
    if (s.roundsPerPlayer !== undefined) {
      const n = Math.round(Number(s.roundsPerPlayer));
      if (Number.isFinite(n)) this.settings.roundsPerPlayer = Math.min(ROUNDS_PER_PLAYER.max, Math.max(ROUNDS_PER_PLAYER.min, n));
    }
    if (Array.isArray(s.difficulty)) this.settings.difficulty = [1, 2, 3].filter((d) => s.difficulty!.includes(d));
    if (typeof s.awayLoses === 'boolean') this.settings.awayLoses = s.awayLoses;
    if (typeof s.steal === 'boolean') this.settings.steal = s.steal;
    if (typeof s.golden === 'boolean') this.settings.golden = s.golden;
    if (typeof s.openTopics === 'boolean') this.settings.openTopics = s.openTopics;
    if (s.topicSource === 'mixed' || s.topicSource === 'custom' || s.topicSource === 'base') this.settings.topicSource = s.topicSource;
    if (Array.isArray(s.categories)) {
      const valid = s.categories.filter((c) => CATEGORIES.some((x) => x.id === c));
      if (valid.length === 0) return 'Zostaw włączoną co najmniej jedną kategorię.';
      this.settings.categories = valid;
    }
    if (s.times && typeof s.times === 'object') {
      for (const key of Object.keys(TIME_RANGES) as (keyof Times)[]) {
        const { min, max, step } = TIME_RANGES[key];
        const v = Number(s.times[key]);
        if (Number.isFinite(v)) this.settings.times[key] = Math.min(max, Math.max(min, Math.round(v / step) * step));
      }
    }
    return null;
  }

  private addTopic(raw: string): string | null {
    if (this.phase !== 'lobby' && this.phase !== 'gameover') return 'Tematy można zmieniać tylko przed grą.';
    const name = raw.replace(/\s+/g, ' ').trim();
    const { min, max } = CUSTOM_TOPIC_LEN;
    if (name.length < min || name.length > max) return `Temat musi mieć od ${min} do ${max} znaków.`;
    const key = matchKey(name);
    if (!key) return 'Temat musi zawierać litery albo cyfry.';
    const list = this.settings.customTopics;
    if (list.some((t) => matchKey(t) === key)) return 'Taki temat już jest na liście.';
    if (list.length >= MAX_CUSTOM_TOPICS) return `Można dodać najwyżej ${MAX_CUSTOM_TOPICS} własnych tematów.`;
    list.push(name);
    return null;
  }

  private removeTopic(name: string): string | null {
    if (this.phase !== 'lobby' && this.phase !== 'gameover') return 'Tematy można zmieniać tylko przed grą.';
    this.settings.customTopics = this.settings.customTopics.filter((t) => t !== name);
    return null;
  }

  // ---------- przebieg gry ----------

  private start(): string | null {
    if (this.phase !== 'lobby' && this.phase !== 'gameover') return 'Gra już trwa.';
    this.players = this.players.filter((p) => p.connected);
    if (this.players.length < 2) return 'Do gry potrzeba co najmniej 2 graczy.';
    if (this.settings.topicSource === 'custom' && this.settings.customTopics.length === 0) {
      return 'Przy źródle „tylko własne” dodaj co najmniej jeden własny temat.';
    }
    for (const p of this.players) p.score = 0;
    this.roundNo = 0;
    this.totalRounds = this.settings.endMode === 'rounds' ? this.players.length * this.settings.roundsPerPlayer : 0;
    this.usedTopics.clear();
    this.winners = [];
    this.walkover = false;
    this.stats = emptyStats();
    this.goldTotals = {};
    this.history = [];
    this.round = null;
    this.paused = false;
    this.nextRound();
    return null;
  }

  private isGameOver() {
    if (this.settings.endMode === 'points') return this.players.some((p) => p.score >= POINTS_TO_WIN);
    return this.roundNo >= this.totalRounds;
  }

  private nextRound() {
    if (this.round?.tiebreak) return this.finishGame();
    if (this.isGameOver()) {
      const max = Math.max(...this.players.map((p) => p.score));
      const tied = this.players.filter((p) => p.score === max);
      if (tied.length > 1 && tied.filter((p) => p.connected).length > 1) {
        return this.startRound(tied.map((p) => p.id), true);
      }
      return this.finishGame();
    }
    // Licytację zaczyna kolejno każdy gracz (gracz „po lewej” od poprzedniego).
    const start = this.roundNo % this.players.length;
    const order = [...this.players.slice(start), ...this.players.slice(0, start)].map((p) => p.id);
    this.roundNo++;
    this.startRound(order, false);
  }

  private startRound(order: string[], tiebreak: boolean) {
    // Jeśli zaczynającego nie ma, zaczyna następny obecny gracz.
    const firstOnline = Math.max(0, order.findIndex((id) => this.player(id)?.connected));
    const eligible = [...order.slice(firstOnline), ...order.slice(0, firstOnline)];
    this.round = {
      no: this.roundNo,
      tiebreak,
      topic: this.pickTopic(),
      starterId: eligible[0],
      eligible,
      bids: {},
      highBid: 0,
      highBidder: null,
      passed: [],
      turnId: null,
      answererId: null,
      target: 0,
      answers: [],
      awayCount: 0,
      votes: {},
      votingDone: [],
      result: null,
      steal: null,
      draft: null,
    };
    this.phase = 'topic';
    this.schedule(ms(T.topic), () => this.startBidding());
  }

  private pickTopic(): Topic {
    const { topicSource, customTopics, categories, openTopics, difficulty } = this.settings;
    const random = (list: Topic[]) => list[Math.floor(Math.random() * list.length)];
    const take = (t: Topic) => (this.usedTopics.add(t.id), t);

    // Własne tematy mają pierwszeństwo: najpierw każdy raz, potem baza.
    if (topicSource !== 'base' && customTopics.length) {
      const custom = customTopics.map((name) => customTopic(name, matchKey(name)));
      const fresh = custom.filter((t) => !this.usedTopics.has(t.id));
      if (fresh.length) return take(random(fresh));
      if (topicSource === 'custom') {
        for (const t of custom) this.usedTopics.delete(t.id);
        return take(random(custom));
      }
    }

    const allowed = (t: Topic) => categories.includes(t.kategoria) && (openTopics || !t.otwarty);
    let pool = TOPICS.filter((t) => allowed(t) && difficulty.includes(t.trudnosc));
    // Gdy filtr trudności nic nie zostawia, ignorujemy go; gdy nawet kategorie nic nie dają, losujemy z całej bazy.
    if (pool.length === 0) pool = TOPICS.filter(allowed);
    if (pool.length === 0) pool = TOPICS.filter((t) => !t.otwarty);
    let fresh = pool.filter((t) => !this.usedTopics.has(t.id));
    if (fresh.length === 0) {
      for (const t of pool) this.usedTopics.delete(t.id);
      fresh = pool;
    }
    return take(random(fresh));
  }

  // ---------- licytacja ----------

  private startBidding() {
    this.phase = 'bidding';
    this.setTurn(this.round!.starterId);
  }

  private setTurn(id: string) {
    const r = this.round!;
    r.turnId = id;
    if (!this.player(id)?.connected) {
      this.autoTurn(); // nieobecny gracz = pas
      return;
    }
    this.schedule(ms(this.settings.times.turn * 1000), () => this.autoTurn());
  }

  /** Brak decyzji: zaczynający bez stawki gra o 1, reszta pasuje. */
  private autoTurn() {
    const r = this.round!;
    if (!r.turnId) return;
    if (r.highBidder === null) this.placeBid(r.turnId, 1);
    else this.doPass(r.turnId);
  }

  private bid(pid: string, amount: number): string | null {
    const r = this.round;
    if (this.phase !== 'bidding' || !r || r.turnId !== pid) return 'To nie twoja kolej.';
    if (!Number.isInteger(amount)) return 'Stawka musi być liczbą całkowitą.';
    if (amount < r.highBid + 1) return `Stawka musi wynosić co najmniej ${r.highBid + 1}.`;
    if (amount > MAX_BID) return `Maksymalna stawka to ${MAX_BID}.`;
    this.placeBid(pid, amount);
    return null;
  }

  private pass(pid: string): string | null {
    const r = this.round;
    if (this.phase !== 'bidding' || !r || r.turnId !== pid) return 'To nie twoja kolej.';
    if (r.highBidder === null) return 'Zaczynający musi podać stawkę (co najmniej 1).';
    this.doPass(pid);
    return null;
  }

  private placeBid(pid: string, amount: number) {
    const r = this.round!;
    r.bids[pid] = amount;
    r.highBid = amount;
    r.highBidder = pid;
    this.advanceTurn(pid);
  }

  private doPass(pid: string) {
    const r = this.round!;
    if (!r.passed.includes(pid)) r.passed.push(pid);
    this.advanceTurn(pid);
  }

  private advanceTurn(fromId: string) {
    const r = this.round!;
    const active = r.eligible.filter((id) => !r.passed.includes(id));
    if (active.length <= 1) return this.sell();
    const i = r.eligible.indexOf(fromId);
    for (let k = 1; k <= r.eligible.length; k++) {
      const id = r.eligible[(i + k) % r.eligible.length];
      if (r.passed.includes(id)) continue;
      // Kolejka wróciła do najwyższej stawki = wszyscy pozostali spasowali.
      if (id === r.highBidder) return this.sell();
      return this.setTurn(id);
    }
  }

  /** Koniec licytacji: chwila na młotek, zanim ruszy czas na wymienianie. */
  private sell() {
    const r = this.round!;
    r.turnId = null;
    r.answererId = r.highBidder;
    r.target = r.highBid;
    this.phase = 'sold';
    this.schedule(ms(T.sold), () => this.startAnswering());
  }

  // ---------- wymienianie ----------

  private startAnswering() {
    const r = this.round!;
    r.turnId = null;
    r.answererId = r.highBidder;
    r.target = r.highBid;
    this.phase = 'answering';
    const p = this.player(r.answererId);
    if (p?.away) r.awayCount++;
    this.schedule(ms(this.answerTime(r.target)), () => this.endAnswering(null));
  }

  /** Czas na wymienianie (ms): podstawa + czas za każdą zadeklarowaną pozycję. */
  private answerTime(target: number) {
    return T.answerBase + this.settings.times.answerPerItem * 1000 * target;
  }

  private counts() {
    const a = this.round!.answers;
    return {
      ok: a.filter((x) => x.status === 'ok').length,
      pending: a.filter((x) => x.status === 'pending').length,
    };
  }

  private static cleanText(raw: string) {
    return raw.replace(/\s+/g, ' ').trim().slice(0, 50);
  }

  private answer(pid: string, raw: string): string | null {
    const r = this.round;
    if (this.phase !== 'answering' || !r || r.answererId !== pid) return 'Teraz nie odpowiadasz.';
    const text = Room.cleanText(raw);
    const key = matchKey(text);
    if (!key) return null;
    if (r.answers.length >= 150) return 'Za dużo odpowiedzi.';

    const a: Answer = {
      id: r.answers.length,
      text,
      key,
      status: 'pending',
      item: null,
      display: null,
      note: null,
      challengedBy: null,
    };
    const items = r.topic.odpowiedzi;
    if (r.answers.some((x) => x.key === key)) {
      a.status = 'rejected';
      a.note = 'powtórzenie';
    } else if (r.topic.otwarty) {
      // Temat otwarty: bez listy, każdą odpowiedź rozstrzyga głosowanie.
    } else {
      const m = matchAnswer(r.topic.index, text);
      const used = m && r.answers.find((x) => x.item === m.item && x.status !== 'rejected');
      if (m && !used) {
        a.status = 'ok';
        a.item = m.item;
        a.display = items[m.item][0];
      } else if (m && used && m.exact) {
        a.status = 'rejected';
        a.note = `już było: ${items[m.item][0]}`;
      } else if (m && used) {
        a.note = `podobne do: ${items[m.item][0]}`;
      } else {
        a.note = 'spoza listy';
      }
    }
    r.answers.push(a);
    if (this.counts().ok >= r.target) this.endAnswering(null);
    return null;
  }

  private challenge(p: Player, answerId: number): string | null {
    const r = this.round;
    if (!r || (this.phase !== 'answering' && this.phase !== 'voting')) return null;
    if (r.answererId === p.id) return 'Nie możesz kwestionować własnych odpowiedzi.';
    const a = r.answers[answerId];
    if (!a || a.status !== 'ok') return null;
    a.status = 'pending';
    a.challengedBy = p.nick;
    if (this.phase === 'voting') {
      r.votingDone = [];
      const left = (this.deadline ?? 0) - Date.now();
      if (left < ms(5000)) this.schedule(ms(5000), () => this.endVoting(), this.timerTotal);
    }
    return null;
  }

  private visibility(p: Player, hidden: boolean): string | null {
    p.away = hidden;
    const r = this.round;
    if (hidden && r && this.phase === 'answering' && r.answererId === p.id && !this.paused) {
      r.awayCount++;
      if (this.settings.awayLoses) this.endAnswering('wyjście z karty w trakcie wymieniania');
    }
    if (hidden && r?.steal && this.phase === 'steal' && r.steal.stage === 'answering' && r.steal.playerId === p.id && !this.paused) {
      r.steal.awayCount++;
      if (this.settings.awayLoses) this.endSteal('wyjście z karty w trakcie przejęcia');
    }
    return null;
  }

  private endAnswering(forced: string | null) {
    const r = this.round!;
    const { ok, pending } = this.counts();
    if (forced) return this.finishRound(forced);
    if (ok + pending < r.target) return this.finishRound(null);
    this.startVoting(pending > 0);
  }

  // ---------- głosowanie ----------

  private startVoting(hasPending: boolean) {
    const r = this.round!;
    this.phase = 'voting';
    r.votes = {};
    r.votingDone = [];
    const pending = r.answers.filter((a) => a.status === 'pending').length;
    const voteTime = this.settings.times.vote * 1000 + Math.min(T.voteExtraMax, T.voteAnswer * pending);
    this.schedule(ms(hasPending ? voteTime : T.review), () => this.endVoting());
    this.checkVotingDone();
  }

  private vote(pid: string, answerId: number, accept: boolean): string | null {
    const r = this.round;
    if (this.phase !== 'voting' || !r) return null;
    if (r.answererId === pid) return 'Nie głosujesz nad własnymi odpowiedziami.';
    const a = r.answers[answerId];
    if (!a || a.status !== 'pending') return null;
    (r.votes[answerId] ??= {})[pid] = accept;
    this.checkVotingDone();
    return null;
  }

  private checkVotingDone() {
    const r = this.round;
    if (this.phase !== 'voting' || !r) return;
    const voters = this.connected().filter((p) => p.id !== r.answererId);
    const pending = r.answers.filter((a) => a.status === 'pending');
    const done = voters.every(
      (p) => r.votingDone.includes(p.id) || (pending.length > 0 && pending.every((a) => r.votes[a.id]?.[p.id] !== undefined)),
    );
    if (done) {
      this.clearTimer();
      this.endVoting();
    }
  }

  private endVoting() {
    const r = this.round!;
    if (this.phase !== 'voting') return;
    for (const a of r.answers) {
      if (a.status !== 'pending') continue;
      const votes = Object.values(r.votes[a.id] ?? {});
      const yes = votes.filter(Boolean).length;
      const no = votes.length - yes;
      // Decyduje większość, remis na korzyść odpowiadającego.
      if (yes >= no) {
        a.status = 'ok';
        a.display ??= a.text;
        if (votes.length) a.note = `zaliczone w głosowaniu ${yes}:${no}`;
      } else {
        a.status = 'rejected';
        a.note = `odrzucone w głosowaniu ${yes}:${no}`;
      }
    }
    this.finishRound(null);
  }

  // ---------- wynik ----------

  private finishRound(forced: string | null) {
    const r = this.round!;
    this.clearTimer();
    const answerer = this.player(r.answererId)!;
    const ok = r.answers.filter((a) => a.status === 'ok').length;
    const success = !forced && ok >= r.target;
    const deltas: Record<string, number> = {};
    const delta = success ? r.target : -Math.ceil(r.target / 2);
    answerer.score += delta;
    deltas[answerer.id] = delta;
    this.recordStats(answerer.id, r.target, ok, success, r.topic.nazwa);
    const gold: Record<string, number> = {};
    this.addGold(answerer.id, r.answers, deltas, gold);

    const res: RoundResult = {
      success,
      answererId: answerer.id,
      ok,
      target: r.target,
      delta,
      secondId: null,
      reason: forced ?? (success ? null : 'za mało zaliczonych odpowiedzi'),
      listSize: r.topic.odpowiedzi.length,
      missed: [],
      unnamed: 0,
      deltas,
      gold,
      steal: null,
    };

    if (!success) {
      let best = 0;
      let secondId: string | null = null;
      for (const [id, amount] of Object.entries(r.bids)) {
        if (id !== answerer.id && amount > best && this.player(id)) {
          best = amount;
          secondId = id;
        }
      }
      // Przy temacie otwartym nie ma przejęcia: bez listy nie da się go sprawdzić automatycznie.
      if (secondId && this.settings.steal && !r.topic.otwarty && this.player(secondId)!.connected) {
        r.draft = res;
        return this.startSteal(secondId, Math.max(1, r.target - ok));
      }
      if (secondId) {
        this.player(secondId)!.score += 1;
        deltas[secondId] = 1;
        res.secondId = secondId;
      }
    }
    this.showResult(res);
  }

  /** Wynik rundy na ekranie: „nie padło” pomija też pozycje z przejęcia. */
  private showResult(res: RoundResult) {
    const r = this.round!;
    const all = [...r.answers, ...(r.steal?.answers ?? [])];
    const named = new Set(all.filter((a) => a.status === 'ok' && a.item !== null).map((a) => a.item));
    // Temat otwarty nie ma listy, więc nie ma też próbki „nie padło”.
    const left = r.topic.odpowiedzi.map((spellings, i) => ({ name: spellings[0], i })).filter((x) => !named.has(x.i));
    res.unnamed = left.length;
    res.missed = left
      .sort(() => Math.random() - 0.5)
      .slice(0, 4)
      .map((x) => x.name);
    r.result = res;
    r.draft = null;
    this.record(res);
    this.phase = 'result';
    this.schedule(ms(T.result), () => this.nextRound());
  }

  // ---------- przejęcie po wtopie ----------

  private startSteal(playerId: string, needed: number) {
    const r = this.round!;
    r.steal = { playerId, needed, stage: 'intro', answers: [], awayCount: 0 };
    this.phase = 'steal';
    this.schedule(ms(T.stealIntro), () => this.beginStealAnswering());
  }

  private beginStealAnswering() {
    const st = this.round!.steal!;
    st.stage = 'answering';
    if (this.player(st.playerId)?.away) st.awayCount++;
    this.schedule(ms(this.stealTime(st.needed)), () => this.endSteal(null));
  }

  /** Czas na przejęcie (ms): podstawa + czas na odpowiedź × brakujące pozycje, z górnym limitem. */
  private stealTime(needed: number) {
    return Math.min(T.stealMax, T.stealBase + this.settings.times.answerPerItem * 1000 * needed);
  }

  /** Tylko automatyczne dopasowanie: odpowiedzi spoza listy i powtórzenia są od razu odrzucane. */
  private stealAnswer(pid: string, raw: string): string | null {
    const r = this.round;
    const st = r?.steal;
    if (!r || !st || st.playerId !== pid || st.stage !== 'answering') return 'Teraz nie odpowiadasz.';
    const text = Room.cleanText(raw);
    const key = matchKey(text);
    if (!key) return null;
    if (st.answers.length >= 150) return 'Za dużo odpowiedzi.';

    const a: Answer = { id: st.answers.length, text, key, status: 'rejected', item: null, display: null, note: null, challengedBy: null };
    const counted = [...r.answers.filter((x) => x.status === 'ok'), ...st.answers.filter((x) => x.status === 'ok')];
    const items = r.topic.odpowiedzi;
    if (counted.some((x) => x.key === key) || st.answers.some((x) => x.key === key)) {
      a.note = 'powtórzenie';
    } else {
      const m = matchAnswer(r.topic.index, text);
      if (!m) a.note = 'spoza listy';
      else if (counted.some((x) => x.item === m.item)) a.note = `już było: ${items[m.item][0]}`;
      else {
        a.status = 'ok';
        a.item = m.item;
        a.display = items[m.item][0];
      }
    }
    st.answers.push(a);
    if (st.answers.filter((x) => x.status === 'ok').length >= st.needed) this.endSteal(null);
    return null;
  }

  private endSteal(forced: string | null) {
    const r = this.round!;
    const st = r.steal!;
    const res = r.draft!;
    this.clearTimer();
    const ok = st.answers.filter((x) => x.status === 'ok').length;
    const success = !forced && ok >= st.needed;
    // Przejmujący nigdy nie traci: udane = połowa stawki w górę, nieudane = +1.
    const delta = success ? Math.ceil(r.target / 2) : 1;
    const p = this.player(st.playerId);
    if (p) p.score += delta;
    res.deltas[st.playerId] = delta;
    this.addGold(st.playerId, st.answers, res.deltas, res.gold);
    res.secondId = st.playerId;
    res.steal = {
      playerId: st.playerId,
      needed: st.needed,
      ok,
      success,
      delta,
      reason: forced ?? (success ? null : 'za mało trafionych'),
    };
    this.showResult(res);
  }

  /** Czy zaliczona odpowiedź jest złota (tylko przy włączonej opcji). */
  private isGold(a: Answer): boolean {
    return this.settings.golden && a.status === 'ok' && a.item !== null && !!this.round?.topic.gold.has(a.item);
  }

  /** +1 za każdą zaliczoną złotą odpowiedź, niezależnie od tego, czy runda się udała. */
  private addGold(playerId: string, answers: Answer[], deltas: Record<string, number>, gold: Record<string, number>) {
    const count = answers.filter((a) => this.isGold(a)).length;
    if (!count) return;
    const p = this.player(playerId);
    if (p) p.score += count;
    deltas[playerId] = (deltas[playerId] ?? 0) + count;
    gold[playerId] = (gold[playerId] ?? 0) + count;
    const total = (this.goldTotals[playerId] ?? 0) + count;
    this.goldTotals[playerId] = total;
    if (!this.stats.mostGold || total > this.stats.mostGold.count) this.stats.mostGold = { playerId, count: total };
  }

  private publicAnswer(a: Answer): PublicAnswer {
    return { text: a.text, status: a.status, display: a.display, note: a.note, gold: this.isGold(a) };
  }

  private record(res: RoundResult) {
    const r = this.round!;
    const name = (id: string) => this.player(id)?.nick ?? '?';
    this.history.push({
      no: r.no,
      tiebreak: r.tiebreak,
      topic: r.topic.nazwa,
      answerer: name(res.answererId),
      target: res.target,
      ok: res.ok,
      success: res.success,
      delta: res.delta,
      gold: res.gold[res.answererId] ?? 0,
      answers: r.answers.map((a) => this.publicAnswer(a)),
      steal:
        res.steal && r.steal
          ? {
              player: name(res.steal.playerId),
              needed: res.steal.needed,
              ok: res.steal.ok,
              success: res.steal.success,
              delta: res.steal.delta,
              answers: r.steal.answers.map((a) => this.publicAnswer(a)),
            }
          : null,
    });
  }

  private recordStats(playerId: string, target: number, ok: number, success: boolean, topic: string) {
    const st = this.stats;
    if (!st.highestBid || target > st.highestBid.amount) st.highestBid = { playerId, amount: target, topic };
    if (ok > 0 && (!st.bestRound || ok > st.bestRound.ok)) st.bestRound = { playerId, ok, topic };
    const gap = target - ok;
    if (!success && gap > 0 && (!st.biggestFail || gap > st.biggestFail.target - st.biggestFail.ok)) {
      st.biggestFail = { playerId, target, ok, topic };
    }
  }

  private finishGame() {
    this.cancelAlone();
    this.clearTimer();
    this.paused = false;
    this.phase = 'gameover';
    const max = Math.max(...this.players.map((p) => p.score));
    this.winners = this.players.filter((p) => p.score === max).map((p) => p.id);
    this.round = null;
  }

  // ---------- stan wysyłany do przeglądarek ----------

  publicState() {
    const r = this.round;
    return {
      code: this.code,
      now: Date.now(),
      hostId: this.hostId,
      phase: this.phase,
      paused: this.paused,
      deadline: this.deadline,
      timerTotal: this.timerTotal,
      remaining: this.paused ? this.pausedRemaining : null,
      settings: this.settings,
      categories: CATEGORIES,
      pointsToWin: POINTS_TO_WIN,
      timeRanges: TIME_RANGES,
      presets: PRESETS,
      roundsPerPlayerRange: ROUNDS_PER_PLAYER,
      answerBaseSecs: T.answerBase / 1000,
      stealTimes: { baseSecs: T.stealBase / 1000, maxSecs: T.stealMax / 1000 },
      customTopicLimits: { count: MAX_CUSTOM_TOPICS, minLen: CUSTOM_TOPIC_LEN.min, maxLen: CUSTOM_TOPIC_LEN.max },
      roundNo: this.roundNo,
      totalRounds: this.totalRounds,
      winners: this.winners,
      walkover: this.walkover,
      stats: this.stats,
      history: this.phase === 'gameover' ? this.history : [],
      aloneDeadline: this.aloneDeadline,
      players: this.players.map((p) => ({
        id: p.id,
        nick: p.nick,
        score: p.score,
        connected: p.connected,
        away: p.away,
      })),
      // Lista odpowiedzi tematu nie wychodzi do przeglądarek (poza „nie padło” po rundzie).
      round: r && {
        no: r.no,
        tiebreak: r.tiebreak,
        topic: { nazwa: r.topic.nazwa, kategoria: r.topic.kategoria, trudnosc: r.topic.trudnosc, otwarty: !!r.topic.otwarty },
        starterId: r.starterId,
        eligible: r.eligible,
        bids: r.bids,
        highBid: r.highBid,
        highBidder: r.highBidder,
        passed: r.passed,
        turnId: r.turnId,
        answererId: r.answererId,
        target: r.target,
        // „gold” tylko przy zaliczonych: wcześniej nie wiadomo, które pozycje są złote.
        answers: r.answers.map((a) => ({ ...a, key: undefined, gold: this.isGold(a) })),
        awayCount: r.awayCount,
        votes: r.votes,
        votingDone: r.votingDone,
        result: r.result,
        steal: r.steal && {
          playerId: r.steal.playerId,
          needed: r.steal.needed,
          stage: r.steal.stage,
          awayCount: r.steal.awayCount,
          answers: r.steal.answers.map((a) => ({ ...a, key: undefined, gold: this.isGold(a) })),
        },
      },
    };
  }
}
