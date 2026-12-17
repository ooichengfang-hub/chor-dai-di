/* Chor Dai Di — UI, host-authoritative controller, AI pacing, PeerJS online rooms */
(function () {
  'use strict';
  const E = window.CDD, K = window.CDDCards, AU = window.CDDAudio;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PEER_PREFIX = 'cdd-room-';
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const BOT_NAMES = ['Ah Beng', 'Mei Ling', 'Uncle Lim'];
  const WINDS = E.SEAT_WINDS, WIND_ZH = ['南', '东', '北', '西'];
  const Q = new URLSearchParams(location.search);
  const FAST = Q.get('fast') === '1';
  const SUITG = ['\u2666\uFE0E', '\u2663\uFE0E', '\u2665\uFE0E', '\u2660\uFE0E'];
  const cardTxt = c => '<span class="' + ((c & 3) % 2 === 0 ? 'r' : '') + '">' + E.RANKS[c >> 2] + SUITG[c & 3] + '</span>';
  const prettyName = s => esc(s).replace(/[\u2666\u2663\u2665\u2660]/g, m => SUITG[['\u2666', '\u2663', '\u2665', '\u2660'].indexOf(m)]);

  const APP = window.CDDApp = {
    mode: null, // 'solo' | 'host' | 'guest'
    game: null, view: null, mySeat: 0, sel: new Set(), sort: 'rank', lastSeq: -1, lastRound: -1, hintIdx: 0, hintKey: '',
    chaos: false, lobbyChaos: false, trickStep: null, trickTarget: null, swapGive: null, peekShown: 0, peekDismissed: 0, swapShown: 0, swapDismissed: 0,
    peer: null, conns: [], hostConn: null, code: '', lobby: null, started: false, welcomed: false, joinTimer: null, helloTimer: null, botTimer: null, resultTimer: null
  };

  // ---------- helpers ----------
  function showScreen(id) { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hidden', s.id !== id); if (id === 'screen-game') requestAnimationFrame(layout); }
  function setStatus(id, msg, err) { const el = $(id); if (!el) return; el.textContent = msg || ''; el.classList.toggle('err', !!err); }
  let toastT = 0;
  function toast(html, ms) { const t = $('toast'); t.innerHTML = html; t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), ms || 2200); }
  function myName() { const v = ($('nameInput').value || '').trim().replace(/[\u0000-\u001f]/g, '').slice(0, 14); return v || 'You'; }
  function refreshSoundBtns() { for (const b of document.querySelectorAll('.soundToggle')) b.textContent = AU.isMuted() ? (b.classList.contains('icon-btn') ? '🔇' : '🔇 Sound off') : (b.classList.contains('icon-btn') ? '🔊' : '🔊 Sound on'); }
  const rel = seat => (seat - APP.mySeat + 4) % 4;

  // ---------- rendering ----------
  function layout() {
    const hand = $('hand'); if (!hand) return;
    const W = hand.clientWidth || window.innerWidth - 20, H = window.innerHeight;
    const cw = Math.round(Math.max(50, Math.min(118, W / 6.4, H * (H < 520 ? 0.17 : 0.155))));
    document.documentElement.style.setProperty('--cw', cw + 'px');
    const tw = Math.round(Math.max(40, Math.min(92, cw * 0.78, (H < 520 ? H * 0.14 : H * 0.12))));
    document.documentElement.style.setProperty('--tw', tw + 'px');
    document.documentElement.style.setProperty('--ow', Math.round(Math.max(16, Math.min(38, H * 0.044))) + 'px');
    const cards = [...hand.querySelectorAll('.card')], n = cards.length;
    const step = n > 1 ? Math.min(cw * 0.6, (W - cw) / (n - 1)) : 0;
    const total = cw + step * (n - 1), start = Math.max(0, (W - total) / 2);
    cards.forEach((el, i) => { el.style.left = (start + i * step) + 'px'; el.style.zIndex = i + 1; });
    layoutPile();
  }
  function layoutPile() {
    const pile = $('pile'); if (!pile) return;
    const cs = [...pile.querySelectorAll('.pcard')], n = cs.length; if (!n) return;
    const tw = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tw')) || 60;
    const W = pile.clientWidth, step = Math.min(tw * 0.72, n > 1 ? (W - tw) / (n - 1) : 0), total = tw + step * (n - 1), start = (W - total) / 2;
    cs.forEach((el, i) => { el.style.left = (start + i * step) + 'px'; el.style.zIndex = i + 1; });
  }
  function sortedHand(h) { return h.slice().sort(APP.sort === 'suit' ? E.bySuit : E.byValue); }

  function render(v) {
    APP.view = v;
    APP.mySeat = v.me;
    const evNew = v.seq !== APP.lastSeq;
    const newRound = v.round !== APP.lastRound;
    if (newRound) { APP.sel.clear(); APP.peekDismissed = 0; APP.swapDismissed = 0; $('peekTray').classList.add('hidden'); $('swapNote').classList.add('hidden'); $('trickModal').classList.add('hidden'); APP.trickStep = null; $('resultModal').classList.add('hidden'); clearTimeout(APP.resultTimer); APP.hintIdx = 0; }
    $('roundLabel').textContent = 'Round ' + v.round;
    $('modeLabel').textContent = APP.mode === 'solo' ? 'Solo vs 3 Bots' : (APP.code ? 'Room ' + APP.code : '');
    $('chaosPill').classList.toggle('hidden', !v.chaos);
    const myTrick = v.chaos && v.pendingTrick === v.me && !v.over;
    // scores
    $('scoreStrip').innerHTML = v.seats.map((s, i) => '<span class="sc' + (i === v.me ? ' me' : '') + '">' + esc(i === v.me ? 'You' : s.name) + '<b class="' + (s.score > 0 ? 'pos' : s.score < 0 ? 'neg' : '') + '">' + (s.score > 0 ? '+' : '') + s.score + '</b></span>').join('');
    // seats
    for (let i = 0; i < 4; i++) {
      const r = rel(i), s = v.seats[i], el = $('seat-' + r);
      const active = !v.over && v.turn === i;
      const warn = s.count === 1 ? '<span class="warn one">1 card left!</span>' : s.count === 2 ? '<span class="warn">2 cards left</span>' : '';
      const bubble = v.passed[i] ? '<span class="bubble">PASS</span>' : '';
      const plate = '<div class="plate' + (active ? ' active' : '') + '" data-seat="' + i + '"><div class="avatar' + (s.bot ? ' bot' : '') + '">' + (s.bot ? '🤖' : esc(s.name.slice(0, 1).toUpperCase())) + '</div>' +
        '<div class="pinfo"><span class="pname">' + esc(r === 0 && s.name !== 'You' ? s.name + ' (You)' : s.name) + '</span><span class="psub">' + WINDS[i] + ' ' + WIND_ZH[i] + (s.bot ? ' · Bot' : '') + (s.connected === false ? ' · left' : '') + '</span></div>' +
        (r !== 0 ? '<div class="count" title="cards left">' + s.count + '</div>' : '') + (r !== 0 ? warn : '') + bubble + '</div>';
      if (r === 0) { el.innerHTML = plate; continue; }
      const nb = s.count, ow = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ow')) || 24, st = Math.min(ow * 0.32, 7);
      let backs = '<div class="backs" style="width:' + (ow + st * Math.max(0, nb - 1)) + 'px">';
      for (let k = 0; k < nb; k++) backs += '<div class="cb" style="left:' + (k * st) + 'px">' + K.back() + '</div>';
      backs += '</div>';
      el.innerHTML = r === 2 ? plate + backs : backs + plate;
    }
    if (window.CDDVoice && window.CDDVoice.paintSeats) window.CDDVoice.paintSeats();
    // pile
    const pile = $('pile');
    if (v.table) {
      const key = v.table.cards.join(',') + '@' + v.table.seat;
      if (pile.dataset.key !== key) {
        pile.dataset.key = key;
        const r = rel(v.table.seat), off = [[0, 160], [220, 0], [0, -160], [-220, 0]][r];
        const big = v.table.cat >= 4 || (v.table.n === 1 && v.table.cards[0] === E.TWO_S);
        pile.className = 'pile';
        pile.innerHTML = v.table.cards.map((c, i) => '<div class="pcard" style="--fx:' + off[0] + 'px;--fy:' + off[1] + 'px;--fr:' + ((i - 2) * 8) + 'deg;animation-delay:' + (i * 0.03) + 's">' + K.face(c) + '</div>').join('');
        void pile.offsetWidth; pile.classList.add(big ? 'slam' : 'fly');
      }
      $('pileLabel').innerHTML = esc(v.seats[v.table.seat].name) + ' · ' + prettyName(v.table.name);
    } else {
      pile.dataset.key = ''; pile.innerHTML = ''; pile.className = 'pile';
      $('pileLabel').innerHTML = '';
    }
    layoutPile();
    // status line
    const turnName = v.seats[v.turn].name, mine = v.turn === v.me && !v.over && v.pendingTrick == null;
    let st = '';
    if (v.over) st = v.result ? esc(v.seats[v.result.winner].name) + ' wins the round!' : 'Round over';
    else if (v.pendingTrick !== null && v.pendingTrick !== undefined) st = mine ? '😜 Chaos Trick — choose Peek, Swap or Skip' : '😜 ' + esc(turnName) + ' is choosing a Chaos trick…';
    else if (v.needs3D) st = (mine ? 'Your lead' : esc(turnName) + ' leads') + ' — opening play must include ' + cardTxt(0);
    else if (!v.table) st = (mine ? 'You have' : esc(turnName) + ' has') + ' free control — lead any hand';
    else st = mine ? 'Beat ' + prettyName(v.table.name) + ' or Pass' : esc(turnName) + ' to play…';
    $('status').innerHTML = st;
    $('dock').classList.toggle('myturn', mine);
    const tw = $('trickWait');
    tw.classList.toggle('hidden', !(v.chaos && v.pendingTrick !== null && v.pendingTrick !== undefined && v.pendingTrick !== v.me && !v.over));
    tw.textContent = '😜 ' + turnName + ' is choosing a Chaos trick…';
    // hand
    const hand = $('hand'), myHand = sortedHand(v.seats[v.me].hand || []);
    for (const c of [...APP.sel]) if (!myHand.includes(c)) APP.sel.delete(c);
    const sig = myHand.join(',');
    if (hand.dataset.sig !== sig) {
      hand.dataset.sig = sig;
      const existing = {};
      for (const el of hand.querySelectorAll('.card')) existing[el.dataset.id] = el;
      hand.innerHTML = '';
      for (const c of myHand) {
        const el = existing[c] || Object.assign(document.createElement('div'), { className: 'card', innerHTML: K.face(c) });
        el.dataset.id = c; el.setAttribute('role', 'button'); el.setAttribute('aria-label', E.label(c));
        hand.appendChild(el);
      }
    }
    for (const el of hand.querySelectorAll('.card')) { const id = +el.dataset.id; el.classList.toggle('sel', APP.sel.has(id)); el.classList.toggle('swap-pick', !!v.chaos && APP.trickStep === 'swapCard' && APP.swapGive === id); }
    layout();
    // events → sound + effects
    if (evNew) {
      const ev = v.ev;
      APP.lastSeq = v.seq;
      if (ev) {
        if (ev.kind === 'deal') { AU.deal(); hand.classList.remove('dealing'); void hand.offsetWidth; hand.classList.add('dealing'); [...hand.querySelectorAll('.card')].forEach((el, i) => el.style.animationDelay = (i * 0.035) + 's'); setTimeout(() => hand.classList.remove('dealing'), 1200); }
        else if (ev.kind === 'play') { const big = ev.cat >= 4 || (ev.cards && ev.cards.length === 1 && ev.cards[0] === E.TWO_S); big ? AU.slam() : AU.slap(ev.cards ? ev.cards.length : 1); }
        else if (ev.kind === 'pass') AU.pass();
        else if (ev.kind === 'clear') { AU.clear(); const stl = $('status'); stl.innerHTML = 'All passed — ' + stl.innerHTML; stl.classList.remove('flash'); void stl.offsetWidth; stl.classList.add('flash'); }
        else if (ev.kind === 'win') { AU.slap(1); }
        else if (ev.kind === 'trickOffer') { if (ev.seat === v.me) AU.turn(); }
        else if (ev.kind === 'trickPeek') {
          AU.peek();
          const who = ev.seat === v.me ? 'You' : v.seats[ev.seat].name, tgt = ev.target === v.me ? 'your' : v.seats[ev.target].name + "'s";
          toast('👀 ' + esc(who) + ' secretly peeked at ' + esc(tgt) + ' cards!', 2600);
          const el = $('seat-' + rel(ev.seat)); el.classList.remove('sneaky'); void el.offsetWidth; el.classList.add('sneaky');
        }
        else if (ev.kind === 'trickSwap') {
          AU.swap();
          if (ev.seat !== v.me && ev.target !== v.me) toast('🔄 ' + esc(v.seats[ev.seat].name) + ' swapped a card with ' + esc(v.seats[ev.target].name) + '!', 2600);
        }
        if (ev.kind !== 'win' && v.turn === v.me && !v.over && ev.seat !== v.me) setTimeout(() => AU.turn(), 160);
      }
    }
    if (v.over && v.result && APP.shownResult !== v.round) {
      APP.shownResult = v.round;
      clearTimeout(APP.resultTimer);
      APP.resultTimer = setTimeout(() => showResult(APP.view), FAST ? 200 : 1100);
    }
    APP.lastRound = v.round;
    renderChaos(v);
    updatePreview();
  }

  // ---------- Chaos Mode UI ----------
  function renderChaos(v) {
    const modal = $('trickModal');
    const myTrick = v.chaos && v.pendingTrick === v.me && !v.over;
    if (myTrick) {
      if (APP.trickShownFor !== v.trickSeq) { APP.trickShownFor = v.trickSeq; APP.trickStep = 'choose'; APP.trickTarget = null; APP.swapGive = null; clearSel(); }
      modal.classList.remove('hidden');
      const choosing = APP.trickStep !== 'swapCard';
      $('trickStep1').classList.toggle('hidden', APP.trickStep !== 'choose');
      $('trickStep2').classList.toggle('hidden', APP.trickStep === 'choose');
      modal.classList.toggle('swapping', APP.trickStep === 'swapCard');
      if (APP.trickStep !== 'choose') {
        const swap = APP.trickStep !== 'peek';
        $('trickQ').textContent = swap ? '1. Pick the opponent to swap with' : 'Pick the opponent to peek at (3 random cards)';
        $('trickTargets').innerHTML = [1, 2, 3].map(k => (v.me + k) % 4).map(i => { const s = v.seats[i]; return '<button class="ttarget' + (APP.trickTarget === i ? ' on' : '') + '" data-target="' + i + '"' + (s.count ? '' : ' disabled') + '><span>' + esc(s.name) + '</span><small>' + WINDS[i] + ' · ' + s.count + ' card' + (s.count === 1 ? '' : 's') + '</small></button>'; }).join('');
        $('swapPick').classList.toggle('hidden', !swap);
        $('trickDoSwap').classList.toggle('hidden', !swap);
        $('trickDoSwap').disabled = !(swap && APP.trickTarget !== null && APP.swapGive !== null);
        $('swapGiveLbl').innerHTML = APP.swapGive !== null ? '— giving ' + cardTxt(APP.swapGive) : '';
      }
    } else {
      if (!modal.classList.contains('hidden')) { modal.classList.add('hidden'); if (APP.trickStep === 'swapCard') clearSel(); }
      APP.trickStep = null; APP.trickTarget = null; APP.swapGive = null;
    }
    // private peek tray
    const tray = $('peekTray');
    if (v.peek && v.peek.id !== APP.peekDismissed && !v.over) {
      if (APP.peekShown !== v.peek.id) { APP.peekShown = v.peek.id; tray.classList.remove('hidden'); }
      $('peekTitle').textContent = v.seats[v.peek.target].name + "'s cards (" + v.peek.cards.length + ' random)';
      $('peekCards').innerHTML = v.peek.cards.map(c => '<div class="pk">' + K.face(c) + '</div>').join('');
    } else tray.classList.add('hidden');
    // private swap notice (actor and target only)
    const note = $('swapNote');
    if (v.swap && v.swap.id !== APP.swapDismissed && !v.over) {
      if (APP.swapShown !== v.swap.id) {
        APP.swapShown = v.swap.id; note.classList.remove('hidden');
        const el = $('hand').querySelector('.card[data-id="' + v.swap.got + '"]'); if (el) { el.classList.remove('swapped-in'); void el.offsetWidth; el.classList.add('swapped-in'); }
        clearTimeout(APP.swapTimer); APP.swapTimer = setTimeout(() => { APP.swapDismissed = v.swap.id; note.classList.add('hidden'); }, 7000);
      }
      $('swapTitle').textContent = v.swap.victim ? v.seats[v.swap.other].name + ' swapped a card with you!' : 'You swapped a card with ' + v.seats[v.swap.other].name + '!';
      $('swapGave').innerHTML = K.face(v.swap.gave); $('swapGot').innerHTML = K.face(v.swap.got);
    } else note.classList.add('hidden');
  }
  function trickAct(a) {
    if (APP.mode === 'guest') { sendTo(APP.hostConn, { t: 'act', act: a }); return; }
    hostAct(APP.mySeat, a);
  }
  function wireChaos() {
    $('trickPeekBtn').onclick = () => { APP.trickStep = 'peek'; APP.trickTarget = null; renderChaos(APP.view); };
    $('trickSwapBtn').onclick = () => { APP.trickStep = 'swap'; APP.trickTarget = null; APP.swapGive = null; renderChaos(APP.view); };
    $('trickBackBtn').onclick = () => { APP.trickStep = 'choose'; APP.swapGive = null; renderChaos(APP.view); };
    $('trickSkipBtn').onclick = () => trickAct({ type: 'trickSkip' });
    $('trickTargets').onclick = e => {
      const b = e.target.closest('.ttarget'); if (!b || b.disabled) return;
      const t = +b.dataset.target; AU.tick();
      if (APP.trickStep === 'peek') { trickAct({ type: 'trickPeek', target: t }); return; }
      APP.trickTarget = t; APP.trickStep = 'swapCard'; APP.swapGive = null; renderChaos(APP.view);
    };
    $('trickDoSwap').onclick = () => { if (APP.trickTarget === null || APP.swapGive === null) return; trickAct({ type: 'trickSwap', target: APP.trickTarget, card: APP.swapGive }); };
    $('peekOk').onclick = () => { if (APP.view && APP.view.peek) APP.peekDismissed = APP.view.peek.id; $('peekTray').classList.add('hidden'); };
    $('swapOk').onclick = () => { if (APP.view && APP.view.swap) APP.swapDismissed = APP.view.swap.id; $('swapNote').classList.add('hidden'); };
    for (const b of document.querySelectorAll('.mode-opt')) b.onclick = () => setChaos(b.dataset.chaos === '1');
  }
  function canSetMode() { return APP.mode === 'solo' || APP.mode === 'host'; }
  function setChaos(on) {
    if (!canSetMode()) return;
    APP.lobbyChaos = !!on; AU.tick();
    if (APP.mode === 'host') broadcastLobby(); else renderModeBox();
  }
  function renderModeBox() {
    const on = !!APP.lobbyChaos, locked = !canSetMode();
    for (const b of document.querySelectorAll('.mode-opt')) { const mine = (b.dataset.chaos === '1') === on; b.classList.toggle('on', mine); b.setAttribute('aria-checked', mine ? 'true' : 'false'); b.disabled = locked; }
    $('modeDesc').textContent = on ? 'When all 3 others pass after your play, unlock Secret Peek 👁 or Swap Card 🔄 before you lead!' : 'Classic rules — no tricks.';
    $('modeDesc').classList.toggle('chaos', on);
    $('modeLock').classList.toggle('hidden', !locked);
  }

  function updatePreview() {
    const v = APP.view; if (!v) return;
    const p = $('preview'), sel = [...APP.sel], mine = v.turn === v.me && !v.over && v.pendingTrick == null;
    let txt, cls = '';
    if (!sel.length) {
      if (v.over) txt = 'Round over';
      else if (!mine) txt = 'Waiting for ' + esc(v.seats[v.turn].name) + '…';
      else { cls = 'turn'; txt = v.needs3D ? 'Your turn — select a play with ' + cardTxt(0) : !v.table ? 'Free control — lead any hand' : 'Your turn — beat ' + prettyName(v.table.name) + ' or Pass'; }
    } else {
      const r = E.evaluate(sel, v.table, v.needs3D);
      if (r.ok) { cls = 'ok'; txt = '✓ ' + prettyName(r.combo.name) + (r.combo.cat === 5 ? '!' : ''); }
      else { cls = r.combo && !v.table && !v.needs3D ? 'ok' : 'bad'; txt = (cls === 'ok' ? '' : '✗ ') + prettyName(r.msg); }
      if (!mine && r.combo) { cls = ''; txt = prettyName(r.combo.name) + ' · wait for your turn'; }
    }
    p.className = 'preview ' + cls; p.innerHTML = txt;
    const ok = mine && sel.length && E.evaluate(sel, v.table, v.needs3D).ok;
    $('playBtn').disabled = !ok;
    $('passBtn').disabled = !(mine && v.table);
    $('hintBtn').disabled = !mine;
    $('clearBtn').disabled = !sel.length;
  }

  function flashPreview(html, cls) { const p = $('preview'); p.className = 'preview ' + (cls || ''); p.innerHTML = html; }
  function showResult(v) {
    if (!v || !v.result) return;
    const res = v.result, win = res.winner === v.me;
    $('resultTitle').innerHTML = win ? '<span class="result-title-win">🏆 You win Round ' + res.round + '!</span>' : esc(v.seats[res.winner].name) + ' wins Round ' + res.round;
    const rows = res.rows.slice().sort((a, b) => (b.seat === res.winner) - (a.seat === res.winner) || a.left - b.left);
    $('resultBody').innerHTML = '<table class="res-table"><tr><th>Player</th><th>Cards left</th><th>Multiplier</th><th>Penalty</th><th>Round</th><th>Total</th></tr>' +
      rows.map(r => '<tr class="' + (r.seat === res.winner ? 'win' : '') + '"><td>' + (r.seat === res.winner ? '🏆 ' : '') + esc(r.name) + (r.seat === v.me ? ' (You)' : '') + '</td>' +
        '<td>' + (r.left ? r.left + ' <span class="mini">' + r.hand.map(c => '<span class="mc">' + K.face(c) + '</span>').join('') + '</span>' : '—') + '</td>' +
        '<td>' + (r.seat === res.winner ? 'Winner' : esc(r.label)) + '</td><td>' + (r.seat === res.winner ? '—' : r.left + (r.mult > 1 ? ' × ' + r.mult : '') + ' = ' + r.penalty) + '</td>' +
        '<td class="' + (r.delta > 0 ? 'pos' : r.delta < 0 ? 'neg' : '') + '">' + (r.delta > 0 ? '+' : '') + r.delta + '</td><td><b>' + (r.total > 0 ? '+' : '') + r.total + '</b></td></tr>').join('') +
      '</table><p class="hint-text">Winner collects ' + res.pot + ' from the table. 1–9 cards ×1 · 10–12 ×2 (炒双) · 13 ×3 (炒三).</p>';
    const canNext = APP.mode === 'solo' || APP.mode === 'host';
    $('nextBtn').classList.toggle('hidden', !canNext);
    $('waitNext').classList.toggle('hidden', canNext);
    $('resultModal').classList.remove('hidden');
    win ? AU.win() : AU.lose();
  }

  // ---------- selection ----------
  let drag = null;
  function toggleCard(id, to) {
    const has = APP.sel.has(id), want = to === undefined ? !has : to;
    if (want === has) return;
    want ? APP.sel.add(id) : APP.sel.delete(id);
    const el = $('hand').querySelector('.card[data-id="' + id + '"]'); if (el) el.classList.toggle('sel', want);
    AU.tick();
    updatePreview();
  }
  function cardAt(x, y) { const el = document.elementFromPoint(x, y); const c = el && el.closest && el.closest('#hand .card'); return c ? +c.dataset.id : null; }
  function setupHand() {
    const hand = $('hand');
    hand.addEventListener('pointerdown', e => {
      const c = e.target.closest('.card'); if (!c) return;
      AU.unlock();
      e.preventDefault();
      const id = +c.dataset.id;
      if (APP.trickStep === 'swapCard') { APP.swapGive = APP.swapGive === id ? null : id; AU.tick(); renderChaos(APP.view); for (const el of $('hand').querySelectorAll('.card')) el.classList.toggle('swap-pick', APP.swapGive === +el.dataset.id); updatePreview(); return; }
      const to = !APP.sel.has(id);
      drag = { to, last: id };
      toggleCard(id, to);
    });
    window.addEventListener('pointermove', e => {
      if (!drag) return;
      if (APP.trickStep === 'swapCard') return;
      const id = cardAt(e.clientX, e.clientY);
      if (id !== null && id !== drag.last) { drag.last = id; toggleCard(id, drag.to); }
    });
    const end = () => { drag = null; };
    window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  }

  // ---------- actions ----------
  function doAct(a) {
    const v = APP.view; if (!v) return;
    if (APP.mode === 'guest') { sendTo(APP.hostConn, { t: 'act', act: a }); if (a.type === 'play') APP.sel.clear(); return; }
    hostAct(APP.mySeat, a);
  }
  function play() {
    const v = APP.view; if (!v) return;
    const sel = [...APP.sel], r = E.evaluate(sel, v.table, v.needs3D);
    if (v.turn !== v.me || v.over) { flashPreview('Not your turn yet', 'bad'); return; }
    if (!r.ok) { AU.error(); flashPreview('✗ ' + prettyName(r.msg), 'bad'); return; }
    doAct({ type: 'play', cards: sel });
  }
  function pass() {
    const v = APP.view; if (!v || v.turn !== v.me || v.over) return;
    if (!v.table) { AU.error(); flashPreview(v.needs3D ? 'You must open with 3♦︎ — you cannot pass' : 'You have free control — lead any hand', 'bad'); return; }
    APP.sel.clear();
    doAct({ type: 'pass' });
  }
  function hint() {
    const v = APP.view; if (!v || v.turn !== v.me || v.over) return;
    const plays = E.legalPlays(v.seats[v.me].hand, v.table, v.needs3D);
    if (!plays.length) { flashPreview('No play beats ' + prettyName(v.table.name) + ' — Pass', 'bad'); return; }
    const key = v.seq + ':' + (v.seats[v.me].hand || []).join(',');
    if (APP.hintKey !== key) { APP.hintKey = key; APP.hintIdx = 0; }
    // first suggestion = what the smart bot would play; then cycle through all legal plays weakest-first
    const opp = [1, 2, 3].map(k => v.seats[(v.me + k) % 4].count);
    const best = E.aiChoose(v.seats[v.me].hand, v.table, v.needs3D, opp);
    const list = best ? [E.classify(best)].concat(plays.filter(p => p.cards.join() !== E.classify(best).cards.join())) : plays;
    const pick = list[APP.hintIdx % list.length]; APP.hintIdx++;
    APP.sel = new Set(pick.cards);
    for (const el of $('hand').querySelectorAll('.card')) { const on = APP.sel.has(+el.dataset.id); el.classList.toggle('sel', on); el.classList.remove('hinted'); if (on) { void el.offsetWidth; el.classList.add('hinted'); } }
    AU.tick(); updatePreview();
  }
  function clearSel() { APP.sel.clear(); for (const el of $('hand').querySelectorAll('.card.sel')) el.classList.remove('sel'); updatePreview(); }
  function toggleSort() { APP.sort = APP.sort === 'rank' ? 'suit' : 'rank'; $('sortBtn').querySelector('span').textContent = APP.sort === 'rank' ? 'Rank' : 'Suit'; $('hand').dataset.sig = ''; if (APP.view) render(APP.view); AU.tick(); }

  // ---------- host-authoritative game loop ----------
  function hostAct(seat, a) {
    const g = APP.game; if (!g) return { ok: false };
    const r = g.act(seat, a);
    if (!r.ok) {
      if (seat === APP.mySeat && APP.mode !== 'guest') { AU.error(); flashPreview('✗ ' + prettyName(r.msg), 'bad'); }
      else if (APP.conns[seat]) sendTo(APP.conns[seat], { t: 'err', msg: r.msg });
      return r;
    }
    if (a.type === 'play' && seat === APP.mySeat) APP.sel.clear();
    afterChange();
    return r;
  }
  function afterChange() {
    const g = APP.game; if (!g) return;
    render(g.viewFor(APP.mySeat));
    broadcastState();
    scheduleBot();
  }
  function scheduleBot() {
    clearTimeout(APP.botTimer);
    const g = APP.game; if (!g || g.state.over) return;
    const S = g.state, seat = S.turn;
    if (!S.seats[seat].bot) return;
    const ev = S.ev, trickPending = S.pendingTrick === seat;
    const base = FAST ? 90 : trickPending ? 1300 + Math.random() * 700 : (ev && (ev.kind === 'clear' || (ev.kind && ev.kind.indexOf('trick') === 0)) ? 1150 : ev && ev.kind === 'deal' ? 1300 : 700 + Math.random() * 600);
    const tseq = S.trickSeq;
    APP.botTimer = setTimeout(() => {
      if (APP.game !== g || g.state.turn !== seat || g.state.over) return;
      if (trickPending !== (g.state.pendingTrick === seat) || (trickPending && g.state.trickSeq !== tseq)) return;
      hostAct(seat, g.botMove(seat));
    }, base);
  }
  function startTable(defs) {
    APP.chaos = !!APP.lobbyChaos;
    APP.game = new E.Game({ names: defs.map(d => d.name), bots: defs.map(d => d.bot), chaos: APP.chaos });
    APP.trickShownFor = 0; APP.peekShown = 0; APP.swapShown = 0;
    APP.mySeat = 0; APP.lastSeq = -1; APP.lastRound = -1; APP.shownResult = -1; APP.sel.clear();
    $('hand').dataset.sig = '';
    showScreen('screen-game');
    afterChange();
  }
  function nextRound() {
    if (APP.mode === 'guest') return;
    if (APP.game && APP.game.nextRound()) { $('resultModal').classList.add('hidden'); afterChange(); }
  }
  function startSolo() { // opens the solo lobby so the mode can be chosen before the deal
    AU.unlock(); leaveNet();
    APP.mode = 'solo'; APP.code = '';
    showScreen('screen-lobby');
    $('roomCode').textContent = '';
    $('roomCode').parentElement.childNodes[0].textContent = 'Solo Game ';
    $('inviteLink').textContent = '';
    document.querySelector('.invite').classList.add('hidden');
    $('copyBtn').classList.add('hidden'); $('shareBtn').classList.add('hidden');
    $('startBtn').classList.remove('hidden');
    renderLobby([{ name: myName() }, null, null, null], 0);
    setStatus('lobbyStatus', 'Choose Classic or Chaos Mode, then press Start Game.');
    renderModeBox();
  }
  function soloStart() {
    if (APP.mode !== 'solo') return;
    startTable([{ name: myName(), bot: false }].concat(BOT_NAMES.map(n => ({ name: n, bot: true }))));
  }

  // ---------- networking (PeerJS, host-authoritative, private hands) ----------
  function peerOpts() {
    const o = { debug: 0, config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }] } };
    if (Q.get('peerhost')) { o.host = Q.get('peerhost'); o.port = +(Q.get('peerport') || 9000); o.path = Q.get('peerpath') || '/'; o.secure = Q.get('peersecure') === '1'; }
    return o;
  }
  function makePeer(id) {
    const PC = window.Peer || (window.peerjs && window.peerjs.Peer);
    if (!PC) throw new Error('Networking library failed to load');
    return id ? new PC(id, peerOpts()) : new PC(peerOpts());
  }
  function errMsg(err) {
    const t = err && err.type;
    if (t === 'peer-unavailable') return 'Room not found. Check the code and try again.';
    if (t === 'unavailable-id') return 'That room code is busy, trying another…';
    if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return 'Cannot reach the online server. Check your connection and try again.';
    if (t === 'browser-incompatible') return 'This browser does not support online play.';
    return 'Connection problem: ' + (t || (err && err.message) || 'unknown');
  }
  function inviteLink() {
    const out = new URLSearchParams(); out.set('room', APP.code);
    for (const k of ['peerhost', 'peerport', 'peerpath', 'peersecure']) if (Q.get(k)) out.set(k, Q.get(k));
    return location.origin + location.pathname + '?' + out.toString();
  }
  function randCode() { let c = ''; for (let i = 0; i < 4; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return c; }
  function sendTo(conn, msg) { if (!conn) return; if (conn.open) { try { conn.send(msg); } catch (e) {} } else (conn._q = conn._q || []).push(msg); }

  function hostRoom(tries) {
    AU.unlock(); leaveNet();
    tries = tries || 0;
    APP.mode = 'host'; APP.started = false; APP.code = randCode(); APP.mySeat = 0; APP.lobbyChaos = !!APP.lobbyChaos;
    APP.lobby = [{ name: myName(), human: true, host: true }, null, null, null];
    APP.conns = [null, null, null, null];
    setStatus('titleStatus', 'Opening room…');
    let peer;
    try { peer = APP.peer = makePeer(PEER_PREFIX + APP.code); } catch (e) { setStatus('titleStatus', e.message, true); APP.mode = null; return; }
    peer.on('open', () => { if (peer !== APP.peer) return; setStatus('titleStatus', ''); showLobby(); });
    peer.on('connection', conn => { if (peer === APP.peer) onGuestConn(conn); });
    if (window.CDDVoice) window.CDDVoice.attachPeer(peer);
    peer.on('error', err => {
      if (peer !== APP.peer) return;
      if (err.type === 'unavailable-id' && tries < 4) { hostRoom(tries + 1); return; }
      if (err.type === 'peer-unavailable') return;
      const msg = errMsg(err);
      if (APP.started) toast('⚠ ' + esc(msg)); else { setStatus('lobbyStatus', msg, true); setStatus('titleStatus', msg, true); }
    });
    peer.on('disconnected', () => { if (peer === APP.peer && !peer.destroyed) { try { peer.reconnect(); } catch (e) {} } });
  }
  function onGuestConn(conn) {
    // attach the data listener immediately; guests re-send hello until welcomed, so a late listener never strands them
    conn.on('data', msg => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'hello') {
        if (conn._seat) { sendTo(conn, { t: 'welcome', welcomed: true, seat: conn._seat, code: APP.code, chaos: !!APP.lobbyChaos, chat: chatHistoryForWelcome(), voice: voiceRosterForWelcome() }); return; }
        if (APP.started) { sendTo(conn, { t: 'reject', reason: 'This game has already started.' }); setTimeout(() => conn.close(), 300); return; }
        const seat = [1, 2, 3].find(i => !APP.lobby[i]);
        if (!seat) { sendTo(conn, { t: 'reject', reason: 'This room is full (4 players).' }); setTimeout(() => conn.close(), 300); return; }
        const name = String(msg.name || 'Guest').replace(/[\u0000-\u001f]/g, '').slice(0, 14) || 'Guest';
        APP.lobby[seat] = { name, human: true }; APP.conns[seat] = conn; conn._seat = seat;
        sendTo(conn, { t: 'welcome', welcomed: true, seat, code: APP.code, chaos: !!APP.lobbyChaos, chat: chatHistoryForWelcome(), voice: voiceRosterForWelcome() });
        broadcastLobby();
      } else if (msg.t === 'chat' && conn._seat && APP.conns[conn._seat] === conn) { hostChat(conn._seat, msg.msg); return; }
      else if ((msg.t === 'voiceJoin' || msg.t === 'voiceLeave' || msg.t === 'voiceMute') && conn._seat && APP.conns[conn._seat] === conn) { if (window.CDDVoice) window.CDDVoice.hostHandle(conn._seat, msg, conn); return; } else if (msg.t === 'act' && APP.started && conn._seat && APP.conns[conn._seat] === conn) {
        const a = msg.act || {};
        if (a.type === 'trickSkip' || a.type === 'trickPeek' || a.type === 'trickSwap') hostAct(conn._seat, { type: a.type, target: Number(a.target), card: Number(a.card) });
        else hostAct(conn._seat, { type: a.type === 'play' ? 'play' : 'pass', cards: Array.isArray(a.cards) ? a.cards.map(Number).slice(0, 5) : [] });
      }
    });
    conn.on('open', () => { const q = conn._q || []; conn._q = []; for (const m of q) { try { conn.send(m); } catch (e) {} } });
    conn.on('close', () => onGuestLeft(conn));
    conn.on('error', e => console.warn('guest connection warning:', e && (e.type || e.message)));
  }
  function onGuestLeft(conn) {
    const seat = conn._seat; if (!seat || APP.conns[seat] !== conn) return;
    APP.conns[seat] = null;
    if (window.CDDVoice) window.CDDVoice.hostGuestGone(seat);
    if (!APP.started) { APP.lobby[seat] = null; broadcastLobby(); return; }
    const s = APP.game && APP.game.state.seats[seat];
    if (s) { s.bot = true; s.connected = false; toast(esc(s.name) + ' left — a bot takes over'); afterChange(); }
  }
  const lobbyView = () => APP.lobby.map(x => x ? { name: x.name, host: !!x.host } : null);
  function broadcastLobby() { const lv = lobbyView(); for (let i = 1; i < 4; i++) sendTo(APP.conns[i], { t: 'lobby', seats: lv, code: APP.code, chaos: !!APP.lobbyChaos }); renderLobby(lv, 0); renderModeBox(); }
  function broadcastState() {
    if (APP.mode !== 'host' || !APP.started || !APP.game) return;
    for (let i = 1; i < 4; i++) { const c = APP.conns[i]; if (!c) continue; if (!c.open && c._q) c._q = c._q.filter(m => m.t !== 'state'); sendTo(c, { t: 'state', v: APP.game.viewFor(i) }); }
  }
  function showLobby() {
    showScreen('screen-lobby');
    $('roomCode').parentElement.childNodes[0].textContent = 'Room ';
    document.querySelector('.invite').classList.remove('hidden');
    $('copyBtn').classList.remove('hidden');
    $('roomCode').textContent = APP.code;
    $('inviteLink').textContent = inviteLink();
    $('startBtn').classList.toggle('hidden', APP.mode !== 'host');
    $('shareBtn').classList.toggle('hidden', !navigator.share);
    setStatus('lobbyStatus', APP.mode === 'host' ? 'Share the code or link, then press Start Game.' : 'Joined! Waiting for the host to start…');
    if (APP.mode === 'host') renderLobby(lobbyView(), 0);
    renderModeBox();
  }
  function renderLobby(seats, mySeat) {
    $('lobbySeats').innerHTML = seats.map((x, i) => '<div class="lseat' + (x ? ' human' : '') + '" data-seat="' + i + '"><span class="w">' + WIND_ZH[i] + '</span><span class="info"><div class="nm">' +
      esc(x ? x.name : BOT_NAMES[i - 1]) + '</div><div class="sub2">' + WINDS[i] + ' ' + (x ? (x.host ? '<span class="badge host">Host</span> ' : '') + (i === mySeat ? '<span class="badge you">You</span>' : '') : '<span class="badge">AI Bot</span>') + '</div></span></div>').join('');
  }
  function hostStart() {
    if (APP.mode !== 'host' || APP.started) return;
    APP.started = true;
    const defs = APP.lobby.map((x, i) => x ? { name: x.name, bot: false } : { name: BOT_NAMES[i - 1], bot: true });
    for (let i = 1; i < 4; i++) sendTo(APP.conns[i], { t: 'start' });
    startTable(defs);
  }
  function joinRoom(code) {
    AU.unlock();
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-HJ-NP-Z2-9]{4}$/.test(code)) { setStatus('titleStatus', 'Enter the 4-character room code.', true); return; }
    leaveNet();
    APP.mode = 'guest'; APP.code = code; APP.welcomed = false; APP.started = false;
    setStatus('titleStatus', 'Connecting to room ' + code + '…');
    let peer;
    try { peer = APP.peer = makePeer(); } catch (e) { setStatus('titleStatus', e.message, true); APP.mode = null; return; }
    if (window.CDDVoice) window.CDDVoice.attachPeer(peer);
    APP.joinTimer = setTimeout(() => { if (APP.mode === 'guest' && !APP.welcomed && peer === APP.peer) { leaveNet(); showScreen('screen-title'); setStatus('titleStatus', 'Room not found or not responding. Check the code and try again.', true); } }, 20000);
    peer.on('open', () => {
      if (peer !== APP.peer) return;
      const conn = APP.hostConn = peer.connect(PEER_PREFIX + code, { reliable: true, serialization: 'json' });
      const hello = () => { if (conn === APP.hostConn && !APP.welcomed && conn.open) { try { conn.send({ t: 'hello', name: myName() }); } catch (e) {} } };
      conn.on('data', onHostMsg);
      conn.on('open', () => { hello(); clearInterval(APP.helloTimer); APP.helloTimer = setInterval(() => { if (APP.welcomed || conn !== APP.hostConn) clearInterval(APP.helloTimer); else hello(); }, 500); });
      conn.on('close', () => { if (conn === APP.hostConn) onHostLost(); });
      conn.on('error', () => { if (conn === APP.hostConn) onHostLost(); });
    });
    peer.on('error', err => {
      if (peer !== APP.peer) return;
      const msg = errMsg(err);
      if (err.type === 'peer-unavailable' || !APP.welcomed) { leaveNet(); showScreen('screen-title'); setStatus('titleStatus', msg, true); }
      else toast('⚠ ' + esc(msg));
    });
  }
  function onHostMsg(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'welcome') { if (!APP.welcomed) { if (window.CDDChat && Array.isArray(msg.chat)) window.CDDChat.setHistory(msg.chat); APP.lobbyChaos = !!msg.chaos; APP.welcomed = true; APP.mySeat = msg.seat; clearTimeout(APP.joinTimer); clearInterval(APP.helloTimer); setStatus('titleStatus', ''); showLobby(); } }
    else if (msg.t === 'lobby') { APP.lobbyChaos = !!msg.chaos; renderLobby(msg.seats, APP.mySeat); renderModeBox(); }
    else if (msg.t === 'reject') { leaveNet(); showScreen('screen-title'); setStatus('titleStatus', msg.reason || 'Could not join.', true); }
    else if (msg.t === 'start') { APP.started = true; APP.lastSeq = -1; APP.lastRound = -1; APP.shownResult = -1; $('hand').dataset.sig = ''; showScreen('screen-game'); }
    else if (msg.t === 'state') { if (!APP.started) APP.started = true; if ($('screen-game').classList.contains('hidden')) showScreen('screen-game'); render(msg.v); }
    else if (msg.t === 'err') { AU.error(); flashPreview('✗ ' + prettyName(msg.msg), 'bad'); }
    else if (msg.t === 'chat' && window.CDDChat) window.CDDChat.receive(msg.msg);
    else if (msg.t === 'voiceRoster' && window.CDDVoice) window.CDDVoice.onRoster(msg.peers);
    if (msg.t === 'welcome' && window.CDDVoice && Array.isArray(msg.voice)) window.CDDVoice.onRoster(msg.voice);
  }
  function onHostLost() {
    if (APP.mode !== 'guest') return;
    const was = APP.started;
    leaveNet(); $('resultModal').classList.add('hidden'); showScreen('screen-title');
    setStatus('titleStatus', was ? 'The host left the game.' : 'Disconnected from the room.', true);
  }
  function leaveNet() {
    clearTimeout(APP.botTimer); clearTimeout(APP.joinTimer); clearInterval(APP.helloTimer); clearTimeout(APP.resultTimer);
    if (window.CDDVoice) window.CDDVoice.onLeave();
    const peer = APP.peer, conns = APP.conns || [], hc = APP.hostConn;
    APP.peer = null; APP.hostConn = null; APP.conns = []; APP.lobby = null; APP.started = false; APP.welcomed = false; APP.game = null;
    try { if (hc) hc.close(); } catch (e) {}
    for (const c of conns) { try { if (c) c.close(); } catch (e) {} }
    try { if (peer) peer.destroy(); } catch (e) {}
    APP.mode = null;
  }
  function leaveTable() {
    leaveNet(); APP.view = null; APP.chatLog = [];
    if (window.CDDChat) window.CDDChat.reset();
    $('resultModal').classList.add('hidden');
    if (Q.get('room')) history.replaceState(null, '', location.pathname);
    showScreen('screen-title');
  }

  // ---------- chat room (text + voice) ----------
  function voiceRosterForWelcome() { return window.CDDVoice ? window.CDDVoice.hostRosterForWelcome() : []; }
  function seatNameFor(seat) {
    const nm = APP.started && APP.game ? APP.game.state.seats[seat].name : (APP.lobby && APP.lobby[seat] ? APP.lobby[seat].name : 'Player');
    return String(nm || 'Player').replace(/ \(AI\)$/, '');
  }
  function initVoice() {
    const LV = window.CDDVoice; if (!LV) return;
    LV.init({
      mode: () => APP.mode, peer: () => APP.peer,
      seat: () => APP.mode === 'guest' ? (APP.mySeat || 1) : 0,
      name: () => seatNameFor(APP.mode === 'guest' ? (APP.mySeat || 1) : 0),
      seatName: seatNameFor,
      sendToHost: msg => sendTo(APP.hostConn, msg),
      broadcast: msg => { for (let i = 1; i < 4; i++) sendTo(APP.conns[i], msg); },
      toast: (html, ms) => toast(esc(html), ms),
      unlock: () => AU.unlock()
    });
  }
  APP.initVoice = initVoice;

  function chatHistoryForWelcome() {
    const log = APP.chatLog || [];
    const voiceIds = new Set(log.filter(m => m.kind === 'voice').slice(-10).map(m => m.id));
    return log.filter(m => m.kind === 'text' || voiceIds.has(m.id)).map(m => { const c = Object.assign({}, m); delete c.mine; return c; });
  }
  function hostChat(seat, raw) {
    const CH = window.CDDChat; if (!CH) return;
    const m = CH.sanitize(raw); if (!m) return;
    m.seat = seat;
    const nm = APP.started && APP.game ? APP.game.state.seats[seat].name : (APP.lobby && APP.lobby[seat] ? APP.lobby[seat].name : m.from);
    m.from = String(nm).replace(/ \(AI\)$/, '');
    m.ts = Date.now();
    if ((APP.chatLog || []).some(x => x.id === m.id)) return; // duplicate (e.g. resent)
    storeChat(m);
    for (let i = 1; i < 4; i++) sendTo(APP.conns[i], { t: 'chat', msg: m });
    CH.receive(m);
  }
  function storeChat(m) { APP.chatLog = APP.chatLog || []; APP.chatLog.push(m); while (APP.chatLog.length > 80) APP.chatLog.shift(); }
  function initChat() {
    const CH = window.CDDChat; if (!CH) return;
    CH.init({
      mode: () => APP.mode || 'solo',
      online: () => APP.mode === 'host' || APP.mode === 'guest',
      me: () => {
        const seat = APP.mode === 'guest' ? (APP.mySeat || 1) : 0;
        let name = myName();
        if (APP.started && APP.view && APP.view.seats[seat]) name = APP.view.seats[seat].name;
        else if (APP.mode === 'host' && APP.lobby && APP.lobby[0]) name = APP.lobby[0].name;
        return { seat, name };
      },
      tag: () => APP.mode === 'guest' ? 'g' + (APP.mySeat || 1) : APP.mode === 'host' ? 'h' : 's',
      sendToHost: msg => sendTo(APP.hostConn, msg),
      hostCanonical: (m, seat) => { m.seat = seat; m.ts = Date.now(); storeChat(m); return m; },
      broadcast: m => { for (let i = 1; i < 4; i++) sendTo(APP.conns[i], { t: 'chat', msg: m }); },
      sound: k => { if (k === 'tick') AU.tick(); else if (AU.chat) AU.chat(); },
      unlock: () => AU.unlock()
    });
  }
  APP.initChat = initChat;

  // ---------- wire up ----------
  function init() {
    K.installSprite();
    try { $('nameInput').value = localStorage.getItem('cdd-name') || ''; } catch (e) {}
    $('nameInput').addEventListener('change', () => { try { localStorage.setItem('cdd-name', myName()); } catch (e) {} });
    const room = (Q.get('room') || '').toUpperCase();
    if (room) { $('codeInput').value = room; setStatus('titleStatus', 'Invited to room ' + room + ' — enter your name and press Join.'); }
    $('soloBtn').onclick = startSolo;
    $('hostBtn').onclick = () => hostRoom(0);
    $('joinBtn').onclick = () => joinRoom($('codeInput').value);
    $('codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom($('codeInput').value); });
    $('startBtn').onclick = () => { if (APP.mode === 'solo') soloStart(); else hostStart(); };
    $('leaveLobbyBtn').onclick = leaveTable;
    $('copyBtn').onclick = () => { const l = inviteLink(); (navigator.clipboard ? navigator.clipboard.writeText(l) : Promise.reject()).then(() => toast('Invite link copied!'), () => { prompt('Copy this invite link:', l); }); };
    $('shareBtn').onclick = () => { navigator.share({ title: 'Chor Dai Di', text: 'Join my Chor Dai Di table! Room ' + APP.code, url: inviteLink() }).catch(() => {}); };
    $('playBtn').onclick = play; $('passBtn').onclick = pass; $('hintBtn').onclick = hint; $('clearBtn').onclick = clearSel; $('sortBtn').onclick = toggleSort;
    $('nextBtn').onclick = nextRound;
    $('leaveBtn').onclick = () => { if (APP.mode !== 'solo' && !confirm('Leave this table?')) return; leaveTable(); };
    $('resultLeaveBtn').onclick = leaveTable;
    for (const b of document.querySelectorAll('[data-open]')) b.onclick = () => $(b.dataset.open).classList.remove('hidden');
    for (const m of document.querySelectorAll('.modal')) m.addEventListener('click', e => { if ((e.target === m || e.target.hasAttribute('data-close')) && m.id !== 'resultModal') m.classList.add('hidden'); });
    for (const b of document.querySelectorAll('.soundToggle')) b.onclick = () => { AU.setMuted(!AU.isMuted()); refreshSoundBtns(); if (!AU.isMuted()) AU.tick(); };
    refreshSoundBtns();
    setupHand(); wireChaos();
    document.addEventListener('pointerdown', () => AU.unlock(), { once: true });
    document.addEventListener('keydown', e => {
      if ($('screen-game').classList.contains('hidden') || e.target.tagName === 'INPUT') return;
      if (e.key === 'Enter') { e.preventDefault(); if (!$('resultModal').classList.contains('hidden')) { if (!$('nextBtn').classList.contains('hidden')) nextRound(); } else play(); }
      else if (e.key === 'p' || e.key === 'P') pass();
      else if (e.key === 'h' || e.key === 'H') hint();
      else if (e.key === 's' || e.key === 'S') toggleSort();
      else if (e.key === 'Escape') { for (const m of document.querySelectorAll('.modal:not(#resultModal)')) m.classList.add('hidden'); clearSel(); }
    });
    window.addEventListener('resize', () => { layout(); if (APP.view) render(APP.view); });
    window.addEventListener('orientationchange', () => setTimeout(layout, 200));
  }
  APP.debug = { startSolo, soloStart, hostAct, play, pass, hint, render, trickAct, setChaos };
  init();
})();
