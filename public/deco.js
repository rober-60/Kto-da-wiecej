// Ozdoby po bokach ekranu (tabliczki licytacyjne, młotki, dymki) w stylu logo.
// Widoczne tylko na szerokich ekranach (patrz .deco w style.css); na telefonie ukryte.
(() => {
  'use strict';

  const INK = '#141414';
  const YEL = '#ffe81a';
  const SW = 'stroke="#141414" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"';

  // Kształt rysowany dwa razy: czarny cień przesunięty o (5,6) i żółty wierzch.
  const sticker = (shapes, extra = '') =>
    `<g transform="translate(5 6)" ${SW}>${shapes(INK)}</g><g ${SW}>${shapes(YEL)}</g>${extra}`;

  const text = (x, y, t, size) =>
    `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-family="Rubik, system-ui, sans-serif" font-weight="900" font-size="${size}" fill="${INK}">${t}</text>`;

  const paddle = (label) =>
    sticker(
      (f) => `<rect x="-9" y="30" width="18" height="78" rx="9" fill="${f}"/><rect x="-38" y="-40" width="76" height="76" rx="12" fill="${f}"/>`,
      `<rect x="-29" y="-31" width="58" height="58" rx="7" fill="none" stroke="${INK}" stroke-width="3"/>${label ? text(0, -2, label, 38) : ''}`,
    );

  const gavel = () =>
    sticker(
      (f) => `<rect x="10" y="-8" width="104" height="16" rx="8" fill="${f}"/>
        <rect x="-30" y="-32" width="52" height="64" rx="11" fill="${f}"/>
        <rect x="-35" y="-26" width="62" height="12" rx="6" fill="${f}"/>
        <rect x="-35" y="14" width="62" height="12" rx="6" fill="${f}"/>`,
    );

  const bubble = (label) =>
    sticker(
      (f) => `<path d="M0 -30c24 0 40 13 40 30s-16 30-40 30c-5 0-10-1-14-2l-18 12 5-17c-8-6-13-14-13-23 0-17 16-30 40-30z" fill="${f}"/>`,
      label ? text(0, 0, label, 26) : '',
    );

  const burst = (label) => {
    const pts = [];
    for (let i = 0; i < 24; i++) {
      const r = i % 2 ? 30 : 42;
      const a = (Math.PI * i) / 12;
      pts.push(`${(r * Math.cos(a)).toFixed(1)},${(r * Math.sin(a)).toFixed(1)}`);
    }
    return sticker((f) => `<polygon points="${pts.join(' ')}" fill="${f}"/>`, text(0, 1, label, 30));
  };

  const coin = () => sticker((f) => `<ellipse cx="0" cy="0" rx="20" ry="13" fill="${f}"/>`, `<path d="M-12 -2q12 -7 24 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`);

  const sparkle = (r) =>
    `<path d="M0 ${-r}Q0 0 ${r} 0Q0 0 0 ${r}Q0 0 ${-r} 0Q0 0 0 ${-r}Z" fill="${YEL}" ${SW.replace('4', '3')}/>`;

  // [x, y, obrót, skala, kształt]
  const LEFT = [
    [95, 120, -14, 1, paddle('1')],
    [190, 250, 0, 1, bubble('?')],
    [70, 330, 0, 1, sparkle(11)],
    [130, 430, 24, 0.9, gavel()],
    [200, 560, 0, 1, coin()],
    [80, 640, 10, 1, paddle('7')],
    [190, 730, 0, 1, sparkle(9)],
    [60, 820, 0, 0.9, bubble('5')],
  ];
  const RIGHT = [
    [160, 110, 0, 1, bubble('15')],
    [60, 190, 0, 1, sparkle(10)],
    [110, 330, 14, 1, paddle('3')],
    [200, 470, 0, 1, sparkle(12)],
    [140, 540, 0, 1, burst('!')],
    [60, 640, 0, 1, coin()],
    [150, 730, -28, 0.85, gavel()],
    [210, 850, 8, 0.9, paddle('')],
  ];

  const svg = (items) =>
    `<svg viewBox="0 0 260 900" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${items
      .map(
        ([x, y, rot, sc, shape], i) =>
          `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${sc})"><g class="bob" style="animation-delay:${(-i * 0.9).toFixed(1)}s">${shape}</g></g>`,
      )
      .join('')}</svg>`;

  for (const [side, items] of [['l', LEFT], ['r', RIGHT]]) {
    const el = document.createElement('div');
    el.className = `deco deco-${side}`;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = svg(items);
    document.body.appendChild(el);
  }
})();
