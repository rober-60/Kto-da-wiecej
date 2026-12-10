// Dopasowanie polskich odpowiedzi do listy tematu:
// 1) normalizacja (małe litery, bez interpunkcji, polskie znaki opcjonalne),
// 2) aliasy z danych tematu,
// 3) literówki: Levenshtein ≤ 1 dla słów do 6 liter, ≤ 2 dla dłuższych.
// Krótkie zapisy (≤ 3 znaki, np. „UK”, „Bug”, „lis”) muszą się zgadzać dokładnie,
// bo przy nich jedna literówka to już zupełnie inne słowo.

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/ł/g, 'l')
    .replace(/\+/g, 'plus')
    .replace(/#/g, 'sharp')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^the /, '');
}

/** Klucz porównania: znormalizowany tekst bez spacji („Bośnia i Hercegowina” → „bosniaihercegowina”). */
export function matchKey(text: string): string {
  return normalize(text).replace(/ /g, '');
}

export interface TopicIndex {
  exact: Map<string, number>;
  aliases: { key: string; item: number }[];
}

export function buildIndex(items: string[][]): TopicIndex {
  const exact = new Map<string, number>();
  const aliases: { key: string; item: number }[] = [];
  items.forEach((spellings, item) => {
    for (const s of spellings) {
      const key = matchKey(s);
      if (!key || exact.has(key)) continue;
      exact.set(key, item);
      aliases.push({ key, item });
    }
  });
  return { exact, aliases };
}

export function typoLimit(key: string): number {
  if (key.length <= 3) return 0;
  return key.length <= 6 ? 1 : 2;
}

/** Odległość Levenshteina; zwraca max+1, gdy wiadomo już, że przekroczy max. */
export function levenshtein(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

export interface Match {
  item: number;
  exact: boolean;
}

export function matchAnswer(index: TopicIndex, text: string): Match | null {
  const key = matchKey(text);
  if (!key) return null;
  const hit = index.exact.get(key);
  if (hit !== undefined) return { item: hit, exact: true };

  const limit = typoLimit(key);
  if (limit === 0) return null;
  let best: number | null = null;
  let bestDist = Infinity;
  for (const alias of index.aliases) {
    if (alias.key.length <= 3) continue;
    const d = levenshtein(key, alias.key, limit);
    if (d <= limit && d < bestDist) {
      best = alias.item;
      bestDist = d;
    }
  }
  return best === null ? null : { item: best, exact: false };
}
