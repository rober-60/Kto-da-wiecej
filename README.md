# Kto da więcej

Przeglądarkowa gra dla 2–10 graczy: licytujecie, kto wymieni więcej rzeczy z tematu, a zwycięzca licytacji musi to udowodnić na czas. Zasady i plan są w pliku `Licytacja – zasady gry i plan.md`.

## Uruchomienie

Wymaga Node.js 22.18 lub nowszego (TypeScript działa bez kompilacji).

```
npm install
npm start
```

Gra działa pod adresem http://localhost:3000. Żeby zagrać ze znajomymi w tej samej sieci, otwórzcie `http://<IP-komputera>:3000`.

## Wrzucenie do internetu (Render, za darmo)

Gra potrzebuje serwera, który działa cały czas (pokoje i timery są w jego pamięci), więc zwykły hosting stron nie wystarczy. Darmowy plan Rendera wystarcza do gry ze znajomymi.

1. Wypchnij repozytorium na GitHuba.
2. Załóż konto na [render.com](https://render.com), najprościej przyciskiem logowania przez GitHuba.
3. Kliknij **New → Web Service** i wybierz to repozytorium.
4. Uzupełnij:
   - **Language / Runtime:** Node
   - **Build Command:** `npm ci --omit=dev`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
5. W **Advanced** ustaw **Health Check Path** na `/health`.
6. Kliknij **Deploy**. Po kilku minutach gra działa pod adresem w stylu `https://kto-da-wiecej.onrender.com`.

Wersję Node (24) Render bierze z pliku `.node-version`. Każdy kolejny `git push` sam wdraża nową wersję.

Warto wiedzieć:
- Na darmowym planie serwer zasypia po ok. 15 minutach bez ruchu. Pierwsze wejście potem trwa ok. 30–60 s, a dalej gra działa normalnie.
- Wdrożenie nowej wersji restartuje serwer, więc trwające gry się kończą. Aktualizuj, kiedy nikt nie gra.
- Gra musi działać na jednej instancji serwera (stan jest w pamięci), więc nie włączaj skalowania na kilka instancji.

### Własna domena (opcjonalnie)

1. Kup domenę u rejestratora, np. `ktodawiecej.pl`. Sprawdź nie tylko cenę na pierwszy rok, ale też cenę odnowienia.
2. W Renderze otwórz usługę, przejdź do **Settings → Custom Domains** i dodaj `ktodawiecej.pl` oraz `www.ktodawiecej.pl`.
3. U rejestratora, w ustawieniach DNS, dodaj rekordy, które pokaże Render. Zwykle to jeden rekord dla domeny głównej i jeden CNAME dla `www`. Certyfikat HTTPS Render zrobi sam.
4. Żeby gra szybciej pojawiła się w Google, dodaj domenę w [Google Search Console](https://search.google.com/search-console).

Tytuł, opis i obrazek podglądu linku (`public/og.png`) są w `public/index.html`. Serwer sam wstawia do nich adres, pod którym gra działa, więc po zmianie domeny nic nie trzeba poprawiać.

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
