// Sprawdza listy tematów: powtórzone zapisy w obrębie tematu (błąd)
// oraz pary pozycji tak podobnych, że literówka może zaliczyć jedną za drugą (ostrzeżenie).
import { levenshtein, matchKey, typoLimit } from '../server/match.ts';
import { CATEGORIES, TOPICS } from '../server/topics.ts';

let errors = 0;
let warnings = 0;

for (const t of TOPICS) {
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
  if (t.odpowiedzi.length < 25) {
    console.log(`uwaga  ${t.id}: tylko ${t.odpowiedzi.length} odpowiedzi`);
    warnings++;
  }
}

console.log(`\nTematów: ${TOPICS.length}`);
for (const c of CATEGORIES) console.log(`  ${c.id}: ${c.count}`);
console.log(`Błędy: ${errors}, ostrzeżenia: ${warnings}`);
process.exit(errors ? 1 : 0);
