# Kto da więcej

Przeglądarkowa gra dla 2–10 graczy: licytujecie, kto wymieni więcej rzeczy z tematu, a zwycięzca licytacji musi to udowodnić na czas. Zasady i plan są w pliku `Licytacja – zasady gry i plan.md`.

## Uruchomienie

Wymaga Node.js 22.18 lub nowszego (TypeScript działa bez kompilacji).

```
npm install
npm start
```

Gra działa pod adresem http://localhost:3000. Żeby zagrać ze znajomymi w tej samej sieci, otwórzcie `http://<IP-komputera>:3000`.

## Struktura

- `server/game.ts` – cała logika pokoju: licytacja, wymienianie, głosowanie, punktacja i timery. Serwer jest jedynym źródłem prawdy.
- `server/match.ts` – dopasowanie odpowiedzi: normalizacja, aliasy i literówki (Levenshtein).
- `server/index.ts` – Express + Socket.IO, kody pokoi.
- `topics/*.json` – tematy, po jednym pliku na kategorię, w formacie z planu.
- `public/` – frontend (czysty JS, bez kroku budowania).

## Sprawdzanie

```
npm run check   # typy + walidacja tematów (powtórzenia, podobne pozycje)
npm test        # pełna gra trzema botami na przyspieszonych timerach
```
