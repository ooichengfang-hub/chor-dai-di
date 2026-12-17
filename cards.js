/* Crisp custom SVG playing cards (no image files). window.CDDCards */
(function () {
  'use strict';
  const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
  const RED = '#c8102e', INK = '#17202a';
  // suit glyphs as paths in a 100x100 box (never rely on emoji fonts)
  const SUIT_SYMBOLS =
    '<symbol id="cdd-s0" viewBox="0 0 100 100"><path d="M50 3 L87 50 L50 97 L13 50Z"/></symbol>' +
    '<symbol id="cdd-s1" viewBox="0 0 100 100"><circle cx="50" cy="29" r="20"/><circle cx="27" cy="59" r="20"/><circle cx="73" cy="59" r="20"/><path d="M45 50 L55 50 C55 75 60 88 70 97 L30 97 C40 88 45 75 45 50Z"/></symbol>' +
    '<symbol id="cdd-s2" viewBox="0 0 100 100"><path d="M50 92 C22 70 4 52 4 31 C4 15 16 5 30 5 C40 5 47 11 50 19 C53 11 60 5 70 5 C84 5 96 15 96 31 C96 52 78 70 50 92Z"/></symbol>' +
    '<symbol id="cdd-s3" viewBox="0 0 100 100"><path d="M50 3 C41 21 5 39 5 62 C5 76 16 84 29 84 C37 84 43 80 46 75 C45 85 40 91 31 97 L69 97 C60 91 55 85 54 75 C57 80 63 84 71 84 C84 84 95 76 95 62 C95 39 59 21 50 3Z"/></symbol>';
  const DEFS =
    '<linearGradient id="cdd-face" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#f3efe4"/></linearGradient>' +
    '<linearGradient id="cdd-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6e27a"/><stop offset=".5" stop-color="#c9971c"/><stop offset="1" stop-color="#f2d36b"/></linearGradient>' +
    '<linearGradient id="cdd-court" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff8e1"/><stop offset="1" stop-color="#f4e3b0"/></linearGradient>' +
    '<pattern id="cdd-lattice" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="10" fill="#8e1b2c"/><path d="M0 5 H10 M5 0 V10" stroke="#b8323f" stroke-width="1.6"/><circle cx="5" cy="5" r="1.4" fill="#e8c15a"/></pattern>';
  function installSprite() {
    if (document.getElementById('cdd-sprite')) return;
    const d = document.createElement('div');
    d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    d.innerHTML = '<svg id="cdd-sprite" xmlns="http://www.w3.org/2000/svg" width="0" height="0"><defs>' + DEFS + SUIT_SYMBOLS + '</defs></svg>';
    document.body.appendChild(d);
  }
  const pip = (s, x, y, size, flip) => '<use href="#cdd-s' + s + '" x="' + (x - size / 2) + '" y="' + (y - size / 2) + '" width="' + size + '" height="' + size + '"' + (flip ? ' transform="rotate(180 ' + x + ' ' + y + ')"' : '') + '/>';
  // pip layouts for number cards (count → [x,y]) on a 100x140 card
  const L = 33, R = 67, C = 50;
  const LAYOUT = {
    2: [[C, 30], [C, 110]], 3: [[C, 30], [C, 70], [C, 110]],
    4: [[L, 30], [R, 30], [L, 110], [R, 110]], 5: [[L, 30], [R, 30], [C, 70], [L, 110], [R, 110]],
    6: [[L, 30], [R, 30], [L, 70], [R, 70], [L, 110], [R, 110]], 7: [[L, 30], [R, 30], [C, 50], [L, 70], [R, 70], [L, 110], [R, 110]],
    8: [[L, 30], [R, 30], [C, 50], [L, 70], [R, 70], [C, 90], [L, 110], [R, 110]],
    9: [[L, 28], [R, 28], [L, 56], [R, 56], [C, 70], [L, 84], [R, 84], [L, 112], [R, 112]],
    10: [[L, 28], [R, 28], [C, 43], [L, 56], [R, 56], [L, 84], [R, 84], [C, 97], [L, 112], [R, 112]]
  };
  const NUM = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10 };
  const cache = {};
  function face(id) {
    if (cache[id]) return cache[id];
    const r = id >> 2, s = id & 3, rank = RANKS[r], col = s === 0 || s === 2 ? RED : INK;
    let center = '';
    if (NUM[rank]) {
      center = LAYOUT[NUM[rank]].map(([x, y]) => pip(s, x, y, NUM[rank] >= 9 ? 17 : 19, y > 72)).join('');
    } else if (rank === 'A') {
      center = (s === 3 ? '<circle cx="50" cy="70" r="27" fill="none" stroke="url(#cdd-gold)" stroke-width="2.5"/>' : '') + pip(s, 50, 70, s === 3 ? 42 : 38);
    } else {
      const crown = rank === 'K' ? '<path d="M37 44 L41 34 L46 41 L50 31 L54 41 L59 34 L63 44Z" fill="url(#cdd-gold)" stroke="#8a6512" stroke-width="1"/>' :
        rank === 'Q' ? '<path d="M39 44 Q50 30 61 44Z" fill="url(#cdd-gold)" stroke="#8a6512" stroke-width="1"/><circle cx="50" cy="34" r="2.6" fill="' + col + '"/>' :
        '<path d="M41 44 L50 35 L59 44Z" fill="url(#cdd-gold)" stroke="#8a6512" stroke-width="1"/>';
      center = '<rect x="24" y="27" width="52" height="86" rx="7" fill="url(#cdd-court)" stroke="url(#cdd-gold)" stroke-width="3"/>' +
        '<rect x="28.5" y="31.5" width="43" height="77" rx="5" fill="none" stroke="' + col + '" stroke-opacity=".35" stroke-width="1"/>' + crown +
        '<text x="50" y="80" text-anchor="middle" font-family="Georgia,\'Times New Roman\',serif" font-weight="700" font-size="34" fill="' + col + '">' + rank + '</text>' +
        pip(s, 50, 96, 15);
    }
    const idx = (x, y, rot) => '<g' + (rot ? ' transform="rotate(180 50 70)"' : '') + '><text x="' + x + '" y="' + y + '" text-anchor="middle" font-family="\'Arial Narrow\',Arial,Helvetica,sans-serif" font-weight="800" font-size="' + (rank === '10' ? 21 : 24) + '" letter-spacing="' + (rank === '10' ? -1.5 : 0) + '" fill="' + col + '">' + rank + '</text>' + pip(s, x, y + 13, 15) + '</g>';
    const svg = '<svg class="cface" viewBox="0 0 100 140" xmlns="http://www.w3.org/2000/svg" aria-label="' + rank + ['♦', '♣', '♥', '♠'][s] + '"><g fill="' + col + '">' +
      '<rect x="1" y="1" width="98" height="138" rx="8" fill="url(#cdd-face)" stroke="#b9b2a0" stroke-width="1.2"/>' +
      idx(12.5, 23) + idx(12.5, 23, true) + center + '</g></svg>';
    cache[id] = svg;
    return svg;
  }
  const BACK = '<svg class="cback" viewBox="0 0 100 140" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="98" height="138" rx="8" fill="#fbf6ea" stroke="#a89f86" stroke-width="1.2"/>' +
    '<rect x="6" y="6" width="88" height="128" rx="5" fill="url(#cdd-lattice)"/><rect x="6" y="6" width="88" height="128" rx="5" fill="none" stroke="url(#cdd-gold)" stroke-width="2.5"/>' +
    '<circle cx="50" cy="70" r="17" fill="#7a1424" stroke="url(#cdd-gold)" stroke-width="2.5"/><text x="50" y="78" text-anchor="middle" font-family="serif" font-weight="700" font-size="22" fill="#f2d36b">D</text></svg>';
  window.CDDCards = { installSprite, face, back: () => BACK, RED, INK };
})();
