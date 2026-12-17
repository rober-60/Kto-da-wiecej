// Sprawdza listy tematów. Błędy: powtórzone zapisy w obrębie tematu, temat z listą
// krótszą niż MIN_ITEMS, temat otwarty z odpowiedziami albo polem `zlote`, nazwa ze `zlote`
// spoza pierwszych zapisów pozycji.
// Ostrzeżenia: pary pozycji tak podobnych, że literówka może zaliczyć jedną za drugą.
import { levenshtein, matchKey, typoLimit } from '../server/match.ts';
import { CATEGORIES, TOPICS } from '../server/topics.ts';

const MIN_ITEMS = 30;
let errors = 0;
let warnings = 0;

function error(msg: string) {
  console.log(`BŁĄD   ${msg}`);
  errors++;
}

for (const t of TOPICS) {
  if (t.otwarty) {
    if (t.odpowiedzi.length) error(`${t.id}: temat otwarty nie może mieć odpowiedzi`);
    if ('zlote' in t) error(`${t.id}: temat otwarty nie może mieć pola „zlote”`);
    continue;
  }
  if (t.odpowiedzi.length < MIN_ITEMS) error(`${t.id}: tylko ${t.odpowiedzi.length} odpowiedzi (minimum ${MIN_ITEMS})`);
  const shown = new Set(t.odpowiedzi.map((spellings) => spellings[0]));
  for (const name of t.zlote ?? []) {
    if (!shown.has(name)) error(`${t.id}: złota „${name}” nie jest pierwszym zapisem żadnej pozycji`);
  }
  if (new Set(t.zlote ?? []).size !== (t.zlote ?? []).length) error(`${t.id}: powtórzona złota odpowiedź`);
  const seen = new Map<string, number>();
  t.odpowiedzi.forEach((spellings, item) => {
    for (const s of spellings) {
      const k = matchKey(s);
      if (!k) {
        console.log(`BŁĄD   ${t.id}: pusty zapis w pozycji „${spellings[0]}”`);
        errors++;
        continue;
      }
      const other = seen.get(k);
      if (other !== undefined && other !== item) {
        console.log(`BŁĄD   ${t.id}: „${s}” występuje w „${t.odpowiedzi[other][0]}” i „${spellings[0]}”`);
        errors++;
      }
      seen.set(k, item);
    }
  });
  const keys = [...seen.entries()];
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const [a, ia] = keys[i];
      const [b, ib] = keys[j];
      if (ia === ib || a.length <= 3 || b.length <= 3) continue;
      const lim = Math.max(typoLimit(a), typoLimit(b));
      if (levenshtein(a, b, lim) <= lim) {
        console.log(`uwaga  ${t.id}: „${t.odpowiedzi[ia][0]}” ~ „${t.odpowiedzi[ib][0]}” (${a} / ${b})`);
        warnings++;
      }
    }
  }
}

console.log(`\nTematów: ${TOPICS.length} (otwartych: ${TOPICS.filter((t) => t.otwarty).length})`);
for (const c of CATEGORIES) console.log(`  ${c.id}: ${c.count}`);
const noGold = TOPICS.filter((t) => !t.otwarty && !(t.zlote ?? []).length);
if (noGold.length) console.log(`Bez złotych: ${noGold.length} (${noGold.slice(0, 5).map((t) => t.id).join(', ')}${noGold.length > 5 ? ', …' : ''})`);
console.log(`Błędy: ${errors}, ostrzeżenia: ${warnings}`);
process.exit(errors ? 1 : 0);
