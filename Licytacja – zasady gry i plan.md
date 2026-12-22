# Licytacja – zasady gry i plan

Dec 4, 2026 · @Anna

## Założenia

Licytacja to przeglądarkowa gra po polsku dla 2–10 graczy: gracze licytują, kto wymieni więcej rzeczy z danego tematu, a zwycięzca licytacji musi to udowodnić w limicie czasu.

- **Platforma:** przeglądarka, telefon i komputer, bez instalacji i bez zakładania konta. Wejście do pokoju przez link lub 4-literowy kod.
- **Dla kogo:** znajomi na Discordzie lub na imprezie oraz studenci grający po cichu na wykładach.
- **Podstawowy tryb na start:** odpowiedzi wpisywane w grze. Inne tryby sprawdzania dochodzą później (sekcja Sprawdzanie odpowiedzi).
- **Długość:** runda trwa 1–2 minuty, cała gra 10–20 minut.

## Przebieg rundy

Każda runda ma trzy etapy, a na końcu jest jedno rozstrzygnięcie: licytujący wymienił tyle, ile obiecał, albo nie.

&#91;embedded content: przebieg rundy · 3 etapy, 1 decyzja\]

Odpowiedzi spoza listy rozstrzyga głosowanie, zanim gra zdecyduje „tak” albo „nie”. Potem licytację zaczyna następny gracz.

## Licytacja

Gracze po kolei podbijają stawkę albo pasują. Licytację wygrywa ostatnia osoba, która nie spasowała.

1. Licytację zaczyna gracz po lewej od zaczynającego poprzednią rundę, więc każdy po kolei ma przewagę pierwszego ruchu.
2. Pierwsza stawka to co najmniej 1. Każda kolejna musi być wyższa co najmniej o 1.
3. Kto spasuje, odpada z licytacji w tej rundzie.
4. Na decyzję jest 10 sekund. Brak decyzji oznacza pas, żeby nikt nie blokował gry, kiedy wykładowca patrzy.
5. Jeśli wszyscy poza zaczynającym spasują od razu, zaczynający gra o swoją stawkę.

Przed licytacją wszyscy widzą temat przez 5 sekund, żeby mieli chwilę na ocenę, ile wiedzą.

## Wymienianie

Zwycięzca licytacji wpisuje odpowiedzi jedna po drugiej, a czas zależy od stawki: **15 s + 4 s za każdą zadeklarowaną pozycję** (stawka 5 → 35 s, stawka 12 → 63 s).

- Każda odpowiedź po Enterze od razu pojawia się u wszystkich, z oznaczeniem: zaliczona, odrzucona albo do sprawdzenia.
- Licznik na górze pokazuje postęp, np. 7/10. Po osiągnięciu stawki runda kończy się od razu.
- Powtórzenia i różne zapisy tej samej rzeczy („USA”, „Stany Zjednoczone”) liczą się raz.
- Pozostali gracze patrzą na żywo i mogą zakwestionować odpowiedź jednym kliknięciem.
- Wklejanie tekstu jest zablokowane w polu odpowiedzi.

## Sprawdzanie odpowiedzi

Na start jest tryb mieszany: gra sama zalicza odpowiedzi z listy tematu, a resztę rozstrzygają gracze głosowaniem. Tryb głosowy dochodzi później.

| Tryb | Jak działa | Do czego | Kiedy |
| --- | --- | --- | --- |
| Automatyczny + głosowanie | Odpowiedź z listy tematu jest zaliczana od razu. Odpowiedzi spoza listy trafiają pod głosowanie po rundzie. | Wykład, gra z nieznajomymi | MVP |
| Tylko głosowanie | Każdą odpowiedź oceniają pozostali gracze. Wystarczą tematy bez listy. | Tematy otwarte i własne tematy graczy | Wersja 2 |
| Głosowy | Gracze mówią na callu. Strona prowadzi licytację i timer, a pozostali klikają „zalicz” lub „odrzuć”. | Discord, impreza | Wersja 2 |

**Głosowanie:** decyduje większość pozostałych graczy, a remis jest na korzyść odpowiadającego. Na głos jest 10 sekund plus 2 sekundy za każdą odpowiedź do sprawdzenia (dodatek najwyżej 30 sekund). Gospodarz może wydłużyć podstawę do 60 sekund w „Więcej opcji”, żeby było więcej czasu na zastanowienie. Głosowanie kończy się wcześniej, gdy wszyscy zagłosują.

**Dopasowanie polskich odpowiedzi** działa w tej kolejności:

1. Normalizacja: małe litery, bez spacji na końcach, bez interpunkcji. Polskie znaki są opcjonalne, więc „zolw” = „żółw”.
2. Aliasy w danych tematu: „USA”, „Stany”, „Stany Zjednoczone” to jedna pozycja.
3. Literówki: odległość Levenshteina do 1 dla słów do 6 liter, do 2 dla dłuższych.
4. Odmiana: tematy proszą o mianownik, a typowe formy można dopisać jako aliasy. Nie potrzeba do tego pełnego słownika fleksyjnego.

### Własne tematy i tematy otwarte

**Temat otwarty** nie ma listy odpowiedzi (`"otwarty": true` i puste `odpowiedzi`), np. „Wymówki na spóźnienie”.

- Każda odpowiedź jest „do sprawdzenia” i rozstrzyga ją głosowanie. Powtórzenia w obrębie rundy (po normalizacji) liczą się raz.
- Bez listy runda nie kończy się sama po dojściu do stawki: odpowiadający kończy przyciskiem albo czeka do końca czasu, więc może wpisać kilka zapasowych odpowiedzi.
- Po rundzie nie ma próbki „nie padło”. Nie ma przejęcia po wtopie: gracz z drugą stawką dostaje +1 jak bez przejęcia.
- Na ekranie tematu widać etykietę „temat otwarty – decyduje głosowanie” zamiast poziomu trudności.
- Wyzwanie dnia nigdy nie losuje tematu otwartego.

**Własne tematy:** w lobby gospodarz może dodać do 20 własnych tematów (sama nazwa, 3–60 znaków, bez powtórzeń) i je usuwać. Wszyscy gracze widzą listę, a edytuje ją tylko gospodarz. Własne tematy działają jak tematy otwarte i nie podlegają wyłączaniu kategorii.

**Opcje gospodarza:**

- **Źródło tematów:** „baza + własne” (domyślnie), „tylko własne”, „tylko baza”. Przy „baza + własne” najpierw losowo wypadają wszystkie własne tematy (każdy raz), potem tematy z bazy. „Tylko własne” wymaga co najmniej jednego tematu, inaczej start gry pokazuje błąd.
- **Tematy otwarte z bazy** (domyślnie włączone): pozwala wyłączyć wbudowane tematy otwarte.

**Układ ustawień w lobby:** domyślne wartości mają dawać dobrą grę bez zmieniania czegokolwiek. Pod nagłówkiem „Ustawienia gry” podsumowanie w postaci małych chipów od lewej (na telefonie zawijanych): tryb, długość gry i dwa czasy, a w trybie „Własna” także to, co odbiega od klasycznego. Na górze rozwiniętych ustawień są trzy kafelki gotowych trybów; każdy pokazuje liczbę rund i przybliżony czas gry dla obecnej liczby graczy:

| | Klasyczna (domyślna) | Szybka |
| --- | --- | --- |
| Długość gry | każdy zaczyna 2× | każdy zaczyna 1× |
| Czas na decyzję / na odpowiedź / na głosowanie | 10 s / 4 s / 10 s | 10 s / 3 s / 10 s |
| Trudność tematów | wszystkie | łatwe i średnie |
| Przejęcie, tematy otwarte | tak | nie (każde dokłada etap do rundy) |
| Złote odpowiedzi | tak | tak |

Przy gotowym trybie widać tylko kafelki, jedną linijkę o tym, co tryb ustawia, i kategorie (one dotyczą treści, nie tempa, więc są w każdym trybie i nie zmieniają trybu). Tryb „Własna” zaczyna od wartości ostatnio wybranego trybu i pokazuje wszystkie opcje w trzech grupach: „Gra” (długość gry, trudność tematów, dwa czasy), „Zasady” (przejęcie, złote odpowiedzi, „wyjście z karty = porażka”, czas na głosowanie) i „Tematy” (źródło tematów, tematy otwarte, własne tematy). Każda zmiana poza kategoriami przełącza na „Własną”. „Jak grać?” to cztery kroki na przykładzie jednej stawki, pisane zwykłymi zdaniami, do przeczytania w ok. 30 sekund.

- **Długość gry:** każdy zaczyna licytację 1×, 2× albo 3× (tyle samo razy każdy, więc liczba rund to wielokrotność liczby graczy), albo gra do 30 pkt.
- **Trudność tematów:** łatwe, średnie, trudne (co najmniej jedna). Liczby przy kategoriach pokazują tematy po filtrze. Gdy kategorie i trudność nie zostawiają żadnego tematu, gra pomija filtr trudności; gdy tematów jest mniej niż rund, lobby ostrzega, że mogą się powtórzyć.

## Punktacja i koniec gry

Za udaną licytację dostaje się tyle punktów, ile wynosiła stawka. Nieudana kosztuje połowę stawki, zaokrągloną w górę, więc ryzyko się opłaca, ale nie za wszelką cenę.

| Wynik | Licytujący | Pozostali gracze |
| --- | --- | --- |
| Wymienił co najmniej tyle, ile zadeklarował | + stawka | 0 |
| Nie zdążył | − połowa stawki (w górę) | +1 dla gracza, który dał drugą najwyższą stawkę (przy włączonym przejęciu: wynik przejęcia) |

- Odpowiedzi „do sprawdzenia” liczą się w liczniku warunkowo. Po rundzie odbywa się głosowanie i dopiero wtedy jest wynik.
- Wynik może zejść poniżej zera.
- **Koniec gry:** domyślnie po tym, jak każdy gracz dwa razy zaczynał licytację (w trybie „Własna” 1–3 razy). Opcjonalnie gra kończy się, gdy ktoś dobije do 30 punktów.
- Przy remisie decyduje jedna dogrywka z jednym tematem dla remisujących.
- **Ekran wyniku rundy** mieści się na jednym ekranie telefonu: werdykt, jedna linijka „X zalicza 2 z 4”, linijka o przejęciu albo +1, od razu tabela z punktami, potem „Nie padło m.in.” (4 pozycje i „i jeszcze N”) i zwinięte listy odpowiedzi.
- **Przebieg gry:** na ekranie końca gry rozwijana sekcja pokazuje każdą rundę: temat, kto wymieniał, ile z ilu, punkty i wszystkie odpowiedzi (zaliczone, odrzucone, złote, niesprawdzone), także z przejęcia.

### Przejęcie po wtopie

Opcja gospodarza w lobby, domyślnie włączona. Gdy licytujący nie wymieni tylu pozycji, ile zadeklarował (po głosowaniu albo przez wyjście z karty przy opcji „wyjście z karty – porażka”), dostaje karę jak zwykle: − połowa stawki w górę. Potem gracz z drugą najwyższą stawką próbuje dokończyć.

- Przejęcia nie ma, gdy nikt inny nie dał stawki albo gracz z drugą stawką jest rozłączony. Wtedy dostaje on +1 jak bez przejęcia.
- Przed przejęciem wszyscy widzą krótką zapowiedź („Przejęcie! <nick> ma szansę”), która nie zjada czasu.
- Przejmujący widzi odpowiedzi już zaliczone i dopisuje brakujące do stawki. Zaliczone odpowiedzi licytującego się liczą, ich powtórzenia nie.
- Czas: 5 s + czas na odpowiedź × liczba brakujących pozycji, najwyżej 40 s. Po dojściu do stawki przejęcie kończy się od razu.
- Tylko automatyczne dopasowanie, bez głosowania i kwestionowania: odpowiedzi spoza listy są odrzucane.
- Wyjście z karty w trakcie przejęcia przy opcji „wyjście z karty – porażka” kończy przejęcie jako nieudane.
- Pozostali widzą przejęcie na żywo, jak zwykłe wymienianie.

| Wynik przejęcia | Przejmujący |
| --- | --- |
| Udane | + połowa stawki (w górę) |
| Nieudane | +1 |

Przejmujący nigdy nie traci punktów. Przy wyłączonej opcji gracz z drugą stawką dostaje +1 jak dotąd. Statystyki na ekranie końca gry liczą tylko rundy licytującego.

### Złote odpowiedzi

Opcja gospodarza „Złote odpowiedzi”, domyślnie włączona. Temat może oznaczyć kilka mało oczywistych pozycji jako złote (pole `zlote`, zwykle 3–5 na temat).

- Każda zaliczona złota odpowiedź daje odpowiadającemu +1 pkt ekstra, niezależnie od tego, czy runda się udała. Liczy się stan po głosowaniu: złota odpowiedź odrzucona w głosowaniu nie daje bonusu.
- Przy przejęciu przejmujący dostaje +1 za każdą swoją złotą odpowiedź, także gdy przejęcie się nie uda.
- Gracze dowiadują się, że odpowiedź jest złota, dopiero gdy zostanie zaliczona: odpowiedź błyska na złoto z osobnym dźwiękiem. Wcześniej serwer nie zdradza, które pozycje są złote.
- Wynik rundy pokazuje złote bonusy osobno od punktów za stawkę. Ciekawostki na koniec gry pokazują gracza z największą liczbą złotych w całej grze.
- Tematy otwarte i własne nie mają złotych odpowiedzi.

## Wyzwanie dnia

Tryb dla jednej osoby, dostępny z ekranu głównego przyciskiem „Wyzwanie dnia”, bez pokoju i bez innych graczy.

- **Temat:** jeden dziennie, taki sam dla wszystkich. Wybierany deterministycznie z daty w strefie Europe/Warsaw: hash daty wskazuje temat na posortowanej liście id tematów. Jeśli wypadnie temat z poprzedniego dnia, bierzemy następny na liście. Dodanie albo usunięcie tematu może zmienić temat dnia.
- **Numer:** wyzwania są numerowane od dnia pierwszego wyzwania (17 grudnia 2026 = #1).
- **Przebieg:** temat pojawia się dopiero po kliknięciu „Start”. Gracz ma 60 sekund na wymienienie jak najwięcej pozycji. Tylko automatyczne dopasowanie: odpowiedzi spoza listy i powtórzenia są odrzucane. Wklejanie jest zablokowane.
- **Serwer:** timer i sprawdzanie są na serwerze. Próba jest przypisana do gracza i daty, więc odświeżenie strony wraca do trwającej próby zamiast zaczynać od nowa.
- **Złote odpowiedzi:** zawsze włączone. Wynik ma osobny licznik złotych.
- **Wynik:** liczba trafionych i złotych, część niewymienionych pozycji i przycisk „Udostępnij”. Udostępnia (albo kopiuje do schowka) tekst „Kto da więcej #<numer dnia> · <temat> · <wynik> 🔨 <adres strony>”, np. „Kto da więcej #1 · Stolice Europy · 12 trafień, 2 złote 🔨 …”. Bez złotych tekst pomija ich licznik.
- **Jedna próba dziennie:** przeglądarka pamięta dzisiejszy wynik. Kolejne wejście tego samego dnia pokazuje tylko wynik i odliczanie do następnego wyzwania (północ czasu polskiego).

## Tryb wykładowy i uczciwość

Na wykładzie gra musi być cicha, działać jedną ręką na telefonie i przetrwać zrywające się Wi-Fi. Największe ryzyko to sprawdzanie odpowiedzi w Google.

**Cicha gra na telefonie**

- Brak dźwięków i wibracji, chyba że ktoś je włączy.
- Ciemny, stonowany wygląd i duże przyciski „+1” i „Pas” w zasięgu kciuka.
- Po zerwaniu połączenia gracz wraca do pokoju automatycznie. Gdy jego nie ma, w licytacji liczy się jako pas.
- Gospodarz może wstrzymać grę jednym przyciskiem.

**Ograniczanie ściągania**

W pełni się tego nie zablokuje, ale można to utrudnić i uczynić widocznym:

- Krótki limit czasu (4 s na pozycję) zostawia mało miejsca na szukanie.
- Zablokowane wklejanie w polu odpowiedzi.
- Wyjście z karty w trakcie wymieniania jest widoczne dla wszystkich jako ikonka przy nicku. Można to też ustawić jako automatyczną porażkę.
- Wśród znajomych działa kontrola społeczna: wszyscy widzą odpowiedzi na żywo i mogą je zakwestionować.

## Tematy

Na start potrzeba około 150 tematów z listami odpowiedzi. Przy 10 rundach na grę to 15 gier bez powtórek, a tematy decydują o tym, czy gra bawi.

- **Dobry temat** ma znacznie więcej poprawnych odpowiedzi, niż ktokolwiek wymieni: „Państwa Europy” (ok. 45), „Marki samochodów”, „Polscy raperzy”. Tematy typu „Planety” (8) są za małe.
- **Kategorie:** geografia, jedzenie, sport, muzyka, filmy i seriale, internet, nauka, Polska, studia, historia i mitologia, kosmos i przyroda, zakupy i marki, dom i codzienność, ciało i zdrowie, polska popkultura, język i słowa, różne oraz imprezowe (tylko tematy otwarte, np. „Wymówki na spóźnienie”). Gospodarz może wyłączyć kategorie.
- **Trudność** 1–3, liczona później ze średniej wygrywającej stawki w prawdziwych grach.
- **Format danych:** jeden plik JSON na temat albo jedna tabela, np.:

```json
{
  "id": "panstwa-europy",
  "nazwa": "Państwa Europy",
  "kategoria": "geografia",
  "trudnosc": 1,
  "odpowiedzi": [
    ["Polska"],
    ["Niemcy", "RFN"],
    ["Wielka Brytania", "UK", "Zjednoczone Królestwo"]
  ]
}
```

Każda pozycja to lista zapisów tej samej rzeczy. Pierwszy zapis jest wyświetlany, a reszta to aliasy. Opcjonalne pole `"zlote": ["…"]` wymienia pierwsze zapisy złotych pozycji. Temat otwarty ma `"otwarty": true` i puste `odpowiedzi`, bez `zlote`. Temat z listą musi mieć co najmniej 30 pozycji. Pierwsze listy można wygenerować z pomocą AI, ale trzeba je ręcznie przejrzeć.

## Plan techniczny

Stan gry trzyma serwer, a przeglądarki tylko go wyświetlają i wysyłają ruchy. Dzięki temu nikt nie oszuka timera ani punktów, a po odświeżeniu strony gracz wraca do tego samego stanu.

| Warstwa | Propozycja | Uwagi |
| --- | --- | --- |
| Frontend | React lub Svelte + Vite, TypeScript | Mobile-first, PWA opcjonalnie |
| Komunikacja na żywo | WebSockety (np. Socket.IO) | Serwer wysyła pełny stan pokoju po każdej zmianie |
| Serwer | Node.js + TypeScript, jeden proces | Pokoje trzymane w pamięci, wystarczy na start |
| Tematy | Pliki JSON w repo | Baza danych dopiero przy tematach od graczy |
| Hosting | Usługa obsługująca WebSockety (np. Fly.io, Railway, Render) | Frontend może stoić na tym samym serwerze |
| Konta | Brak, tylko nick | Konta dopiero przy rankingach |

**Zasada:** serwer jest jedynym źródłem prawdy dla czasu. Klient pokazuje odliczanie, ale o końcu rundy decyduje serwer.

## Pierwsza wersja i dalej

Pierwsza wersja ma obejmować jedną pełną grę w trybie wpisywania dla znajomych w prywatnym pokoju. Reszta przychodzi, gdy ludzie zaczną grać.

**MVP**

- [ ] Tworzenie pokoju, kod i link, dołączanie z nickiem (2–10 osób)
- [ ] Licytacja z timerem i pasem
- [ ] Wymienianie z licznikiem, automatycznym sprawdzaniem i podglądem na żywo
- [ ] Głosowanie nad odpowiedziami spoza listy
- [ ] Punktacja, tabela wyników, ekran końca gry
- [ ] Ok. 150 tematów
- [ ] Powrót do pokoju po zerwaniu połączenia

**Kolejne wersje**

- Tryb głosowy i tryb „tylko głosowanie”
- Własne tematy w pokoju, potem zgłaszanie tematów do bazy
- Publiczne pokoje i szybka gra
- Tryb drużynowy
- Udostępnianie wyniku jako obrazka (darmowa reklama)

**Otwarte pytania**

- [ ] Nazwa gry i domena
- [x] Czy po nieudanej licytacji gracz z drugą stawką może spróbować? Tak: przejęcie po wtopie, o stawkę licytującego (sekcja Punktacja).
- [ ] Czy limit 4 s na pozycję nie jest za krótki dla wolniej piszących na telefonie? Do sprawdzenia w testach.
