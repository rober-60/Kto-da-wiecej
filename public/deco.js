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

  // Kształty są celowo trochę krzywe, jak rysowane ręką: żadnych idealnych prostokątów i kół.
  const text = (x, y, t, size, rot = -4) =>
    `<text transform="translate(${x} ${y}) rotate(${rot})" text-anchor="middle" dominant-baseline="central" font-family="Shrikhand, Georgia, serif" font-size="${size}" fill="${INK}">${t}</text>`;
  const strokes = (d, w = 3, color = INK) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

  // Tabliczka: deseczka na trzonku owiniętym taśmą.
  const paddle = (label) =>
    sticker(
      (f) => `<path d="M-8 30 L-10 95 Q-9 108 1 107 Q11 106 10 94 L7 30Z" fill="${f}"/>
        <path d="M-38 -31 Q-39 -41 -28 -41 L27 -38 Q38 -38 37 -28 L40 25 Q41 36 30 36 L-28 39 Q-38 39 -38 29Z" fill="${f}"/>`,
      `<path d="M-9 74 L-10 95 Q-9 108 1 107 Q11 106 10 94 L9 73Z" fill="#fff" ${SW}/>${strokes('M-8 85 L9 80 M-8 96 L9 91')}
       ${strokes('M-28 -17 Q-29 -31 -17 -31 M-9 -31 L-5 -31', 4, '#fff')}${text(1, -1, label, 44)}`,
    );

  // Młotek jak w logo: głowica z dwiema obręczami, trzonek zwężany ku głowicy.
  const gavel = () =>
    sticker(
      (f) => `<path d="M16 -6 L104 -10 Q116 -9 116 1 Q115 11 104 10 L16 7Z" fill="${f}"/>
        <path d="M-27 -33 Q-3 -38 20 -32 Q26 0 21 33 Q-3 38 -28 32 Q-34 0 -27 -33Z" fill="${f}"/>`,
      `<path d="M84 -9 L104 -10 Q116 -9 116 1 Q115 11 104 10 L84 9Z" fill="${INK}" ${SW}/>
       <g fill="#fff" ${SW}><path d="M-35 -25 Q-4 -31 27 -25 L27 -14 Q-4 -20 -36 -13Z"/><path d="M-36 14 Q-4 20 27 13 L27 24 Q-4 31 -35 25Z"/></g>
       ${strokes('M-20 -6 L-20 6 M-11 -8 L-11 1')}${strokes('M34 -1 L68 -2', 3.5, '#fff')}`,
    );

  const bubble = (label) =>
    sticker(
      (f) => `<path d="M-3 -31 Q26 -34 37 -17 Q46 1 33 16 Q20 30 -8 27 L-29 41 L-24 22 Q-42 12 -40 -5 Q-37 -28 -3 -31Z" fill="${f}"/>`,
      `${strokes('M-28 -9 Q-24 -20 -11 -22', 4, '#fff')}${text(-1, -1, label, 32)}`,
    );

  // Promienie różnej długości, żeby gwiazda nie wyglądała jak z szablonu.
  const burst = (label) => {
    const long = [46, 40, 48, 41, 44, 49, 40, 46, 42, 47, 41];
    const pts = long.flatMap((r, i) => [[r, i / 11], [29 + (i % 3) * 2, (i + 0.5) / 11]].map(([d, t]) => `${(d * Math.cos(t * 2 * Math.PI)).toFixed(1)},${(d * Math.sin(t * 2 * Math.PI)).toFixed(1)}`));
    return sticker((f) => `<polygon points="${pts.join(' ')}" fill="${f}"/>`, text(0, 0, label, 38, 6));
  };

  // Mały stosik monet, każda trochę przesunięta; jeden wspólny cień.
  const coin = () =>
    sticker(
      (f) => [[3, 13], [-3, 2], [2, -9]]
        .map(([x, y]) => `<path transform="translate(${x} ${y})" d="M-25 -2 Q-24 -13 1 -13 Q25 -12 25 -1 L25 7 Q23 18 -1 18 Q-25 17 -25 7Z" fill="${f}"/>`)
        .join(''),
      `<g transform="translate(2 -9)">${strokes('M-25 -1 Q-22 9 0 9 Q23 9 25 -1')}${strokes('M-11 -3 Q-1 -8 11 -4', 3.5, '#fff')}</g>`,
    );

  const sparkle = (r) =>
    `<path d="M1 ${-r * 1.25}Q2 -2 ${r} 1Q2 2 -1 ${r * 1.1}Q-2 2 ${-r * 0.9} -1Q-2 -2 1 ${-r * 1.25}Z" fill="#fff" ${SW.replace('4', '3')}/>`;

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
    [205, 840, 8, 0.9, paddle('9')],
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
