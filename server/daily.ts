// Wyzwanie dnia: tryb dla jednej osoby. Jeden temat dziennie (ten sam dla wszystkich),
// 60 s na wymienienie jak najwięcej, tylko automatyczne dopasowanie.
// Timer i sprawdzanie są na serwerze, tak jak w zwykłej grze.
import { matchAnswer, matchKey } from './match.ts';
import { TOPICS, type Topic } from './topics.ts';

/** Dzień pierwszego wyzwania (#1). */
export const DAILY_START = '2026-12-17';
const ZONE = 'Europe/Warsaw';
const DAY_MS = 24 * 60 * 60 * 1000;

const SCALE = Number(process.env.TIME_SCALE ?? 1) || 1;
const DURATION = 60000;
const MAX_ANSWERS = 300;

/** Data (RRRR-MM-DD) w strefie czasu polskiego. */
export function warsawDate(now = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

const dateMs = (date: string) => Date.parse(`${date}T00:00:00Z`);
const addDays = (date: string, n: number) => new Date(dateMs(date) + n * DAY_MS).toISOString().slice(0, 10);

/** Numer wyzwania: #1 w dniu DAILY_START. */
export function dayNumber(date: string): number {
  return Math.round((dateMs(date) - dateMs(DAILY_START)) / DAY_MS) + 1;
}

/** Hash FNV-1a (32 bity): ten sam wynik na każdym serwerze. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/**
 * Id tematu na dany dzień: hash daty wskazuje pozycję na posortowanej liście id
 * (tylko tematy z listą odpowiedzi, nigdy otwarte).
 * Liczymy kolejno od DAILY_START, żeby nigdy nie powtórzyć tematu z poprzedniego dnia.
 */
export function dailyTopicId(date: string, ids = TOPICS.filter((t) => !t.otwarty).map((t) => t.id).sort()): string {
  const n = ids.length;
  const pick = (d: string, prev: string | null) => {
    let i = hash(d) % n;
    if (n > 1 && ids[i] === prev) i = (i + 1) % n;
    return ids[i];
  };
  if (date <= DAILY_START) return pick(date, null);
  let prev: string | null = null;
  for (let d = DAILY_START; d <= date; d = addDays(d, 1)) prev = pick(d, prev);
  return prev!;
}

/** Chwila (ms) najbliższej północy czasu polskiego, czyli start następnego wyzwania. */
export function nextDailyAt(now = Date.now()): number {
  const tomorrow = addDays(warsawDate(now), 1);
  // Północ w Polsce to 22:00 UTC (czas letni) albo 23:00 UTC (zimowy) dnia poprzedniego.
  const summer = dateMs(tomorrow) - 2 * 60 * 60 * 1000;
  return warsawDate(summer) === tomorrow ? summer : summer + 60 * 60 * 1000;
}

interface DailyAnswer {
  id: number;
  text: string;
  key: string;
  status: 'ok' | 'rejected';
  item: number | null;
  display: string | null;
  note: string | null;
}

export type DailyAction = { type: 'start' } | { type: 'answer'; text: string } | { type: 'finish' };

/** Jedna próba jednego gracza w danym dniu. */
export class DailyRun {
  readonly date: string;
  readonly topic: Topic;
  stage: 'ready' | 'playing' | 'done' = 'ready';
  answers: DailyAnswer[] = [];
  missed: string[] = [];
  private deadline: number | null = null;
  private timer: NodeJS.Timeout | null = null;
  private onChange: (run: DailyRun) => void;

  constructor(date: string, onChange: (run: DailyRun) => void) {
    this.date = date;
    const id = dailyTopicId(date);
    this.topic = TOPICS.find((t) => t.id === id)!;
    this.onChange = onChange;
  }

  act(a: DailyAction): string | null {
    switch (a?.type) {
      case 'start':
        return this.start();
      case 'answer':
        return this.answer(String(a.text ?? ''));
      case 'finish':
        if (this.stage !== 'playing') return null;
        this.finish();
        return null;
      default:
        return 'Nieznana akcja.';
    }
  }

  private start(): string | null {
    if (this.stage !== 'ready') return 'Dzisiejsze wyzwanie już było. Kolejne jutro.';
    this.stage = 'playing';
    const duration = Math.round(DURATION * SCALE);
    this.deadline = Date.now() + duration;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.finish();
      this.onChange(this);
    }, duration);
    return null;
  }

  private answer(raw: string): string | null {
    if (this.stage !== 'playing') return 'Wyzwanie nie trwa.';
    const text = raw.replace(/\s+/g, ' ').trim().slice(0, 50);
    const key = matchKey(text);
    if (!key) return null;
    if (this.answers.length >= MAX_ANSWERS) return 'Za dużo odpowiedzi.';

    const a: DailyAnswer = { id: this.answers.length, text, key, status: 'rejected', item: null, display: null, note: null };
    const items = this.topic.odpowiedzi;
    if (this.answers.some((x) => x.key === key)) {
      a.note = 'powtórzenie';
    } else {
      const m = matchAnswer(this.topic.index, text);
      if (!m) a.note = 'spoza listy';
      else if (this.answers.some((x) => x.status === 'ok' && x.item === m.item)) a.note = `już było: ${items[m.item][0]}`;
      else {
        a.status = 'ok';
        a.item = m.item;
        a.display = items[m.item][0];
      }
    }
    this.answers.push(a);
    // Wymienione wszystko z listy: nie ma na co czekać.
    if (this.okCount() >= items.length) this.finish();
    return null;
  }

  private okCount() {
    return this.answers.filter((a) => a.status === 'ok').length;
  }

  /** W wyzwaniu złote są zawsze włączone (nie ma gospodarza). */
  private isGold(a: DailyAnswer) {
    return a.status === 'ok' && a.item !== null && this.topic.gold.has(a.item);
  }

  private finish() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.deadline = null;
    this.stage = 'done';
    const named = new Set(this.answers.filter((a) => a.status === 'ok').map((a) => a.item));
    this.missed = this.topic.odpowiedzi
      .map((spellings, i) => ({ name: spellings[0], i }))
      .filter((x) => !named.has(x.i))
      .sort(() => Math.random() - 0.5)
      .slice(0, 12)
      .map((x) => x.name);
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Temat dopiero po starcie, a lista odpowiedzi nigdy (poza „nie padło” na koniec). */
  publicState() {
    const started = this.stage !== 'ready';
    return {
      now: Date.now(),
      date: this.date,
      number: dayNumber(this.date),
      stage: this.stage,
      topic: started ? { nazwa: this.topic.nazwa, kategoria: this.topic.kategoria } : null,
      deadline: this.deadline,
      timerTotal: Math.round(DURATION * SCALE),
      answers: this.answers.map((a) => ({ ...a, key: undefined, gold: this.isGold(a) })),
      ok: this.okCount(),
      gold: this.answers.filter((a) => this.isGold(a)).length,
      listSize: this.stage === 'done' ? this.topic.odpowiedzi.length : null,
      missed: this.stage === 'done' ? this.missed : [],
      nextAt: nextDailyAt(),
    };
  }
}
