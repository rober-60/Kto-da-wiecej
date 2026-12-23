// Osobiste ustawienia gracza (dźwięk, głośność, wibracje) i dźwięki gry.
// Dźwięki są generowane w przeglądarce (Web Audio), bez plików do pobrania.
(() => {
  'use strict';

  const KEY = 'lic.prefs';
  const prefs = { sound: true, volume: 0.7, vibrate: true };
  try {
    Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) || '{}'));
  } catch {
    /* uszkodzony zapis: zostają domyślne */
  }
  const save = () => localStorage.setItem(KEY, JSON.stringify(prefs));
  const canVibrate = typeof navigator.vibrate === 'function';

  // ---------- silnik dźwięku ----------

  let ctx = null;
  let master = null;
  let noiseBuf = null;

  // Przeglądarki pozwalają włączyć dźwięk dopiero po geście gracza.
  function unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = prefs.volume;
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
  }
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) document.addEventListener(ev, unlock, { capture: true, passive: true });

  const ready = () => prefs.sound && prefs.volume > 0 && ctx && ctx.state === 'running';

  function tone(freq, dur, { type = 'sine', vol = 0.5, at = 0, slide = null, attack = 0.005 } = {}) {
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function noise(dur, { vol = 0.4, at = 0, freq = 1500, filter = 'lowpass' } = {}) {
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  const SOUNDS = {
    // stuknięcie przy podbiciu stawki
    bid: () => {
      tone(520, 0.08, { type: 'triangle', vol: 0.5, slide: 360 });
      noise(0.04, { vol: 0.25, freq: 2500, filter: 'bandpass' });
    },
    pass: () => tone(240, 0.12, { type: 'sine', vol: 0.3, slide: 180 }),
    // twoja kolej w licytacji
    turn: () => {
      tone(660, 0.12, { vol: 0.4 });
      tone(990, 0.2, { vol: 0.4, at: 0.11 });
    },
    // nowy temat
    topic: () => {
      tone(440, 0.18, { type: 'triangle', vol: 0.3, slide: 660 });
      tone(880, 0.12, { vol: 0.15, at: 0.12 });
    },
    // uderzenie młotka; ostatnie mocniejsze
    gavel: (final = false) => {
      noise(0.07, { vol: 0.9, freq: 900 });
      tone(150, final ? 0.35 : 0.2, { vol: final ? 1 : 0.8, slide: 60 });
      if (final) tone(95, 0.4, { type: 'triangle', vol: 0.5, slide: 50 });
    },
    // zapowiedź przejęcia: szybki „zryw” w górę i akcent
    steal: () => {
      noise(0.12, { vol: 0.35, freq: 1800, filter: 'bandpass' });
      tone(330, 0.16, { type: 'square', vol: 0.18, slide: 660 });
      tone(660, 0.12, { type: 'triangle', vol: 0.35, at: 0.16 });
      tone(880, 0.26, { type: 'triangle', vol: 0.4, at: 0.26 });
    },
    sold: () => {
      tone(784, 0.14, { type: 'triangle', vol: 0.35 });
      tone(1046, 0.3, { type: 'triangle', vol: 0.35, at: 0.1 });
    },
    tick: () => tone(1250, 0.035, { type: 'square', vol: 0.12 }),
    ok: () => {
      tone(880, 0.1, { vol: 0.4 });
      tone(1320, 0.18, { vol: 0.4, at: 0.07 });
    },
    gold: () => {
      // Złota odpowiedź: błyszczące arpeggio ponad zwykłym „ok”.
      [1046, 1318, 1568, 2093].forEach((f, i) => tone(f, 0.12, { type: 'triangle', vol: 0.32, at: i * 0.055 }));
      tone(2637, 0.3, { type: 'sine', vol: 0.18, at: 0.22 });
      noise(0.18, { vol: 0.12, freq: 6000, filter: 'highpass', at: 0.2 });
    },
    pending: () => tone(600, 0.08, { vol: 0.25 }),
    rejected: () => {
      tone(150, 0.22, { type: 'sawtooth', vol: 0.18 });
      tone(157, 0.22, { type: 'sawtooth', vol: 0.18 });
    },
    win: () => {
      [523, 659, 784].forEach((f, i) => tone(f, 0.16, { type: 'triangle', vol: 0.4, at: i * 0.09 }));
      tone(1046, 0.35, { type: 'triangle', vol: 0.45, at: 0.27 });
    },
    lose: () => {
      tone(392, 0.25, { type: 'triangle', vol: 0.4, slide: 349 });
      tone(330, 0.45, { type: 'triangle', vol: 0.4, at: 0.25, slide: 262 });
    },
    fanfare: () => {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.14, { type: 'triangle', vol: 0.4, at: i * 0.11 }));
      tone(784, 0.14, { type: 'triangle', vol: 0.4, at: 0.55 });
      tone(1046, 0.6, { type: 'triangle', vol: 0.5, at: 0.68 });
      tone(1318, 0.6, { vol: 0.2, at: 0.68 });
    },
  };

  function play(name, ...args) {
    if (!ready() || !SOUNDS[name]) return;
    try {
      SOUNDS[name](...args);
    } catch {
      /* dźwięk nigdy nie może zepsuć gry */
    }
  }

  function vibrate(pattern) {
    if (prefs.vibrate && canVibrate) navigator.vibrate(pattern);
  }

  // ---------- panel ustawień ----------

  const GEAR =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';

  let panel = null;

  function openPrefs() {
    unlock();
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'prefs';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-label', 'Ustawienia');
      document.body.appendChild(panel);
      panel.addEventListener('click', (e) => {
        if (e.target === panel || e.target.closest('[data-close]')) closePrefs();
        if (e.target.closest('[data-test]')) play('ok');
      });
      panel.addEventListener('input', (e) => {
        if (e.target.id === 'pVolume') {
          prefs.volume = Number(e.target.value) / 100;
          if (master) master.gain.value = prefs.volume;
          panel.querySelector('#pVolumeOut').textContent = `${e.target.value}%`;
        }
      });
      panel.addEventListener('change', (e) => {
        const t = e.target;
        if (t.id === 'pSound') prefs.sound = t.checked;
        if (t.id === 'pVibrate') {
          prefs.vibrate = t.checked;
          if (t.checked) vibrate(80);
        }
        if (t.id === 'pVolume') play('ok');
        save();
        panel.querySelector('#pVolume').disabled = !prefs.sound;
      });
      document.addEventListener('keydown', (e) => e.key === 'Escape' && panel.classList.contains('open') && closePrefs());
    }
    const vol = Math.round(prefs.volume * 100);
    panel.innerHTML = `
      <div class="card prefs-card">
        <div class="row"><h3 class="grow">Ustawienia</h3>
          <button class="btn small ghost" data-close aria-label="Zamknij">✕</button></div>
        <label class="opt"><input type="checkbox" id="pSound" ${prefs.sound ? 'checked' : ''}><span class="opt-text"><b>Dźwięki</b></span></label>
        <div class="slider">
          <div class="row"><span class="grow">Głośność</span><b class="val" id="pVolumeOut">${vol}%</b></div>
          <input class="range" type="range" id="pVolume" aria-label="Głośność" min="0" max="100" step="1" value="${vol}" style="--p:${vol}%" ${prefs.sound ? '' : 'disabled'}>
        </div>
        <button class="btn small" data-test>Zagraj dźwięk próbny</button>
        <div class="group">${
          canVibrate
            ? `<label class="opt"><input type="checkbox" id="pVibrate" ${prefs.vibrate ? 'checked' : ''}>
                 <span class="opt-text"><b>Wibracje</b><span class="muted small">Na przykład gdy przychodzi twoja kolej.</span></span></label>`
            : '<span class="muted small">Ta przeglądarka nie obsługuje wibracji.</span>'
        }</div>
        <div class="kbd-hint group">
          <div class="opt-group">Klawisze w licytacji</div>
          <div class="keys">
            <span><kbd>Spacja</kbd> <kbd>↑</kbd> <kbd>Enter</kbd></span><span>najniższa możliwa stawka</span>
            <span><kbd>P</kbd> <kbd>↓</kbd></span><span>pas</span>
          </div>
        </div>
        <p class="muted small">Ustawienia są zapisane na tym urządzeniu.</p>
        <button class="btn primary" data-close>Gotowe</button>
      </div>`;
    panel.classList.add('open');
    panel.querySelector('[data-close]').focus();
  }

  function closePrefs() {
    panel?.classList.remove('open');
  }

  window.Sfx = { play, vibrate, openPrefs, GEAR };
})();
