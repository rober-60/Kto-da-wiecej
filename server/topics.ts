import { readFileSync, readdirSync } from 'node:fs';
import { buildIndex, type TopicIndex } from './match.ts';

export interface TopicData {
  id: string;
  nazwa: string;
  kategoria: string;
  trudnosc: number;
  odpowiedzi: string[][];
  /** Temat otwarty: bez listy odpowiedzi, wszystko rozstrzyga głosowanie. */
  otwarty?: boolean;
  /** Złote odpowiedzi: wyświetlane nazwy (pierwszy zapis) mało oczywistych pozycji. */
  zlote?: string[];
}

export interface Topic extends TopicData {
  index: TopicIndex;
  /** Numery pozycji ze `zlote`. Nigdy nie trafiają do przeglądarki przed zaliczeniem. */
  gold: Set<number>;
}

/** Numery pozycji złotych odpowiedzi (nazwy spoza listy pomija; wyłapuje je check-topics). */
export function goldItems(t: TopicData): Set<number> {
  const names = new Set(t.zlote ?? []);
  return new Set(t.odpowiedzi.flatMap((spellings, i) => (names.has(spellings[0]) ? [i] : [])));
}

/** Kolejność kategorii w lobby. Kategorie spoza listy trafiają na koniec. */
const CATEGORY_ORDER = [
  'geografia',
  'jedzenie',
  'sport',
  'muzyka',
  'filmy i seriale',
  'internet',
  'nauka',
  'polska',
  'studia',
  'historia i mitologia',
  'kosmos i przyroda',
  'zakupy i marki',
  'dom i codzienność',
  'ciało i zdrowie',
  'polska popkultura',
  'język i słowa',
  'różne',
  'imprezowe',
];

const dir = new URL('../topics/', import.meta.url);

function load(): Topic[] {
  const topics: Topic[] = [];
  const ids = new Set<string>();
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const raw = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    for (const t of (Array.isArray(raw) ? raw : [raw]) as TopicData[]) {
      if (!t.id || !t.nazwa || !t.kategoria || !Array.isArray(t.odpowiedzi) || (!t.otwarty && t.odpowiedzi.length === 0)) {
        throw new Error(`Niepoprawny temat w ${file}: ${JSON.stringify(t).slice(0, 80)}`);
      }
      if (ids.has(t.id)) throw new Error(`Powtórzone id tematu: ${t.id} (${file})`);
      ids.add(t.id);
      topics.push({ ...t, otwarty: !!t.otwarty, trudnosc: t.trudnosc ?? 2, index: buildIndex(t.odpowiedzi), gold: goldItems(t) });
    }
  }
  return topics;
}

export const TOPICS = load();

/** Własny temat gospodarza: działa jak temat otwarty i nie należy do żadnej kategorii z bazy. */
export function customTopic(name: string, key: string): Topic {
  return { id: `wlasny:${key}`, nazwa: name, kategoria: 'własne', trudnosc: 0, odpowiedzi: [], otwarty: true, index: buildIndex([]), gold: new Set() };
}

/**
 * `byDifficulty` i `openByDifficulty`: liczba tematów z listą i tematów otwartych o trudności 1, 2 i 3,
 * żeby lobby mogło liczyć tematy po filtrze trudności i opcji tematów otwartych.
 */
export const CATEGORIES: { id: string; count: number; byDifficulty: number[]; openByDifficulty: number[] }[] = [...new Set(TOPICS.map((t) => t.kategoria))]
  .sort((a, b) => {
    const ia = CATEGORY_ORDER.indexOf(a);
    const ib = CATEGORY_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'pl');
  })
  .map((id) => {
    const list = TOPICS.filter((t) => t.kategoria === id);
    const by = (open: boolean) => [1, 2, 3].map((d) => list.filter((t) => t.trudnosc === d && !!t.otwarty === open).length);
    return { id, count: list.length, byDifficulty: by(false), openByDifficulty: by(true) };
  });
