(() => {
  'use strict';

  // ---------- stan klienta ----------

  const socket = io({ transports: ['websocket', 'polling'] });
  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');

  const randomId = () =>
    Array.from({ length: 24 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');

  // Token w sessionStorage: odświeżenie karty = ten sam gracz, nowa karta = nowy gracz.
  const token = sessionStorage.getItem('lic.token') || randomId();
  sessionStorage.setItem('lic.token', token);

  let S = null; // stan pokoju z serwera
  let me = null; // moje id gracza
  let offset = 0; // różnica zegara serwer - klient
  let view = ''; // klucz aktualnie zbudowanego ekranu
  let lastAnswerId = -1;
  // Żółte wypełnienie suwaka idzie za palcem (dotyczy też panelu pod trybikiem).
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.classList?.contains('range')) t.style.setProperty('--p', `${((t.value - t.min) / (t.max - t.min)) * 100}%`);
  });
  let dragging = false; // gospodarz przeciąga suwak w lobby
  let topicDraft = ''; // wpisywany własny temat: przetrwa przerysowanie lobby

  const urlCode = (new URLSearchParams(location.search).get('pokoj') || '').toUpperCase().slice(0, 4);

  // Wyzwanie dnia: osobny token w localStorage, żeby każda karta była tym samym graczem.
  const dailyToken = localStorage.getItem('lic.dailyToken') || randomId();
  localStorage.setItem('lic.dailyToken', dailyToken);
  let D = null; // stan wyzwania dnia z serwera
  let dailyOpen = sessionStorage.getItem('lic.daily') === '1';

  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const player = (id) => S?.players.find((p) => p.id === id);
  const nick = (id) => esc(player(id)?.nick ?? '?');
  const isHost = () => S && S.hostId === me;

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }

  function send(type, data = {}) {
    socket.emit('act', { type, ...data }, (res) => res?.error && toast(res.error));
  }

  // ---------- pokój: tworzenie, dołączanie, powrót ----------

  function enterRoom(res) {
    me = res.playerId;
    sessionStorage.setItem('lic.room', res.code);
    history.replaceState(null, '', `?pokoj=${res.code}`);
    if (document.hidden) send('visibility', { hidden: true });
  }

  function joinRoom(code, nickValue, auto = false) {
    socket.emit('join', { code, token, nick: nickValue }, (res) => {
      if (res?.error) {
        if (auto) {
          sessionStorage.removeItem('lic.room');
          S = null;
          me = null;
          view = '';
          render();
        }
        showHomeError(res.error);
        return;
      }
      enterRoom(res);
    });
  }

  function createRoom(nickValue) {
    socket.emit('create', { token, nick: nickValue }, (res) => {
      if (res?.error) return showHomeError(res.error);
      enterRoom(res);
    });
  }

  function leaveRoom() {
    if (!confirm('Wyjść z pokoju?')) return;
    socket.emit('leave');
    sessionStorage.removeItem('lic.room');
    S = null;
    me = null;
    view = '';
    history.replaceState(null, '', location.pathname);
    render();
  }

  socket.on('connect', () => {
    setConn(true);
    if (dailyOpen) return openDaily();
    const room = sessionStorage.getItem('lic.room');
    if (room) joinRoom(room, localStorage.getItem('lic.nick') || '', true);
  });
  socket.on('disconnect', () => setConn(false));
  socket.on('state', (state) => {
    const prev = S;
    S = state;
    offset = state.now - Date.now();
    if (me) {
      sounds(prev, S);
      render();
    }
  });

  // ---------- dźwięki ze zmian stanu ----------

  const fxTimers = [];
  function sounds(prev, s) {
    if (!prev || !window.Sfx) return;
    const { play, vibrate } = window.Sfx;
    const r = s.round;
    const pr = prev.round;
    const sameRound = r && pr && r.no === pr.no && r.tiebreak === pr.tiebreak;

    if (s.phase !== prev.phase) {
      if (s.phase === 'topic') play('topic');
      if (s.phase === 'sold') {
        // Uderzenia zgrane z animacją młotka (trzecie w 1,834 s).
        fxTimers.forEach(clearTimeout);
        fxTimers.length = 0;
        fxTimers.push(
          setTimeout(() => play('gavel'), 434),
          setTimeout(() => play('gavel'), 1134),
          setTimeout(() => {
            play('gavel', true);
            play('sold');
            if (r.answererId === me) vibrate(200);
          }, 1834),
        );
      }
      if (s.phase === 'steal') {
        play('steal');
        if (r.steal?.playerId === me) vibrate([80, 50, 80]);
      }
      if (s.phase === 'result' && r?.result) play(r.result.success ? 'win' : 'lose');
      if (s.phase === 'gameover') {
        // Fanfara razem z wyskoczeniem 1. miejsca (1,2 s).
        fxTimers.forEach(clearTimeout);
        fxTimers.length = 0;
        fxTimers.push(setTimeout(() => play('fanfare'), 1200));
        if (s.winners.includes(me)) fxTimers.push(setTimeout(() => vibrate([100, 60, 100, 60, 250]), 1200));
      }
    }

    if (s.phase === 'bidding' && sameRound && prev.phase === 'bidding') {
      if (r.highBid > pr.highBid) play('bid');
      else if (r.passed.length > pr.passed.length) play('pass');
    }
    if (s.phase === 'bidding' && r.turnId === me && (prev.phase !== 'bidding' || pr?.turnId !== me)) {
      play('turn');
      vibrate([60, 40, 60]);
    }

    // Przy przejęciu dźwięki dają odpowiedzi przejmującego.
    const list = (x) => (s.phase === 'steal' ? x?.steal?.answers ?? [] : x?.answers ?? []);
    if (sameRound && list(r).length && s.phase !== 'result') {
      const before = new Map(list(pr).map((a) => [a.id, a]));
      let sound = null;
      for (const a of list(r)) {
        const was = before.get(a.id);
        if (a.gold && !was?.gold) {
          // Złota odpowiedź przebija każdy inny dźwięk.
          sound = 'gold';
          continue;
        }
        if (was?.status === a.status || sound === 'gold') continue;
        // Najważniejszy dźwięk wygrywa: odrzucenie > zaliczenie > do sprawdzenia.
        if (a.status === 'rejected') sound = 'rejected';
        else if (a.status === 'ok' && sound !== 'rejected') sound = 'ok';
        else if (a.status === 'pending' && !sound) sound = 'pending';
      }
      if (sound) play(sound);
    }
  }

  function setConn(ok) {
    let el = document.querySelector('.conn');
    if (ok) return el?.remove();
    if (!el && sessionStorage.getItem('lic.room')) {
      el = document.createElement('div');
      el.className = 'conn';
      el.textContent = 'Brak połączenia – próbuję wrócić do pokoju…';
      document.body.append(el);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (me && S) send('visibility', { hidden: document.hidden });
  });

  // ---------- wspólne kawałki widoku ----------

  function topbar() {
    let label = 'Lobby';
    if (S.phase === 'gameover') label = 'Koniec gry';
    else if (S.round?.tiebreak) label = 'Dogrywka';
    else if (S.phase !== 'lobby') {
      label = S.settings.endMode === 'rounds' ? `Runda ${S.roundNo}/${S.totalRounds}` : `Runda ${S.roundNo} · do ${S.pointsToWin} pkt`;
    }
    const canPause = isHost() && !['lobby', 'gameover'].includes(S.phase);
    return `
      <div class="topbar">
        <span class="code">${esc(S.code)}</span>
        <span class="muted">${label}</span>
        <span class="grow"></span>
        ${canPause ? `<button class="btn small ghost icon" data-act="pause" aria-label="${S.paused ? 'Wznów' : 'Pauza'}" title="${S.paused ? 'Wznów' : 'Pauza'}">${S.paused ? '▶' : '❚❚'}</button>` : ''}
        ${gearBtn()}
        <button class="btn small ghost" data-act="leave">Wyjdź</button>
      </div>
      ${banners()}`;
  }

  function banners() {
    let html = S.paused ? '<div class="paused-banner">Gra wstrzymana przez gospodarza</div>' : '';
    if (S.aloneDeadline) {
      html += `<div class="paused-banner alone-banner">Zostałeś sam w grze. Czekamy na pozostałych jeszcze
        <span data-alone></span>, potem wygrywasz walkowerem.</div>`;
    }
    return html;
  }

  const gearBtn = () => `<button class="btn small ghost icon" data-act="prefs" aria-label="Ustawienia" title="Ustawienia">${window.Sfx?.GEAR ?? '⚙'}</button>`;

  const timer = () => '<div class="timer" data-timer><div class="track"><div class="fill"></div></div><span class="secs"></span></div>';

  function topicLine() {
    const t = S.round.topic;
    return `<div class="topic-line"><span class="chip">${esc(t.kategoria)}</span><span class="name">${esc(t.nazwa)}</span>${
      t.otwarty ? '<span class="open-label small">temat otwarty</span>' : ''
    }</div>`;
  }

  function playerTags(p) {
    let tags = '';
    if (p.id === S.hostId) tags += ' <span class="tag">gospodarz</span>';
    if (p.id === me) tags += ' <span class="tag">ty</span>';
    if (p.away) tags += ' <span class="tag away" title="Wyszedł z karty">⇱ poza kartą</span>';
    if (!p.connected) tags += ' <span class="tag away">rozłączony</span>';
    return tags;
  }

  /** Tabela wyników; `gold` (złote bonusy) pokazujemy osobno od punktów za stawkę. */
  function scoreboard(deltas = {}, gold = {}) {
    const sorted = [...S.players].sort((a, b) => b.score - a.score);
    return `<div class="players">${sorted
      .map((p, i) => {
        const g = gold[p.id] || 0;
        const d = (deltas[p.id] || 0) - g;
        const delta =
          (d ? ` <span class="delta ${d > 0 ? 'pos' : 'neg'}">${d > 0 ? '+' : '−'}${Math.abs(d)}</span>` : '') +
          (g ? ` <span class="delta goldd" title="złote odpowiedzi">✦+${g}</span>` : '');
        return `<div class="player"><span class="muted">${i + 1}.</span><span class="dot ${p.connected ? '' : 'off'}"></span>
          <span class="nick">${esc(p.nick)}${playerTags(p)}</span><span class="val">${p.score}${delta}</span></div>`;
      })
      .join('')}</div>`;
  }

  const DEFAULT_TIMES = { turn: 10, answerPerItem: 4, vote: 10 };
  const times = () => S?.settings?.times || DEFAULT_TIMES;
  const baseSecs = () => S?.answerBaseSecs ?? 15;
  const secsFor = (n, perItem = times().answerPerItem) => baseSecs() + perItem * n;

  // Rozwinięte sekcje <details> przeżywają przerysowanie ekranu.
  const openDetails = new Set();
  const detailsAttrs = (key) => `data-key="${key}" ${openDetails.has(key) ? 'open' : ''}`;

  const answerExample = (perItem) =>
    `Na start jest dodatkowo ${baseSecs()} s.`;

  function slider(key, label, hint) {
    const r = S.timeRanges[key];
    const v = times()[key];
    return `
      <div class="slider">
        <div class="row"><span>${label}</span><span class="grow"></span><b class="val" data-out="${key}">${v} s</b></div>
        <input class="range" type="range" min="${r.min}" max="${r.max}" step="${r.step}" value="${v}" data-time="${key}" aria-label="${label}" style="--p:${((v - r.min) / (r.max - r.min)) * 100}%">
        <div class="muted small" data-hint="${key}">${hint}</div>
      </div>`;
  }

  const PRESET_NAMES = { klasyczna: 'Klasyczna', szybka: 'Szybka', wlasna: 'Własna' };
  const DIFF_NAMES = ['łatwe', 'średnie', 'trudne'];
  const rundy = (n) => (n === 1 ? 'runda' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'rundy' : 'rund');
  const lengthLabel = (v) => (v.endMode === 'points' ? `do ${S.pointsToWin} pkt` : `każdy zaczyna ${v.roundsPerPlayer}×`);
  // Do szacunków w lobby liczymy co najmniej 2 graczy (mniej nie zacznie gry).
  const playerCount = () => Math.max(2, S.players.filter((p) => p.connected).length);

  /** Przybliżony czas gry w minutach: runda to temat, licytacja, młotek, wymienianie ok. 4 pozycji, głosowanie i wynik. */
  function estimate(v) {
    if (v.endMode === 'points') return null;
    const t = v.times;
    const round = 5 + t.turn * 2 + 2.6 + baseSecs() + t.answerPerItem * 4 + (v.openTopics ? t.vote : 3) + 9 + (v.steal ? 8 : 0);
    const rounds = playerCount() * v.roundsPerPlayer;
    return { rounds, min: Math.max(1, Math.round((rounds * round) / 60)) };
  }

  /** Ile tematów z bazy pasuje do kategorii, trudności i opcji tematów otwartych (własne liczone osobno). */
  const topicCount = (c, diff, open = S.settings.openTopics) =>
    [0, 1, 2].reduce((sum, i) => sum + (diff.includes(i + 1) ? c.byDifficulty[i] + (open ? c.openByDifficulty[i] : 0) : 0), 0);

  function presetTile(id) {
    const st = S.settings;
    let d = 'Wszystkie<br>opcje';
    if (id !== 'wlasna') {
      const e = estimate(S.presets[id]);
      d = e ? `${e.rounds} ${rundy(e.rounds)}<br>ok. ${e.min} min` : lengthLabel(S.presets[id]);
    }
    return `<button class="mode-tile ${st.preset === id ? 'on' : ''}" data-act="preset" data-v="${id}"><b>${PRESET_NAMES[id]}</b><span class="d">${d}</span></button>`;
  }

  /** Chipy pod nagłówkiem: tryb, długość, dwa czasy, a przy „Własnej” to, co odbiega od trybu klasycznego. */
  function settingsChips() {
    const st = S.settings;
    const chips = [`<span class="mode">${PRESET_NAMES[st.preset]}</span>`, lengthLabel(st), `${st.times.turn} s na decyzję`, `${st.times.answerPerItem} s na odpowiedź`];
    if (st.preset === 'wlasna') {
      const k = S.presets.klasyczna;
      chips.push(
        ...[
          st.difficulty.length < 3 && `trudność: ${st.difficulty.map((d) => DIFF_NAMES[d - 1]).join(', ')}`,
          !st.steal && 'bez przejęcia',
          !st.golden && 'bez złotych',
          !st.openTopics && 'bez otwartych',
          st.topicSource !== 'mixed' && SOURCES.find(([v]) => v === st.topicSource)?.[1].toLowerCase(),
          st.customTopics.length && `własne: ${st.customTopics.length}`,
          st.awayLoses && 'wyjście z karty = porażka',
          st.times.vote !== k.times.vote && `głosowanie ${st.times.vote} s`,
        ].filter(Boolean),
      );
    }
    return chips.map((c) => (c.startsWith('<span') ? c : `<span>${esc(c)}</span>`)).join('');
  }

  function settingsCard() {
    const st = S.settings;
    const custom = st.preset === 'wlasna';
    const cats = S.categories
      .map((c) => {
        const on = st.categories.includes(c.id);
        const n = topicCount(c, st.difficulty);
        return `<span class="cat ${on ? 'on' : ''} ${n ? '' : 'empty'}" data-act="cat" data-v="${esc(c.id)}">${esc(c.id)} <span class="muted">${n}</span></span>`;
      })
      .join('');
    // Ostrzeżenia o puli tematów: pusta (serwer wtedy pomija filtr trudności) albo mniejsza niż liczba rund.
    const pool = S.categories.filter((c) => st.categories.includes(c.id)).reduce((sum, c) => sum + topicCount(c, st.difficulty), 0);
    const e = estimate(st);
    let warn = '';
    if (st.topicSource !== 'custom') {
      if (pool === 0) warn = 'Przy tych kategoriach i trudności nie ma tematów. Gra pominie filtr trudności.';
      else if (e && pool + st.customTopics.length < e.rounds) warn = `Tylko ${pool} tematów na ${e.rounds} ${rundy(e.rounds)}: tematy mogą się powtórzyć.`;
    }
    const v = S.presets[st.preset];
    const presetSum = custom
      ? ''
      : `<div class="muted small preset-sum">${[
          lengthLabel(v),
          `${v.times.turn} s na decyzję`,
          `${v.times.answerPerItem} s na odpowiedź`,
          v.difficulty.length === 3 ? 'wszystkie trudności' : `tematy ${v.difficulty.map((d) => DIFF_NAMES[d - 1]).join(' i ')}`,
          v.steal ? 'z przejęciem' : 'bez przejęcia',
          !v.openTopics && 'bez tematów otwartych',
        ]
          .filter(Boolean)
          .join(' · ')}. Zmienisz to w trybie „Własna”.</div>`;
    return `
      <details class="card settings" ${detailsAttrs('settings')}>
        <summary><b class="title">Ustawienia gry</b><div class="sum-chips">${settingsChips()}</div></summary>
        <div class="stack" style="margin-top:14px">
          <div class="modes">${['klasyczna', 'szybka', 'wlasna'].map(presetTile).join('')}</div>
          ${presetSum}
          ${custom ? customSettings() : ''}
          <div class="${custom ? 'opt-group group' : 'muted small'}">${custom ? 'Kategorie' : 'Kategorie (kliknij, żeby wyłączyć)'}</div>
          <div class="cats">${cats}</div>
          ${warn ? `<div class="warn">${warn}</div>` : ''}
        </div>
      </details>`;
  }

  /** Tryb „Własna”: wszystkie opcje w trzech grupach. */
  function customSettings() {
    const st = S.settings;
    const e = estimate(st);
    const lengths = [1, 2, 3, 'pts']
      .map((l) => {
        const on = l === 'pts' ? st.endMode === 'points' : st.endMode === 'rounds' && st.roundsPerPlayer === l;
        return `<button class="btn ${on ? 'on' : ''}" data-act="length" data-v="${l}">${l === 'pts' ? `${S.pointsToWin} pkt` : `${l}×`}</button>`;
      })
      .join('');
    const totals = [1, 2, 3].map((d) => S.categories.reduce((sum, c) => sum + topicCount(c, [d]), 0));
    const diffs = DIFF_NAMES.map(
      (n, i) =>
        `<span class="cat ${st.difficulty.includes(i + 1) ? 'on' : ''}" data-act="diff" data-v="${i + 1}"><span class="stars">${'★'.repeat(i + 1)}</span> ${n} <span class="muted">${totals[i]}</span></span>`,
    ).join('');
    return `
      <div class="opt-group group">Gra</div>
      <div class="muted small">Długość gry</div>
      <div class="seg seg4">${lengths}</div>
      <div class="muted small hint">${
        e ? `Każdy zaczyna licytację ${st.roundsPerPlayer}×: przy ${playerCount()} graczach to ${e.rounds} ${rundy(e.rounds)}.` : `Gra trwa, aż ktoś zdobędzie ${S.pointsToWin} pkt.`
      }</div>
      <div class="muted small">Trudność tematów</div>
      <div class="cats diff">${diffs}</div>
      ${slider('turn', 'Czas na decyzję w licytacji', 'Tyle ma gracz na podbicie stawki.')}
      ${slider('answerPerItem', 'Czas na jedną odpowiedź', answerExample(st.times.answerPerItem))}
      <div class="opt-group group">Zasady</div>
      ${checkOpt('steal', 'Przejęcie po wtopie', 'Drugi w licytacji może dokończyć.')}
      ${checkOpt('golden', 'Złote odpowiedzi', 'Mało oczywiste pozycje dają +1.')}
      ${checkOpt('awayLoses', 'Wyjście z karty = porażka', 'Dotyczy tylko wymieniania.')}
      ${slider('vote', 'Czas na głosowanie', `Plus ${VOTE_PER_ANSWER} s za każdą odpowiedź do sprawdzenia.`)}
      <div class="opt-group group">Tematy</div>
      ${topicsSettings()}`;
  }

  const VOTE_PER_ANSWER = 2;

  /** Pole wyboru z pogrubioną nazwą i krótkim opisem pod spodem; `id` to klucz w ustawieniach. */
  const checkOpt = (id, label, hint) => `
    <label class="opt"><input type="checkbox" id="${id}" ${S.settings[id] ? 'checked' : ''}>
      <span class="opt-text"><b>${label}</b><span class="muted small">${hint}</span></span></label>`;

  const SOURCES = [
    ['mixed', 'Baza + własne'],
    ['custom', 'Tylko własne'],
    ['base', 'Tylko baza'],
  ];

  /** Lista własnych tematów; ✕ do usuwania tylko u gospodarza. Nazwy wpisał gracz, więc zawsze przez esc(). */
  function customTopicList(editable) {
    const list = S.settings.customTopics;
    if (!list.length) return '<p class="muted small">Brak własnych tematów.</p>';
    return `<ul class="custom-topics">${list
      .map(
        (t) => `<li><span class="grow">${esc(t)}</span>${
          editable ? `<button class="btn small ghost icon" data-act="removeTopic" data-v="${esc(t)}" aria-label="Usuń temat" title="Usuń">✕</button>` : ''
        }</li>`,
      )
      .join('')}</ul>`;
  }

  function topicsSettings() {
    const st = S.settings;
    const lim = S.customTopicLimits;
    return `
      <div class="seg seg3">${SOURCES.map(
        ([v, label]) => `<button class="btn ${st.topicSource === v ? 'on' : ''}" data-act="topicSource" data-v="${v}">${label}</button>`,
      ).join('')}</div>
      ${checkOpt('openTopics', 'Tematy otwarte z bazy', 'Bez listy, decyduje głosowanie.')}
      <div class="muted small">Własne tematy <b>${st.customTopics.length}/${lim.count}</b>
        <span class="muted">· działają jak tematy otwarte</span></div>
      ${customTopicList(true)}
      ${
        st.customTopics.length < lim.count
          ? `<form class="row" id="topicForm" autocomplete="off">
               <input id="customTopic" class="input" maxlength="${lim.maxLen}" placeholder="np. Rzeczy w plecaku" value="${esc(topicDraft)}">
               <button class="btn">Dodaj</button>
             </form>`
          : ''
      }`;
  }

  /** Gracze (nie gospodarz) widzą własne tematy tylko do odczytu. */
  function customTopicsCard() {
    const st = S.settings;
    if (!st.customTopics.length) return '';
    const source = SOURCES.find(([v]) => v === st.topicSource)?.[1] ?? '';
    return `<div class="card stack">
        <div class="row"><b class="grow">Własne tematy (${st.customTopics.length})</b><span class="muted small">${source}</span></div>
        ${customTopicList(false)}
      </div>`;
  }

  /** Instrukcja na przykładzie stawki 6; czas i dopiski na dole zależą od ustawień pokoju. */
  const RULES_BID = 6;
  const sekundy = (n) => (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'sekundy' : 'sekund');
  const rules = () => {
    const secs = secsFor(RULES_BID);
    const st = S?.settings;
    const step = (n, title, body) => `<li><span class="step-num">${n}</span><div><b>${title}</b>${body}</div></li>`;
    return `
    <details class="card rules" ${detailsAttrs('rules')}>
      <summary><span class="title">Jak grać?</span></summary>
      <ol class="steps">
        ${step(1, 'Wypada temat', '<p>Na przykład państwa Europy.</p>')}
        ${step(2, 'Licytujecie, ile wymienicie', '<div class="talk"><span>Dam cztery!</span><span>A ja sześć!</span></div>')}
        ${step(3, 'Kto dał najwięcej, wpisuje', `<p>Przy stawce ${RULES_BID} masz na to ${secs} ${sekundy(secs)}. Gdy odpowiedź budzi wątpliwości, głosuje reszta graczy.</p>`)}
        ${step(
          4,
          'Wpadają punkty',
          `<div class="pts"><strong class="delta pos">+${RULES_BID}</strong><span>masz wszystkie sześć</span>
           <strong class="delta neg">−${RULES_BID / 2}</strong><span>zabrakło choćby jednej</span></div>`,
        )}
      </ol>
      <div class="extras">
        ${
          st?.steal === false
            ? '<p>Nie udało się? Osoba z drugą stawką dostaje 1 punkt.</p>'
            : '<p>Nie udało się? Osoba z drugą stawką może dokończyć i zgarnąć połowę punktów. Za nieudaną próbę też jest 1 punkt.</p>'
        }
        ${st?.golden === false ? '' : '<p>Za nieoczywiste, <b>złote odpowiedzi</b> jest dodatkowy punkt.</p>'}
        ${st?.openTopics === false && !st?.customTopics?.length ? '' : '<p>W <b>tematach otwartych</b> nie ma listy odpowiedzi, o wszystkim decydujecie głosowaniem.</p>'}
      </div>
    </details>`;
  };

  // ---------- ekrany ----------

  function renderHome() {
    if (view === 'home') return;
    view = 'home';
    const savedNick = esc(localStorage.getItem('lic.nick') || '');
    app.innerHTML = `
      <div class="home-top">${gearBtn()}</div>
      <div class="stack">
        <div class="center">
          ${logo()}
        </div>
        <div class="card stack">
          <input id="nick" class="input" maxlength="16" placeholder="Twój nick" value="${savedNick}" autocomplete="nickname">
          ${
            urlCode
              ? `<button class="btn primary big" data-act="join">Dołącz do pokoju ${esc(urlCode)}</button>
                 <input id="code" type="hidden" value="${esc(urlCode)}">
                 <button class="btn ghost" data-act="create">albo utwórz nowy pokój</button>`
              : `<button class="btn primary big" data-act="create">Utwórz pokój</button>
                 <div class="row">
                   <input id="code" class="input code-input" maxlength="4" placeholder="KOD" autocomplete="off" autocapitalize="characters">
                   <button class="btn" data-act="join">Dołącz</button>
                 </div>`
          }
          <div id="homeError" class="small" style="color:var(--bad)"></div>
        </div>
        <button class="card daily-btn" data-act="daily">
          <span class="daily-btn-title">Wyzwanie dnia</span>
          <span class="muted small">${
            loadDaily()?.date === todayWarsaw() ? `Dziś: ${loadDaily().ok} ${hits(loadDaily().ok)} · zobacz wynik` : 'Jeden temat dla wszystkich · 60 s'
          }</span>
        </button>
        ${rules()}
      </div>`;
  }

  function showHomeError(msg) {
    renderHome();
    const el = document.getElementById('homeError');
    if (el) el.textContent = msg;
  }

  function readNick() {
    const v = (document.getElementById('nick')?.value || '').trim();
    if (!v) {
      showHomeError('Wpisz nick.');
      return null;
    }
    localStorage.setItem('lic.nick', v);
    return v;
  }

  function renderLobby() {
    const focused = document.activeElement?.id === 'customTopic';
    const host = isHost();
    const link = `${location.origin}${location.pathname}?pokoj=${S.code}`;
    app.innerHTML = `
      ${topbar()}
      <div class="stack">
        <div class="lobby-logo logo-text outlined">Kto Da Więcej</div>
        <div class="card stack center">
          <div class="muted small">Kod pokoju</div>
          <div class="room-code outlined">${esc(S.code)}</div>
          <div class="row">
            <input class="input small" readonly value="${esc(link)}" id="link">
            <button class="btn" data-act="copy">Kopiuj</button>
          </div>
        </div>
        <div class="stack">
          <h3>Gracze <span class="muted">${S.players.length}/10</span></h3>
          <div class="players">${S.players
            .map((p) => `<div class="player"><span class="dot ${p.connected ? '' : 'off'}"></span><span class="nick">${esc(p.nick)}${playerTags(p)}</span></div>`)
            .join('')}</div>
        </div>
        ${host ? settingsCard() : customTopicsCard()}
        ${rules()}
      </div>
      <div class="dock">
        ${
          host
            ? `<button class="btn primary big" style="width:100%" data-act="start" ${S.players.filter((p) => p.connected).length < 2 ? 'disabled' : ''}>Zaczynamy</button>
               ${S.players.length < 2 ? '<p class="muted small center">Wyślij znajomym kod albo link. Do gry potrzeba co najmniej 2 osób.</p>' : ''}`
            : '<p class="muted center">Czekamy, aż gospodarz rozpocznie grę…</p>'
        }
      </div>`;
    const input = document.getElementById('customTopic');
    if (input && focused) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }

  // ---------- koniec gry: podium i podsumowanie ----------

  const CROWN = `<svg class="crown" viewBox="-4 -4 68 48" aria-hidden="true">
      <g stroke="#141414" stroke-width="3.5" stroke-linejoin="round">
        <path transform="translate(3 4)" d="M5 36 L8 10 L20 22 L30 4 L40 22 L52 10 L55 36 Z" fill="#141414"/>
        <path d="M5 36 L8 10 L20 22 L30 4 L40 22 L52 10 L55 36 Z" fill="#ffe81a"/>
        <circle cx="8" cy="8" r="3.5" fill="#fff"/><circle cx="30" cy="3" r="3.5" fill="#fff"/><circle cx="52" cy="8" r="3.5" fill="#fff"/>
      </g></svg>`;

  // Kolejność wyskakiwania: 3. miejsce, potem 2., na końcu 1. (sekundy).
  const POP = [1.2, 0.7, 0.2];

  function podiumHtml() {
    const ranked = [...S.players].sort((a, b) => b.score - a.score);
    const place = (p) => 1 + S.players.filter((q) => q.score > p.score).length;
    const top = S.walkover ? S.winners.map(player).filter(Boolean).slice(0, 1) : ranked.slice(0, 3);
    // Na podium: 2. miejsce z lewej, 1. w środku, 3. z prawej.
    const order = top.length === 1 ? [0] : top.length === 2 ? [1, 0] : [1, 0, 2];
    return order
      .map((pos) => {
        const p = top[pos];
        const pl = S.walkover ? 1 : place(p);
        const initial = esc([...p.nick.trim()][0]?.toUpperCase() ?? '?');
        return `<div class="slot pos${pos}" style="--d:${POP[pos]}s">
          <div class="champ">${S.winners.includes(p.id) ? CROWN : ''}<div class="token">${initial}</div></div>
          <div class="slot-nick">${esc(p.nick)}${p.id === me ? ' <span class="tag">ty</span>' : ''}</div>
          <div class="slot-score">${p.score} pkt</div>
          <div class="block"><span class="outlined">${pl}</span></div>
        </div>`;
      })
      .join('');
  }

  function confettiHtml() {
    const colors = ['#ffe81a', '#ffe81a', '#ffffff', '#ffffff', '#141414'];
    let html = '';
    for (let i = 0; i < 42; i++) {
      const w = 6 + Math.random() * 6;
      const h = w * (1.4 + Math.random());
      html += `<i style="left:${(Math.random() * 100).toFixed(1)}%;width:${w.toFixed(0)}px;height:${h.toFixed(0)}px;background:${colors[i % colors.length]};
        animation-delay:${(1.2 + Math.random() * 1.8).toFixed(2)}s;animation-duration:${(2.6 + Math.random() * 1.8).toFixed(2)}s;--spin:${Math.random() < 0.5 ? -1 : 1}"></i>`;
    }
    return `<div class="confetti" aria-hidden="true">${html}</div>`;
  }

  function gameoverTitle() {
    const names = S.winners.map(nick).join(' i ');
    const mine = S.winners.includes(me);
    if (S.walkover) {
      return { big: mine ? 'Wygrana walkowerem!' : 'Walkower!', sub: mine ? 'Pozostali gracze wyszli z gry.' : `Wygrywa ${names}, bo pozostali wyszli z gry.` };
    }
    if (S.winners.length > 1) return { big: 'Remis!', sub: `Wygrywają: ${names}` };
    return { big: mine ? 'Wygrywasz!' : `Wygrywa ${names}!`, sub: mine ? 'Gratulacje, nikt nie dał więcej.' : 'Gratulacje dla zwycięzcy!' };
  }

  function statsHtml() {
    const st = S.stats || {};
    const items = [];
    if (st.highestBid) {
      items.push(['Najwyższa wygrana licytacja', `${nick(st.highestBid.playerId)}: stawka ${st.highestBid.amount}`, st.highestBid.topic]);
    }
    if (st.bestRound) items.push(['Najlepsza runda', `${nick(st.bestRound.playerId)}: ${st.bestRound.ok} trafionych`, st.bestRound.topic]);
    if (st.biggestFail) {
      items.push(['Największa wtopa', `${nick(st.biggestFail.playerId)}: stawka ${st.biggestFail.target}, trafione ${st.biggestFail.ok}`, st.biggestFail.topic]);
    }
    if (st.mostGold) items.push(['Najwięcej złotych', `${nick(st.mostGold.playerId)}: ${st.mostGold.count} ${golds(st.mostGold.count)}`, '']);
    if (!items.length) return '';
    return `<h3>Ciekawostki</h3>
      <div class="facts">${items
        .map(([label, value, topic]) => `<div class="fact"><div class="fact-label">${label}</div><div class="fact-value">${value}</div><div class="muted small">${esc(topic)}</div></div>`)
        .join('')}</div>`;
  }

  /** Przebieg gry: każda runda z wynikiem i wszystkimi odpowiedziami (też z przejęcia). */
  function historyHtml() {
    const list = S.history || [];
    if (!list.length) return '';
    const chips = (answers) =>
      answers.length
        ? `<div class="h-answers">${answers
            .map((a) => {
              const shown = a.display && a.display.toLowerCase() !== a.text.toLowerCase() ? ` → ${a.display}` : '';
              return `<span class="h-ans ${a.status} ${a.gold ? 'gold' : ''}" title="${esc(a.status === 'pending' ? 'niesprawdzona: nie zmieniała wyniku' : a.note || '')}">${a.gold ? '✦ ' : ''}${esc(a.text + shown)}</span>`;
            })
            .join('')}</div>`
        : '<div class="muted small">Bez odpowiedzi.</div>';
    const delta = (d) => `<span class="delta ${d >= 0 ? 'pos' : 'neg'}">${d >= 0 ? '+' : '−'}${Math.abs(d)}</span>`;
    const rounds = list
      .map((h) => {
        const steal = h.steal
          ? `<div class="h-line">Przejęcie: ${esc(h.steal.player)} ${h.steal.ok} z ${h.steal.needed} ${delta(h.steal.delta)}</div>${chips(h.steal.answers)}`
          : '';
        return `<div class="h-round">
            <div class="h-head"><span class="muted">${h.tiebreak ? 'Dogrywka' : `${h.no}.`}</span> <b>${esc(h.topic)}</b></div>
            <div class="h-line">${esc(h.answerer)}: ${h.ok} z ${h.target} ${delta(h.delta)}${h.gold ? ` <span class="delta goldd">✦+${h.gold}</span>` : ''}</div>
            ${chips(h.answers)}
            ${steal}
          </div>`;
      })
      .join('');
    return `<details class="card history" ${detailsAttrs('history')}>
        <summary><span class="title">Przebieg gry</span> <span class="muted small">(${list.length} ${list.length === 1 ? 'runda' : list.length % 10 >= 2 && list.length % 10 <= 4 && (list.length % 100 < 12 || list.length % 100 > 14) ? 'rundy' : 'rund'})</span></summary>
        <div class="stack" style="margin-top:10px">${rounds}</div>
      </details>`;
  }

  function gameoverBottom() {
    const host = isHost();
    const enough = S.players.filter((p) => p.connected).length >= 2;
    return `
      <div class="stack">
        <h3>Wyniki</h3>
        ${scoreboard()}
        ${statsHtml()}
        ${historyHtml()}
      </div>
      <div class="dock">
        ${
          host
            ? `<button class="btn primary big" style="width:100%" data-act="start" ${enough ? '' : 'disabled'}>Zagraj jeszcze raz</button>
               <div class="spacer"></div>
               <button class="btn" style="width:100%" data-act="lobby">Wróć do pokoju</button>
               ${enough ? '' : '<p class="muted small center">Do nowej gry potrzeba co najmniej 2 osób w pokoju.</p>'}`
            : `<p class="muted center">Gospodarz zdecyduje, czy gramy dalej…</p>
               <button class="btn" style="width:100%" data-act="leave">Wyjdź do menu</button>`
        }
      </div>`;
  }

  function renderGameover(rebuild) {
    if (!rebuild && document.getElementById('goBottom')) {
      // Nie restartuj animacji podium: odśwież tylko dolną część.
      document.getElementById('goBottom').innerHTML = gameoverBottom();
      return;
    }
    const t = gameoverTitle();
    app.innerHTML = `
      ${topbar()}
      <div class="go-hero">
        ${confettiHtml()}
        <div class="go-title outlined">${t.big}</div>
        <div class="go-sub">${t.sub}</div>
        <div class="podium">${podiumHtml()}</div>
      </div>
      <div id="goBottom" class="go-bottom">${gameoverBottom()}</div>`;
  }

  const LEVELS = ['łatwy temat', 'średni temat', 'trudny temat'];

  /** Temat zjeżdża na sznurku jak zawieszka z aukcji. Ekran budujemy raz, żeby zmiana stanu nie wznawiała animacji. */
  function renderTopic(rebuild) {
    const r = S.round;
    const t = r.topic;
    const bottom = `
      <p class="center">${r.tiebreak ? `Dogrywka dla: ${r.eligible.map(nick).join(', ')}. ` : ''}Zaczyna <b>${nick(r.starterId)}</b></p>
      <div class="spacer"></div>
      ${scoreboard()}`;
    if (!rebuild && document.getElementById('topicBottom')) {
      refreshTopbar();
      document.getElementById('topicBottom').innerHTML = bottom;
      return;
    }
    app.innerHTML = `
      ${topbar()}
      <div class="lot-stage"><div class="lot">
        <svg class="lot-string" width="60" height="96" viewBox="0 0 60 96" aria-hidden="true">
          <path d="M30 -900V80" stroke="#141414" stroke-width="3.5"/><circle cx="30" cy="84" r="8" fill="#74c2f7" stroke="#141414" stroke-width="3.5"/></svg>
        <div class="lot-tag">
          <span class="chip">${esc(t.kategoria)}</span>
          <div class="lot-name ${t.nazwa.length > 28 || t.nazwa.split(/\s+/).some((w) => w.length > 11) ? 'long' : ''}">${esc(t.nazwa)}</div>
          <div class="lot-note">${t.otwarty ? 'temat otwarty, decyduje głosowanie' : LEVELS[t.trudnosc - 1]}</div>
        </div>
      </div></div>
      <div class="lot-ask">Ile z tego wymienisz?</div>
      ${timer()}
      <div class="spacer"></div>
      <div id="topicBottom">${bottom}</div>`;
  }

  function renderBidding() {
    const r = S.round;
    const myTurn = r.turnId === me;
    const min = r.highBid + 1;
    const rows = r.eligible
      .map((id) => {
        const p = player(id);
        if (!p) return '';
        const passed = r.passed.includes(id);
        let val = r.bids[id] ? r.bids[id] : '';
        if (passed) val = 'pas';
        if (r.turnId === id) val = '…';
        return `<div class="player ${r.turnId === id ? 'turn' : ''} ${passed ? 'out' : ''}">
          <span class="dot ${p.connected ? '' : 'off'}"></span>
          <span class="nick">${esc(p.nick)}${playerTags(p)}${id === r.highBidder ? ' <span class="tag lead">prowadzi</span>' : ''}</span>
          <span class="val ${typeof val === 'number' ? 'bubble' : ''}">${val}</span></div>`;
      })
      .join('');

    let dock;
    if (myTurn) {
      const first = r.highBidder === null;
      dock = `
        <p class="center muted small">${first ? 'Zaczynasz: podaj stawkę.' : `Przebij stawkę ${r.highBid} albo spasuj.`}</p>
        <div class="main">
          <button class="btn big" data-act="pass" ${first ? 'disabled' : ''}>Pas</button>
          <button class="btn big primary" data-act="bid" data-v="${min}">${first ? min : '+1 → ' + min}</button>
        </div>
        <div class="extra">${[1, 2, 4, 7]
          .map((k) => `<button class="btn" data-act="bid" data-v="${min + k}">${min + k}</button>`)
          .join('')}</div>
        <p class="center muted small">Stawka ${min} – ${secsFor(min)} s na wymienianie</p>`;
    } else if (!r.eligible.includes(me)) {
      dock = '<p class="center muted">Dogrywka – oglądasz.</p>';
    } else if (r.passed.includes(me)) {
      dock = '<p class="center muted">Pasujesz w tej rundzie.</p>';
    } else if (r.highBidder === me) {
      dock = '<p class="center muted">Prowadzisz. Czekaj, czy ktoś przebije.</p>';
    } else {
      dock = `<p class="center muted">Teraz licytuje ${nick(r.turnId)}…</p>`;
    }

    app.innerHTML = `
      ${topbar()}
      ${topicLine()}
      <div class="stake">
        <div class="burst">${BURST}<div class="num outlined">${r.highBid || '?'}</div></div>
        <div class="who">${r.highBidder ? `${nick(r.highBidder)} · ${secsFor(r.highBid)} s na wymienianie` : 'Nikt jeszcze nie licytował'}</div>
      </div>
      ${timer()}
      <div class="spacer"></div>
      <div class="players">${rows}</div>
      <div class="dock">${dock}</div>`;
  }

  // Młotek w stylu logo: żółty z czarnym obrysem i przesuniętym cieniem.
  const gavelShapes = (fill) => `
    <rect x="16" y="-8" width="100" height="16" rx="8" fill="${fill}"/>
    <rect x="-30" y="-32" width="52" height="64" rx="11" fill="${fill}"/>
    <rect x="-35" y="-26" width="62" height="12" rx="6" fill="${fill}"/>
    <rect x="-35" y="14" width="62" height="12" rx="6" fill="${fill}"/>`;
  const sparkle = (x, y, r) =>
    `<path d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z" fill="#ffe81a" stroke="#141414" stroke-width="3" stroke-linejoin="round"/>`;
  const LOGO_MARK = `
    <svg class="logo-mark" viewBox="0 0 230 150" aria-hidden="true">
      <g stroke="#141414" stroke-width="4" stroke-linecap="round">
        <path d="M17 55L30 60M16 75L30 75M24 93L37 87"/>
      </g>
      <g transform="translate(78 64) rotate(30)">
        <g transform="translate(4 5)" stroke="#141414" stroke-width="4" stroke-linejoin="round">${gavelShapes('#141414')}</g>
        <g stroke="#141414" stroke-width="4" stroke-linejoin="round">${gavelShapes('#ffe81a')}</g>
      </g>
      <g stroke="#141414" stroke-width="4" stroke-linejoin="round">
        <path transform="translate(4 5)" d="M178 12c22 0 36 12 36 27s-14 27-36 27c-5 0-9-1-13-2l-15 11 4-15c-8-5-12-12-12-21 0-15 14-27 36-27z" fill="#141414"/>
        <path d="M178 12c22 0 36 12 36 27s-14 27-36 27c-5 0-9-1-13-2l-15 11 4-15c-8-5-12-12-12-21 0-15 14-27 36-27z" fill="#ffe81a"/>
      </g>
      <text x="178" y="48" text-anchor="middle" font-family="Rubik, system-ui, sans-serif" font-weight="800" font-size="27" fill="#141414">14</text>
      ${sparkle(128, 14, 10)}${sparkle(205, 98, 12)}
    </svg>`;
  const logo = () => `<div class="logo">${LOGO_MARK}<div class="logo-text outlined"><span>Kto Da</span><span>Więcej</span></div></div>`;

  // Gwiazda-„wybuch” za aktualną stawką.
  const BURST = (() => {
    const pts = [];
    for (let i = 0; i < 36; i++) {
      const r = i % 2 ? 70 : 86;
      const a = (Math.PI * i) / 18 - Math.PI / 2;
      pts.push(`${(88 + r * Math.cos(a)).toFixed(1)},${(88 + r * Math.sin(a)).toFixed(1)}`);
    }
    const d = pts.join(' ');
    return `<svg viewBox="0 0 176 176" aria-hidden="true">
      <polygon points="${d}" transform="translate(5 6)" fill="#141414" stroke="#141414" stroke-width="4" stroke-linejoin="round"/>
      <polygon points="${d}" fill="#ffe81a" stroke="#141414" stroke-width="4" stroke-linejoin="round"/></svg>`;
  })();

  // Kreski przy uderzeniu i konfetti po trzecim: punkt trafienia to (70, 131).
  const GAVEL_RAYS = [-168, -150, -128, -52, -30, -12]
    .map((deg) => {
      const c = Math.cos((deg * Math.PI) / 180);
      const q = Math.sin((deg * Math.PI) / 180);
      return `<line x1="${70 + c * 52}" y1="${131 + q * 34}" x2="${70 + c * 78}" y2="${131 + q * 56}"/>`;
    })
    .join('');
  const GAVEL_BITS = [[-105, -70], [-72, -105], [-38, -80], [34, -95], [66, -65], [98, -90]]
    .map(
      ([x, y], i) =>
        `<rect class="gavel-bit" style="--x:${x}px;--y:${y}px" x="${64 + i * 2}" y="124" width="${i % 2 ? 9 : 12}" height="${i % 2 ? 9 : 7}" rx="2" fill="${i % 2 ? '#fff' : '#ffe81a'}" stroke="#141414" stroke-width="2.5"/>`,
    )
    .join('');
  const GAVEL_SHAPE = `<rect x="84" y="93" width="142" height="14" rx="7"/><rect x="50" y="72" width="40" height="56" rx="6"/><rect x="44" y="68" width="52" height="15" rx="6"/><rect x="44" y="117" width="52" height="15" rx="6"/>`;
  const GAVEL_SVG = `
    <svg class="gavel-scene" viewBox="0 -40 240 210" aria-hidden="true">
    <g class="gavel-block" stroke="#141414" stroke-width="3.5" stroke-linejoin="round"><rect x="10" y="150" width="124" height="16" rx="6" fill="#141414"/><rect x="24" y="133" width="92" height="15" rx="5" fill="#fff"/><rect x="8" y="146" width="124" height="15" rx="6" fill="#ffe81a"/></g>
    ${['r1','r2','r3'].map((r) => `<g class="gavel-rays ${r}" stroke="#141414" stroke-width="5" stroke-linecap="round">${GAVEL_RAYS}</g>`).join('')}
    <g class="gavel" stroke="#141414" stroke-width="3.5" stroke-linejoin="round"><g transform="translate(4 -1)" fill="#141414">${GAVEL_SHAPE}</g><g fill="#ffe81a">${GAVEL_SHAPE}<rect x="186" y="93" width="40" height="14" rx="7" fill="#141414"/></g>
      <path d="M59 90v20M96 98h74" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"/></g>
    ${GAVEL_BITS}</svg>`;

  function renderSold() {
    const r = S.round;
    app.innerHTML = `
      ${topbar()}
      ${topicLine()}
      <div class="sold gavel-hit">
        ${GAVEL_SVG}
        <div class="sold-calls">
          <div class="call c1">Po raz pierwszy…</div>
          <div class="call c2">Po raz drugi…</div>
          <div class="sold-done outlined">Sprzedane!</div>
          <div class="sold-who">${r.answererId === me ? `Wymieniasz ${r.target}` : `${nick(r.answererId)} wymienia ${r.target}`}</div>
        </div>
      </div>`;
  }

  // Złota odpowiedź błyska tylko przy pierwszym pokazaniu jako złota (ekrany przerysowują listy).
  const goldShown = new Set();
  function shine(a) {
    if (a.id < 0) return '';
    const key = `${dailyOpen ? `d${D?.date}` : `${S?.code}${S?.roundNo}${S?.phase === 'steal' ? 's' : ''}`}|${a.id}|${a.text}`;
    if (goldShown.has(key)) return '';
    goldShown.add(key);
    return 'shine';
  }

  function answerItem(a, { canChallenge, voting }) {
    const mark = { ok: '✓', rejected: '✗', pending: '?' }[a.status];
    const shown = a.display && a.display.toLowerCase() !== a.text.toLowerCase() ? ` <span class="muted">→ ${esc(a.display)}</span>` : '';
    const notes = [a.gold ? 'złota odpowiedź · +1' : '', a.note, a.challengedBy ? `kwestionuje: ${a.challengedBy}` : '']
      .filter(Boolean)
      .map(esc)
      .join(' · ');
    let right = '';
    if (voting && a.status === 'pending') {
      const votes = Object.entries(S.round.votes[a.id] || {});
      const yes = votes.filter(([, v]) => v).length;
      const mine = (S.round.votes[a.id] || {})[me];
      const voter = S.round.answererId !== me;
      right = `<span class="votes">✓${yes} ✗${votes.length - yes}</span>${
        voter
          ? `<button class="btn small ${mine === true ? 'on' : ''}" data-act="vote" data-id="${a.id}" data-v="1">Zalicz</button>
             <button class="btn small ${mine === false ? 'on' : ''}" data-act="vote" data-id="${a.id}" data-v="0">Odrzuć</button>`
          : ''
      }`;
    } else if (canChallenge && a.status === 'ok') {
      right = `<button class="btn small ghost" data-act="challenge" data-id="${a.id}" title="Zakwestionuj">Kwestionuj</button>`;
    }
    return `<li class="answer ${a.status} ${a.id > lastAnswerId ? 'fresh' : ''} ${a.gold ? `gold ${shine(a)}` : ''}" data-id="${a.id}">
      <span class="mark">${a.gold ? '✦' : mark}</span>
      <span class="body"><span class="text">${esc(a.text)}</span>${shown}${notes ? `<div class="note">${notes}</div>` : ''}</span>
      ${right}</li>`;
  }

  function counts() {
    const a = S.round.answers;
    return { ok: a.filter((x) => x.status === 'ok').length, pending: a.filter((x) => x.status === 'pending').length };
  }

  function counterHtml() {
    const { ok, pending } = counts();
    return `<div class="num outlined">${ok}<span class="target">/${S.round.target}</span></div>
      <div class="sub">${pending ? `+${pending} do sprawdzenia` : ''}</div>`;
  }

  /** Pole odpowiedzi: bez wklejania, wysyłka Enterem, fokus zostaje w polu. */
  function wireAnswerInput(onSubmit) {
    const input = document.getElementById('ainput');
    if (!input) return;
    const block = (e) => {
      e.preventDefault();
      toast('Wklejanie jest wyłączone.');
    };
    input.addEventListener('paste', block);
    input.addEventListener('drop', block);
    input.addEventListener('beforeinput', (e) => {
      if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') block(e);
    });
    document.getElementById('aform').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (v) onSubmit(v);
      input.value = '';
      input.focus();
    });
    input.focus();
  }

  /** Odświeżenie samego paska górnego (pauza) na ekranach budowanych raz na rundę. */
  function refreshTopbar() {
    const bar = app.querySelector('.topbar');
    if (!bar) return;
    app.querySelectorAll('.paused-banner').forEach((el) => el.remove());
    bar.insertAdjacentHTML('afterend', banners());
    const pause = bar.querySelector('[data-act="pause"]');
    if (pause) {
      pause.textContent = S.paused ? '▶' : '❚❚';
      pause.ariaLabel = pause.title = S.paused ? 'Wznów' : 'Pauza';
    }
  }

  const answerForm = () => `<form class="answer-form" id="aform" autocomplete="off">
      <input id="ainput" class="input" maxlength="50" placeholder="Wpisz odpowiedź i Enter" autocomplete="off"
        autocorrect="off" autocapitalize="sentences" spellcheck="false" enterkeyhint="send">
      <button class="btn primary">OK</button>
    </form>
    <div class="spacer"></div>`;

  function renderAnswering(rebuild) {
    const r = S.round;
    const mine = r.answererId === me;
    if (rebuild) {
      lastAnswerId = -1;
      app.innerHTML = `
        ${topbar()}
        ${topicLine()}
        <div class="counter" id="cnt"></div>
        ${timer()}
        <p class="center muted small" id="who"></p>
        ${mine ? answerForm() : ''}
        <ul class="answers" id="alist"></ul>
        ${mine ? '<div class="dock"><button class="btn ghost" style="width:100%" data-act="finish">Kończę wymienianie</button></div>' : ''}`;
      wireAnswerInput((text) => send('answer', { text }));
    } else refreshTopbar();
    const input = document.getElementById('ainput');
    if (input) input.disabled = S.paused;

    document.getElementById('cnt').innerHTML = counterHtml();
    const p = player(r.answererId);
    document.getElementById('who').innerHTML = mine
      ? ''
      : `Wymienia <b>${nick(r.answererId)}</b>${p?.away ? ' <span class="tag away">⇱ poza kartą</span>' : ''}${
          r.awayCount ? ` <span class="tag away">wychodził(a) z karty ×${r.awayCount}</span>` : ''
        }`;
    document.getElementById('alist').innerHTML = [...r.answers]
      .reverse()
      .map((a) => answerItem(a, { canChallenge: !mine, voting: false }))
      .join('');
    lastAnswerId = r.answers.length - 1;
  }

  // ---------- przejęcie po wtopie ----------

  function stealSecs(needed) {
    const t = S.stealTimes;
    return Math.min(t.maxSecs, t.baseSecs + S.settings.times.answerPerItem * needed);
  }

  function renderStealIntro() {
    const r = S.round;
    const st = r.steal;
    const mine = st.playerId === me;
    app.innerHTML = `
      ${topbar()}
      ${topicLine()}
      <div class="sold steal-intro">
        <div class="steal-title outlined">Przejęcie!</div>
        <div class="steal-who">${mine ? '<b>Masz szansę!</b>' : `<b>${nick(st.playerId)}</b> ma szansę`}</div>
        <div class="muted">brakuje ${st.needed} do stawki ${r.target} · ${stealSecs(st.needed)} s</div>
      </div>`;
  }

  function renderSteal(rebuild) {
    const r = S.round;
    const st = r.steal;
    const mine = st.playerId === me;
    if (rebuild) {
      lastAnswerId = -1;
      app.innerHTML = `
        ${topbar()}
        ${topicLine()}
        <div class="counter" id="cnt"></div>
        ${timer()}
        <p class="center muted small" id="who"></p>
        ${mine ? answerForm() : ''}
        <ul class="answers" id="alist"></ul>
        <div class="spacer"></div>
        <details class="card"><summary>Wcześniej zaliczone · ${nick(r.answererId)} (${r.answers.filter((a) => a.status === 'ok').length})</summary>
          <div class="spacer"></div><ul class="answers" id="prevlist"></ul></details>
        ${mine ? '<div class="dock"><button class="btn ghost" style="width:100%" data-act="finish">Kończę</button></div>' : ''}`;
      document.getElementById('prevlist').innerHTML = r.answers
        .filter((a) => a.status === 'ok')
        .map((a) => answerItem({ ...a, id: -2 }, { canChallenge: false, voting: false }))
        .join('');
      wireAnswerInput((text) => send('answer', { text }));
    } else refreshTopbar();
    const input = document.getElementById('ainput');
    if (input) input.disabled = S.paused;

    const got = st.answers.filter((a) => a.status === 'ok').length;
    document.getElementById('cnt').innerHTML = `<div class="num outlined">${got}<span class="target">/${st.needed}</span></div>
      <div class="sub">Przejęcie · brakujące do stawki ${r.target}</div>`;
    const p = player(st.playerId);
    document.getElementById('who').innerHTML = mine
      ? 'Dopisz brakujące pozycje. Liczą się tylko odpowiedzi z listy.'
      : `Przejmuje <b>${nick(st.playerId)}</b>${p?.away ? ' <span class="tag away">⇱ poza kartą</span>' : ''}${
          st.awayCount ? ` <span class="tag away">wychodził(a) z karty ×${st.awayCount}</span>` : ''
        }`;
    document.getElementById('alist').innerHTML = [...st.answers]
      .reverse()
      .map((a) => answerItem(a, { canChallenge: false, voting: false }))
      .join('');
    lastAnswerId = st.answers.length - 1;
  }

  function renderVoting() {
    const r = S.round;
    const mine = r.answererId === me;
    const pending = r.answers.filter((a) => a.status === 'pending');
    const ok = r.answers.filter((a) => a.status === 'ok');
    const voters = S.players.filter((p) => p.connected && p.id !== r.answererId);
    const doneCount = voters.filter(
      (p) => r.votingDone.includes(p.id) || (pending.length && pending.every((a) => (r.votes[a.id] || {})[p.id] !== undefined)),
    ).length;
    const iAmDone = r.votingDone.includes(me);

    app.innerHTML = `
      ${topbar()}
      ${topicLine()}
      <div class="counter">${counterHtml()}</div>
      ${timer()}
      <div class="spacer"></div>
      ${
        pending.length
          ? `<h3>Do sprawdzenia</h3><div class="spacer"></div>
             <ul class="answers">${pending.map((a) => answerItem(a, { canChallenge: false, voting: true })).join('')}</ul>
             <div class="spacer"></div>`
          : `<p class="muted center">${mine ? 'Pozostali mają chwilę, żeby zakwestionować odpowiedź.' : 'Ostatnia chwila, żeby zakwestionować odpowiedź.'}</p>`
      }
      <h3>Zaliczone</h3><div class="spacer"></div>
      <ul class="answers">${ok.map((a) => answerItem(a, { canChallenge: !mine, voting: true })).join('') || '<li class="muted">Brak</li>'}</ul>
      <div class="dock">
        ${
          mine
            ? `<p class="center muted">Pozostali gracze sprawdzają odpowiedzi (${doneCount}/${voters.length})…</p>`
            : `<button class="btn big ${iAmDone ? '' : 'primary'}" style="width:100%" data-act="votingDone" ${iAmDone ? 'disabled' : ''}>
                 ${iAmDone ? `Czekamy na innych (${doneCount}/${voters.length})` : 'Gotowe'}</button>`
        }
      </div>`;
  }

  function renderResult() {
    const r = S.round;
    const res = r.result;
    const who = nick(res.answererId);
    // Domyślny powód porażki („za mało zaliczonych”) wynika z liczb, więc pokazujemy tylko inne (np. wyjście z karty).
    const reason = !res.success && res.reason && res.reason !== 'za mało zaliczonych odpowiedzi' ? res.reason : '';
    const second = res.steal
      ? `<div class="v-sub">Przejęcie: ${nick(res.steal.playerId)} ${res.steal.ok} z ${res.steal.needed}${res.steal.success ? ' – udane!' : ''}</div>`
      : res.secondId
        ? `<div class="v-sub">+1 dla ${nick(res.secondId)} za drugą stawkę</div>`
        : '';
    const answers = (list, title) =>
      list.length
        ? `<div class="spacer"></div><details class="card"><summary>${title} (${list.length})</summary><div class="spacer"></div>
             <ul class="answers">${list.map((a) => answerItem({ ...a, id: -2 }, { canChallenge: false, voting: false })).join('')}</ul>
           </details>`
        : '';
    const rest = (res.unnamed ?? res.missed.length) - res.missed.length;
    app.innerHTML = `
      ${topbar()}
      ${topicLine()}
      <div class="verdict ${res.success ? 'win' : 'lose'}">
        <div class="big">${res.success ? 'Udało się!' : 'Nie udało się'}</div>
        <div class="v-sub">${who} zalicza ${res.ok} z ${res.target}</div>
        ${reason ? `<div class="v-sub small">${esc(reason)}</div>` : ''}
        ${second}
      </div>
      ${scoreboard(res.deltas, res.gold)}
      ${
        res.missed.length
          ? `<div class="spacer"></div><div class="card stack"><div class="muted small">Nie padło m.in.</div>
             <div class="missed">${res.missed.map((m) => `<span>${esc(m)}</span>`).join('')}${
               rest > 0 ? `<span class="more-count">i jeszcze ${rest}</span>` : ''
             }</div></div>`
          : ''
      }
      ${answers(r.answers, 'Odpowiedzi w tej rundzie')}
      ${answers(r.steal?.answers ?? [], 'Odpowiedzi przy przejęciu')}
      <div class="dock">
        ${timer()}
        ${isHost() ? '<div class="spacer"></div><button class="btn big primary" style="width:100%" data-act="next">Dalej</button>' : ''}
      </div>`;
  }

  function render() {
    if (dailyOpen) {
      if (D) renderDaily();
      tick();
      return;
    }
    if (!S || !me) return renderHome();
    const key = `${S.phase}|${S.round?.no ?? ''}|${S.round?.tiebreak ? 't' : ''}|${S.round?.answererId ?? ''}|${S.round?.steal?.stage ?? ''}`;
    const rebuild = key !== view;
    view = key;
    switch (S.phase) {
      case 'lobby':
        if (dragging) break; // nie zrywaj przeciągania suwaka
        renderLobby();
        break;
      case 'gameover':
        renderGameover(rebuild);
        break;
      case 'topic':
        renderTopic(rebuild);
        break;
      case 'bidding':
        renderBidding();
        break;
      case 'sold':
        if (rebuild) renderSold(); // nie restartuj animacji przy każdej zmianie stanu
        break;
      case 'answering':
        renderAnswering(rebuild);
        break;
      case 'voting':
        renderVoting();
        break;
      case 'steal':
        if (S.round.steal.stage === 'intro') {
          if (rebuild) renderStealIntro(); // nie restartuj animacji
        } else renderSteal(rebuild);
        break;
      case 'result':
        renderResult();
        break;
    }
    tick();
  }

  // ---------- wyzwanie dnia ----------

  const todayWarsaw = () =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

  /** 1 trafienie, 2–4 trafienia, 5+ trafień (12–14 też „trafień”). */
  function golds(n) {
    if (n === 1) return 'złota';
    const d = n % 10;
    const dd = n % 100;
    return d >= 2 && d <= 4 && !(dd >= 12 && dd <= 14) ? 'złote' : 'złotych';
  }

  function hits(n) {
    if (n === 1) return 'trafienie';
    const d = n % 10;
    const dd = n % 100;
    return d >= 2 && d <= 4 && !(dd >= 12 && dd <= 14) ? 'trafienia' : 'trafień';
  }

  function untilNext(ms) {
    if (ms <= 0) return 'Nowe wyzwanie już czeka – odśwież stronę.';
    const min = Math.ceil(ms / 60000);
    const h = Math.floor(min / 60);
    return `Następne wyzwanie za ${h ? `${h} h ` : ''}${min % 60} min`;
  }

  function loadDaily() {
    try {
      return JSON.parse(localStorage.getItem('lic.dailyResult') || 'null');
    } catch {
      return null;
    }
  }

  function openDaily() {
    dailyOpen = true;
    sessionStorage.setItem('lic.daily', '1');
    socket.emit('daily:join', { token: dailyToken }, (res) => {
      if (res?.error) {
        toast(res.error);
        return closeDaily();
      }
      applyDaily(res.state);
    });
  }

  function closeDaily() {
    dailyOpen = false;
    D = null;
    sessionStorage.removeItem('lic.daily');
    view = '';
    render();
  }

  function applyDaily(state) {
    const prev = D;
    D = state;
    offset = state.now - Date.now();
    if (state.stage === 'done') {
      localStorage.setItem(
        'lic.dailyResult',
        JSON.stringify({
          date: state.date,
          number: state.number,
          topic: state.topic.nazwa,
          ok: state.ok,
          gold: state.gold,
          listSize: state.listSize,
          missed: state.missed,
        }),
      );
    }
    if (prev && window.Sfx) {
      if (prev.stage === 'playing' && state.stage === 'done') window.Sfx.play(state.ok ? 'win' : 'lose');
      const was = new Set(prev.answers.map((a) => a.id));
      const fresh = state.answers.filter((a) => !was.has(a.id));
      if (fresh.length) window.Sfx.play(fresh.some((a) => a.gold) ? 'gold' : fresh.some((a) => a.status === 'rejected') ? 'rejected' : 'ok');
    }
    render();
  }

  socket.on('daily:state', (state) => dailyOpen && applyDaily(state));

  function dailyBar(back) {
    return `<div class="topbar">
        <span class="code">#${D.number}</span>
        <span class="muted">Wyzwanie dnia</span>
        <span class="grow"></span>
        ${gearBtn()}
        ${back ? '<button class="btn small ghost" data-act="dailyBack">Wróć</button>' : ''}
      </div>`;
  }

  function renderDaily() {
    const saved = loadDaily();
    // Wynik z serwera albo (np. po restarcie serwera) zapamiętany w przeglądarce: druga próba się nie zaczyna.
    const res = D.stage === 'done' ? loadDaily() : D.stage === 'ready' && saved?.date === D.date ? saved : null;
    if (res) {
      if (view !== 'daily-done') renderDailyResult(res);
      return;
    }
    if (D.stage === 'ready') return renderDailyReady();
    renderDailyPlaying();
  }

  function renderDailyReady() {
    if (view === 'daily-ready') return;
    view = 'daily-ready';
    app.innerHTML = `
      ${dailyBar(true)}
      <div class="stack">
        <div class="center"><div class="go-title outlined">Wyzwanie dnia</div></div>
        <div class="card stack">
          <ol class="daily-rules">
            <li>Jeden temat dla wszystkich, codziennie nowy.</li>
            <li>Masz 60 sekund, żeby wymienić jak najwięcej.</li>
            <li>Temat poznasz dopiero po kliknięciu „Start”.</li>
            <li>Liczą się tylko odpowiedzi z listy. Jedna próba dziennie.</li>
          </ol>
        </div>
      </div>
      <div class="dock"><button class="btn primary big" style="width:100%" data-act="dailyStart">Start</button></div>`;
  }

  function renderDailyPlaying() {
    if (view !== 'daily-play') {
      view = 'daily-play';
      lastAnswerId = -1;
      app.innerHTML = `
        ${dailyBar(false)}
        <div class="topic-line"><span class="chip">${esc(D.topic.kategoria)}</span><span class="name">${esc(D.topic.nazwa)}</span></div>
        <div class="counter" id="cnt"></div>
        ${timer()}
        <div class="spacer"></div>
        ${answerForm()}
        <ul class="answers" id="alist"></ul>`;
      wireAnswerInput((text) => socket.emit('daily:act', { type: 'answer', text }, (r) => r?.error && toast(r.error)));
    }
    document.getElementById('cnt').innerHTML = `<div class="num outlined">${D.ok}</div><div class="sub">${hits(D.ok)}${
      D.gold ? ` · <span class="gold-count">✦ ${D.gold} ${golds(D.gold)}</span>` : ''
    }</div>`;
    document.getElementById('alist').innerHTML = [...D.answers]
      .reverse()
      .map((a) => answerItem(a, { canChallenge: false, voting: false }))
      .join('');
    lastAnswerId = D.answers.length - 1;
  }

  function dailyShareText(res) {
    const gold = res.gold ? `, ${res.gold} ${golds(res.gold)}` : '';
    return `Kto da więcej #${res.number} · ${res.topic} · ${res.ok} ${hits(res.ok)}${gold} 🔨 ${location.origin}`;
  }

  function renderDailyResult(res) {
    view = 'daily-done';
    app.innerHTML = `
      ${dailyBar(true)}
      <div class="stack center">
        <div class="go-title outlined">Wyzwanie #${res.number}</div>
        <div class="topic-line daily-topic"><span class="name">${esc(res.topic)}</span></div>
        <div class="counter"><div class="num outlined">${res.ok}</div><div class="sub">${hits(res.ok)}${res.gold ? ` · <span class="gold-count">✦ ${res.gold} ${golds(res.gold)}</span>` : ''} · na liście: ${res.listSize}</div></div>
        ${
          res.missed?.length
            ? `<div class="card stack" style="text-align:left"><div class="muted small">Nie padło m.in.:</div>
                 <div class="missed">${res.missed.map((m) => `<span>${esc(m)}</span>`).join('')}</div></div>`
            : ''
        }
        <p class="muted small" data-next></p>
      </div>
      <div class="dock">
        <button class="btn primary big" style="width:100%" data-act="dailyShare">Udostępnij</button>
        <div class="spacer"></div>
        <button class="btn" style="width:100%" data-act="dailyBack">Wróć do menu</button>
      </div>`;
  }

  async function shareDaily() {
    const res = loadDaily();
    if (!res) return;
    const text = dailyShareText(res);
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (e) {
        if (e?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast('Wynik skopiowany do schowka.');
    } catch {
      prompt('Skopiuj wynik:', text);
    }
  }

  // ---------- odliczanie ----------

  function tick() {
    const now = Date.now() + offset;
    let src = S;
    let ticking = false;
    let paused = false;
    if (dailyOpen) {
      if (!D) return;
      src = D;
      const next = document.querySelector('[data-next]');
      if (next) next.textContent = untilNext(D.nextAt - now);
      ticking = D.stage === 'playing';
    } else {
      const alone = document.querySelector('[data-alone]');
      if (alone && S?.aloneDeadline) alone.textContent = `${Math.max(0, Math.ceil((S.aloneDeadline - now) / 1000))} s`;
      if (!S) return;
      paused = S.paused;
      // Tykanie w ostatnich 3 s: przy wymienianiu, przejęciu i przy twojej decyzji w licytacji.
      ticking =
        S.phase === 'answering' || (S.phase === 'steal' && S.round?.steal?.stage === 'answering') || (S.phase === 'bidding' && S.round?.turnId === me);
    }
    const el = document.querySelector('[data-timer]');
    if (!el) return;
    const total = src.timerTotal || 1;
    const rem = paused ? S.remaining ?? 0 : src.deadline ? src.deadline - now : 0;
    const clamped = Math.max(0, rem);
    el.querySelector('.fill').style.width = `${Math.min(100, (clamped / total) * 100)}%`;
    el.querySelector('.secs').textContent = `${Math.ceil(clamped / 1000)} s`;
    el.classList.toggle('low', clamped <= 3000 && src.phase !== 'result');
    const sec = Math.ceil(clamped / 1000);
    const key = `${src.deadline}|${sec}`;
    if (ticking && !paused && sec >= 1 && sec <= 3 && key !== tick.last) window.Sfx?.play('tick');
    tick.last = key;
  }
  setInterval(tick, 150);

  // ---------- skróty klawiszowe (komputer) ----------

  document.addEventListener('keydown', (e) => {
    if (!S || S.phase !== 'bidding' || S.round?.turnId !== me || S.paused) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.target.closest?.('input, textarea, select, #prefs') || document.getElementById('prefs')?.classList.contains('open')) return;
    let btn = null;
    if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'Enter') btn = app.querySelector('.dock .main [data-act="bid"]');
    else if (e.key === 'p' || e.key === 'P' || e.key === 'ArrowDown') btn = app.querySelector('.dock [data-act="pass"]');
    if (!btn || btn.disabled) return;
    e.preventDefault();
    btn.click();
  });

  // ---------- kliknięcia ----------

  app.addEventListener('click', (e) => {
    // Ustawienia gry zwija tylko napis ze strzałką, nie chipy ani puste miejsce obok (detail 0 = klawiatura).
    if (e.detail && e.target.closest('.settings > summary') && !e.target.closest('.title')) e.preventDefault();
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const v = b.dataset.v;
    switch (b.dataset.act) {
      case 'create': {
        const n = readNick();
        if (n) createRoom(n);
        break;
      }
      case 'join': {
        const n = readNick();
        const code = (document.getElementById('code')?.value || '').trim().toUpperCase();
        if (!n) break;
        if (code.length !== 4) {
          showHomeError('Kod pokoju ma 4 litery.');
          break;
        }
        joinRoom(code, n);
        break;
      }
      case 'leave':
        leaveRoom();
        break;
      case 'prefs':
        window.Sfx?.openPrefs();
        break;
      case 'daily':
        openDaily();
        break;
      case 'dailyBack':
        closeDaily();
        break;
      case 'dailyStart':
        socket.emit('daily:act', { type: 'start' }, (r) => r?.error && toast(r.error));
        break;
      case 'dailyShare':
        shareDaily();
        break;
      case 'copy': {
        const input = document.getElementById('link');
        const done = () => toast('Link skopiowany.');
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(input.value).then(done, () => input.select());
        else {
          input.select();
          document.execCommand('copy');
          done();
        }
        break;
      }
      case 'preset':
        if (v !== S.settings.preset) send('settings', { settings: { preset: v } });
        break;
      case 'length':
        send('settings', { settings: v === 'pts' ? { endMode: 'points' } : { endMode: 'rounds', roundsPerPlayer: Number(v) } });
        break;
      case 'diff': {
        const set = new Set(S.settings.difficulty);
        const d = Number(v);
        set.has(d) ? set.delete(d) : set.add(d);
        send('settings', { settings: { difficulty: [...set] } });
        break;
      }
      case 'topicSource':
        send('settings', { settings: { topicSource: v } });
        break;
      case 'removeTopic':
        send('removeTopic', { name: v });
        break;
      case 'cat': {
        const set = new Set(S.settings.categories);
        set.has(v) ? set.delete(v) : set.add(v);
        send('settings', { settings: { categories: [...set] } });
        break;
      }
      case 'start':
        send('start');
        break;
      case 'pause':
        send('pause', { paused: !S.paused });
        break;
      case 'bid':
        send('bid', { amount: Number(v) });
        break;
      case 'pass':
        send('pass');
        break;
      case 'finish': {
        if (S.phase === 'steal') {
          const st = S.round.steal;
          const got = st.answers.filter((a) => a.status === 'ok').length;
          if (got < st.needed && !confirm('Brakuje ci jeszcze odpowiedzi. Na pewno kończysz?')) break;
          send('finish');
          break;
        }
        const { ok, pending } = counts();
        if (ok + pending < S.round.target && !confirm('Masz mniej odpowiedzi niż stawka. Na pewno kończysz?')) break;
        send('finish');
        break;
      }
      case 'challenge':
        send('challenge', { answerId: Number(b.dataset.id) });
        break;
      case 'vote':
        send('vote', { answerId: Number(b.dataset.id), accept: v === '1' });
        break;
      case 'votingDone':
        send('votingDone');
        break;
      case 'next':
        send('next');
        break;
      case 'lobby':
        send('lobby');
        break;
    }
  });

  app.addEventListener('change', (e) => {
    if (e.target.id === 'awayLoses') send('settings', { settings: { awayLoses: e.target.checked } });
    if (e.target.id === 'steal') send('settings', { settings: { steal: e.target.checked } });
    if (e.target.id === 'golden') send('settings', { settings: { golden: e.target.checked } });
    if (e.target.id === 'openTopics') send('settings', { settings: { openTopics: e.target.checked } });
    if (e.target.dataset.time) {
      dragging = false;
      send('settings', { settings: { times: { [e.target.dataset.time]: Number(e.target.value) } } });
    }
  });

  // Suwak: podgląd wartości na żywo, wysyłka dopiero po puszczeniu (zdarzenie change).
  app.addEventListener('pointerdown', (e) => {
    if (e.target.dataset?.time) dragging = true;
  });
  document.addEventListener('pointerup', () => {
    if (dragging) setTimeout(() => (dragging = false), 300);
  });
  // Własny temat: szkic przetrwa przerysowanie lobby, wysyłka Enterem albo „Dodaj”.
  app.addEventListener('submit', (e) => {
    if (e.target.id !== 'topicForm') return;
    e.preventDefault();
    const name = topicDraft.trim();
    if (!name) return;
    socket.emit('act', { type: 'addTopic', name }, (res) => {
      if (res?.error) return toast(res.error);
      topicDraft = '';
      const input = document.getElementById('customTopic');
      if (input) input.value = '';
    });
  });

  app.addEventListener('input', (e) => {
    if (e.target.id === 'customTopic') topicDraft = e.target.value;
    const key = e.target.dataset?.time;
    if (!key) return;
    const v = Number(e.target.value);
    app.querySelector(`[data-out="${key}"]`).textContent = `${v} s`;
    if (key === 'answerPerItem') app.querySelector('[data-hint="answerPerItem"]').textContent = answerExample(v);
  });

  // <details> nie wysyła toggle w górę drzewa, więc łapiemy je w fazie capture.
  app.addEventListener(
    'toggle',
    (e) => {
      const key = e.target.dataset?.key;
      if (key) e.target.open ? openDetails.add(key) : openDetails.delete(key);
    },
    true,
  );

  app.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.target.id === 'code' || e.target.id === 'nick') && view === 'home') {
      e.preventDefault();
      app.querySelector(urlCode || e.target.id === 'code' ? '[data-act="join"]' : '[data-act="create"]')?.click();
    }
  });

  render();
})();
