/* Chor Dai Di (Big Two / 锄大D) — rules engine, Malaysian / Hong Kong Cantonese rules.
 * Card id = rank * 4 + suit.  rank 0..12 = 3 4 5 6 7 8 9 10 J Q K A 2,  suit 0..3 = ♦ ♣ ♥ ♠.
 * So 3♦ = 0 (lowest card) and 2♠ = 51 (highest card). Works in the browser (window.CDD) and Node. */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.CDD = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
  const SUITS = ['\u2666', '\u2663', '\u2665', '\u2660']; // ♦ ♣ ♥ ♠
  const SUIT_LETTERS = ['D', 'C', 'H', 'S'];
  const SUIT_NAMES = ['Diamonds', 'Clubs', 'Hearts', 'Spades'];
  const RANK_NAMES = ['3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King', 'Ace', '2'];
  const RANK_PLURAL = ['3s', '4s', '5s', '6s', '7s', '8s', '9s', '10s', 'Jacks', 'Queens', 'Kings', 'Aces', '2s'];
  const CAT_NAMES = ['', 'Straight', 'Flush', 'Full House', 'Four of a Kind', 'Straight Flush'];
  const TYPE_NAMES = { single: 'a Single', pair: 'a Pair', triple: 'a Triple', five: 'a 5-card hand' };
  const THREE_D = 0, TWO_S = 51;
  const SEAT_WINDS = ['South', 'East', 'North', 'West']; // play passes counter-clockwise: South → East → North → West

  const rankOf = c => c >> 2;
  const suitOf = c => c & 3;
  const label = c => RANKS[rankOf(c)] + SUITS[suitOf(c)];
  function parse(s) { // '3D', '10S', 'AH', '2s' → id
    s = String(s).trim().toUpperCase();
    const su = SUIT_LETTERS.indexOf(s.slice(-1)), r = RANKS.indexOf(s.slice(0, -1));
    if (su < 0 || r < 0) throw new Error('bad card ' + s);
    return r * 4 + su;
  }
  const parseAll = str => str.trim().split(/\s+/).map(parse);
  const byValue = (a, b) => a - b;
  const bySuit = (a, b) => suitOf(a) - suitOf(b) || a - b;

  // ---- straights: 3-4-5-6-7 (lowest) … 10-J-Q-K-A, then A-2-3-4-5, then 2-3-4-5-6 (highest). No J-Q-K-A-2 / Q-K-A-2-3 / K-A-2-3-4.
  function straightInfo(cards) {
    const rs = cards.map(rankOf).sort((a, b) => a - b);
    for (let i = 1; i < 5; i++) if (rs[i] === rs[i - 1]) return null;
    const key = rs.join(',');
    const two = cards.find(c => rankOf(c) === 12);
    if (key === '0,1,2,11,12') return { strength: 8, top: two, desc: 'A-2-3-4-5' };
    if (key === '0,1,2,3,12') return { strength: 9, top: two, desc: '2-3-4-5-6' };
    if (rs[4] <= 11 && rs[4] - rs[0] === 4) {
      const top = cards.find(c => rankOf(c) === rs[4]);
      return { strength: rs[4] - 4, top, desc: RANKS[rs[0]] + '-' + RANKS[rs[4]] };
    }
    return null;
  }

  /** classify(ids) → combo {type, n, cat, key, name, short, cards} or null if not a valid Chor Dai Di hand. */
  function classify(ids) {
    if (!Array.isArray(ids)) return null;
    const cards = ids.slice().sort(byValue);
    const n = cards.length;
    if (new Set(cards).size !== n || cards.some(c => !(c >= 0 && c <= 51 && c === Math.floor(c)))) return null;
    const rs = cards.map(rankOf);
    if (n === 1) {
      const c = cards[0];
      return { type: 'single', n, cat: 0, key: c, name: 'Single ' + label(c), short: label(c), cards };
    }
    if (n === 2) {
      if (rs[0] !== rs[1]) return null;
      return { type: 'pair', n, cat: 0, key: cards[1], name: 'Pair of ' + RANK_PLURAL[rs[0]], short: 'Pair ' + RANKS[rs[0]], cards };
    }
    if (n === 3) {
      if (rs[0] !== rs[1] || rs[1] !== rs[2]) return null;
      return { type: 'triple', n, cat: 0, key: rs[0], name: 'Triple ' + RANK_PLURAL[rs[0]], short: 'Triple ' + RANKS[rs[0]], cards };
    }
    if (n !== 5) return null;
    const flush = cards.every(c => suitOf(c) === suitOf(cards[0]));
    const st = straightInfo(cards);
    const five = (cat, key, name) => ({ type: 'five', n, cat, key, name, short: CAT_NAMES[cat], cards });
    if (st && flush) return five(5, st.strength * 4 + suitOf(st.top), 'Straight Flush (' + st.desc + ' ' + SUITS[suitOf(cards[0])] + ')');
    const counts = {};
    for (const r of rs) counts[r] = (counts[r] || 0) + 1;
    const groups = Object.entries(counts).map(([r, k]) => ({ r: +r, k })).sort((a, b) => b.k - a.k || b.r - a.r);
    if (groups[0].k === 4) return five(4, groups[0].r, 'Four of a Kind (' + RANK_PLURAL[groups[0].r] + ')');
    if (groups[0].k === 3 && groups[1].k === 2) return five(3, groups[0].r, 'Full House (' + RANK_PLURAL[groups[0].r] + ')');
    if (flush) {
      // Flush: compare highest rank, then next highest … down all 5 ranks; if all 5 ranks tie, the higher suit wins.
      const desc = rs.slice().sort((a, b) => b - a);
      let k = 0;
      for (const r of desc) k = k * 13 + r;
      return five(2, k * 4 + suitOf(cards[0]), 'Flush (' + SUITS[suitOf(cards[0])] + ', ' + RANKS[desc[0]] + '-high)');
    }
    if (st) return five(1, st.strength * 4 + suitOf(st.top), 'Straight (' + st.desc + ')');
    return null;
  }

  /** Does combo a beat combo b (the table)? b null = free lead, anything valid goes. */
  function beats(a, b) {
    if (!a) return false;
    if (!b) return true;
    if (a.n !== b.n) return false;
    if (a.type === 'five') return a.cat !== b.cat ? a.cat > b.cat : a.key > b.key;
    return a.key > b.key;
  }

  function whyInvalid(ids) {
    const n = ids.length;
    if (!n) return 'Select cards';
    if (n === 4) return '4 cards is not a hand (add a kicker for Four of a Kind)';
    if (n > 5) return n + ' cards is not a hand';
    if (n === 2) return 'A Pair needs 2 cards of the same rank';
    if (n === 3) return 'A Triple needs 3 cards of the same rank';
    if (n === 5) return 'Not a Straight, Flush, Full House, 4+1 or Straight Flush';
    return 'Not a valid hand';
  }

  /** Check a selection against the table. Returns {ok, combo, msg}. */
  function evaluate(ids, table, needs3D) {
    const combo = classify(ids);
    if (!combo) return { ok: false, combo: null, msg: whyInvalid(ids) };
    if (needs3D && !combo.cards.includes(THREE_D)) return { ok: false, combo, msg: combo.name + ' — opening play must include 3' + SUITS[0] };
    if (table && combo.n !== table.n) return { ok: false, combo, msg: combo.name + ' — table needs ' + TYPE_NAMES[table.type] };
    if (table && !beats(combo, table)) return { ok: false, combo, msg: combo.name + ' — does not beat ' + table.name };
    return { ok: true, combo, msg: combo.name };
  }

  // ---- combination enumeration (used by AI and Hint) ----
  function subsets(arr, k, start, cur, out) {
    if (cur.length === k) { out.push(cur.slice()); return; }
    for (let i = start; i <= arr.length - (k - cur.length); i++) { cur.push(arr[i]); subsets(arr, k, i + 1, cur, out); cur.pop(); }
  }
  function allCombos(hand) {
    const h = hand.slice().sort(byValue), out = [];
    for (const c of h) out.push(classify([c]));
    const byRank = {};
    for (const c of h) (byRank[rankOf(c)] = byRank[rankOf(c)] || []).push(c);
    for (const r in byRank) {
      const g = byRank[r];
      if (g.length >= 2) { const s = []; subsets(g, 2, 0, [], s); for (const x of s) out.push(classify(x)); }
      if (g.length >= 3) { const s = []; subsets(g, 3, 0, [], s); for (const x of s) out.push(classify(x)); }
    }
    if (h.length >= 5) { const s = []; subsets(h, 5, 0, [], s); for (const x of s) { const c = classify(x); if (c) out.push(c); } }
    return out;
  }
  const comboOrder = (a, b) => a.n - b.n || a.cat - b.cat || a.key - b.key;
  /** All legal plays, weakest first. */
  function legalPlays(hand, table, needs3D) {
    return allCombos(hand).filter(c => (!needs3D || c.cards.includes(THREE_D)) && beats(c, table)).sort((a, b) => table ? comboOrder(a, b) : (a.cat - b.cat || a.key - b.key || a.n - b.n));
  }

  // ---- AI ----
  /** Decide a move using only what that player may know: own hand, table, whether 3♦ is required, opponents' card counts (in turn order). */
  function aiChoose(hand, table, needs3D, oppCounts) {
    const cands = legalPlays(hand, table, needs3D);
    if (!cands.length) return null;
    const finish = cands.find(c => c.n === hand.length);
    if (finish) return finish.cards;
    oppCounts = oppCounts || [13, 13, 13];
    const minOpp = Math.min.apply(null, oppCounts), nextCount = oppCounts[0];
    const rc = {};
    for (const c of hand) rc[rankOf(c)] = (rc[rankOf(c)] || 0) + 1;
    const maxRank = c => Math.max.apply(null, c.cards.map(rankOf));
    const rankSum = c => c.cards.reduce((s, x) => s + rankOf(x), 0);
    const breaks = c => c.cards.some(x => rc[rankOf(x)] > c.cards.filter(y => rankOf(y) === rankOf(x)).length && c.type !== 'five') ? 1 : 0;
    const lowCount = minOpp <= 2;

    if (!table) {
      // Leading with free control (or the opening 3♦ turn): shed the most low cards, keep 2s and bombs.
      const fives = cands.filter(c => c.type === 'five' && (maxRank(c) <= 11 || hand.length <= 6 || needs3D || lowCount));
      if (fives.length) {
        fives.sort((a, b) => rankSum(a) - rankSum(b) || a.cat - b.cat);
        const f = fives[0];
        if (needs3D || f.cards.filter(x => rankOf(x) === 12).length === 0 || hand.length <= 6) return f.cards;
      }
      const low = hand.slice().sort(byValue)[0];
      const groups = cands.filter(c => (c.type === 'triple' || c.type === 'pair') && c.cards.includes(low));
      if (groups.length) { groups.sort((a, b) => b.n - a.n || a.key - b.key); return groups[0].cards; }
      if (nextCount === 1) { // never lead a low single into a player on 1 card
        const multi = cands.filter(c => c.n > 1).sort((a, b) => a.key - b.key);
        if (multi.length) return multi[0].cards;
        return [hand.slice().sort(byValue)[hand.length - 1]];
      }
      const singles = cands.filter(c => c.type === 'single');
      const lone = singles.filter(c => rc[rankOf(c.cards[0])] === 1);
      return (lone[0] || singles[0] || cands[0]).cards;
    }

    // Following: beat with the lowest winning combo, avoid breaking pairs/triples, save 2s / 2♠ / bombs unless someone is low.
    let pool = cands.slice();
    if (table.type === 'single' && nextCount === 1 || (table.type === 'single' && minOpp === 1)) {
      // block a player on their last card: play our highest single
      return pool[pool.length - 1].cards;
    }
    const nb = pool.filter(c => !breaks(c));
    if (nb.length) pool = nb;
    pool.sort(comboOrder);
    const pick = pool[0];
    const usesTwo = pick.cards.some(x => rankOf(x) === 12);
    const usesTopTwo = pick.cards.includes(TWO_S);
    const bomb = pick.type === 'five' && pick.cat >= 4 && table.cat < 4;
    if (!lowCount && hand.length > 4) {
      if (usesTopTwo && hand.length > 3) return null;           // don't waste 2♠ early
      if (usesTwo && hand.length > 7 && maxRank(table) < 9) return null; // don't spend a 2 on a small card early
      if (bomb && hand.length > 6) return null;                  // keep bombs for later
      if (pick.type === 'five' && maxRank(pick) === 12 && hand.length > 8) return null;
    }
    return pick.cards;
  }

  // ---- Chaos Mode (搞笑模式): AI trick choice ----
  /** Bot decides what to do when it earns Free Control in Chaos Mode. Uses only its own hand + opponents' card counts. */
  function aiTrick(hand, opps) {
    const targets = opps.filter(o => o.count > 0);
    if (!targets.length || !hand.length) return { type: 'trickSkip' };
    const fewest = targets.slice().sort((a, b) => a.count - b.count || a.seat - b.seat)[0];
    const low = hand.slice().sort(byValue)[0];
    const rc = {}; for (const c of hand) rc[rankOf(c)] = (rc[rankOf(c)] || 0) + 1;
    const alone = rc[rankOf(low)] === 1 && rankOf(low) < 11;   // a weak lone low card is worth dumping
    const giveAway = rankOf(low) <= 5;
    const r = Math.random();
    if (fewest.count <= 2 && r < 0.7) return { type: 'trickPeek', target: fewest.seat };            // spy on whoever is about to go out
    if (alone && giveAway && r < 0.6) {
      const weakest = hand.filter(c => rankOf(c) === rankOf(low)).sort(byValue)[0];
      return { type: 'trickSwap', target: fewest.seat, card: weakest };
    }
    if (r < 0.3) return { type: 'trickPeek', target: targets[Math.floor(Math.random() * targets.length)].seat };
    if (r < 0.6) return { type: 'trickSwap', target: fewest.seat, card: low };
    return { type: 'trickSkip' };
  }

  // ---- scoring ----
  function penalty(cardsLeft) {
    if (cardsLeft <= 0) return { mult: 0, pts: 0, label: '' };
    if (cardsLeft === 13) return { mult: 3, pts: cardsLeft * 3, label: '\u00d73 Triple (\u70923)' };
    if (cardsLeft >= 10) return { mult: 2, pts: cardsLeft * 2, label: '\u00d72 Double (\u70922)' };
    return { mult: 1, pts: cardsLeft, label: '\u00d71' };
  }

  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // ---- host-authoritative game ----
  class Game {
    constructor(opts) {
      opts = opts || {};
      this.rng = opts.rng || Math.random;
      const names = opts.names || ['You', 'Ah Beng', 'Mei Ling', 'Uncle Lim'];
      const bots = opts.bots || [false, true, true, true];
      this.chaos = !!opts.chaos;
      this.state = {
        seats: names.map((nm, i) => ({ name: nm, bot: !!bots[i], connected: true, hand: [], score: 0 })),
        round: 0, turn: 0, table: null, lastPlayer: null, passes: 0, passed: [false, false, false, false],
        needs3D: true, over: false, result: null, seq: 0, ev: null, log: [], history: [],
        pendingTrick: null, trickUsed: false, peek: null, swaps: [], trickSeq: 0
      };
      this.deal();
    }
    deal(deck) {
      const S = this.state;
      if (!deck) { deck = []; for (let i = 0; i < 52; i++) deck.push(i); for (let i = 51; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; } }
      S.round++;
      S.seats.forEach((s, i) => { s.hand = deck.slice(i * 13, i * 13 + 13).sort(byValue); s.played = 0; });
      S.turn = S.seats.findIndex(s => s.hand.includes(THREE_D));
      S.table = null; S.lastPlayer = null; S.passes = 0; S.passed = [false, false, false, false];
      S.needs3D = true; S.over = false; S.result = null; S.log = []; S.history = [];
      S.pendingTrick = null; S.trickUsed = false; S.peek = null; S.swaps = [];
      this.event('deal', S.turn, null);
      this.logLine(S.seats[S.turn].name + ' holds 3' + SUITS[0] + ' and leads.');
    }
    event(kind, seat, combo, extra) { const S = this.state; S.seq++; S.ev = Object.assign({ seq: S.seq, kind, seat, cards: combo ? combo.cards.slice() : null, name: combo ? combo.name : '', cat: combo ? combo.cat : 0, type: combo ? combo.type : '' }, extra || {}); }
    logLine(t) { const L = this.state.log; L.push(t); if (L.length > 40) L.shift(); }
    legal(seat, ids) {
      const S = this.state;
      if (S.over) return { ok: false, msg: 'The round is over' };
      if (seat !== S.turn) return { ok: false, msg: 'Not your turn' };
      if (S.pendingTrick !== null) return { ok: false, msg: 'Choose your Chaos trick first (Peek, Swap or Skip)' };
      if (!Array.isArray(ids) || !ids.every(c => S.seats[seat].hand.includes(c))) return { ok: false, msg: 'You do not hold those cards' };
      return evaluate(ids, S.table, S.needs3D);
    }
    act(seat, a) {
      if (!a || typeof a !== 'object') return { ok: false, msg: 'bad action' };
      if (a.type === 'play') return this.play(seat, a.cards);
      if (a.type === 'pass') return this.pass(seat);
      if (a.type === 'trickSkip' || a.type === 'trickPeek' || a.type === 'trickSwap') return this.trick(seat, a);
      return { ok: false, msg: 'unknown action' };
    }
    play(seat, ids) {
      const S = this.state, chk = this.legal(seat, ids);
      if (!chk.ok) return chk;
      const p = S.seats[seat];
      p.hand = p.hand.filter(c => !chk.combo.cards.includes(c));
      p.played++;
      S.peek = null; S.swaps = [];
      S.table = chk.combo; S.table.seat = seat; S.lastPlayer = seat; S.passes = 0; S.needs3D = false;
      S.passed = [false, false, false, false];
      S.history.push({ seat, cards: chk.combo.cards.slice(), name: chk.combo.name });
      this.logLine(p.name + ' played ' + chk.combo.name + ' [' + chk.combo.cards.map(label).join(' ') + ']');
      if (!p.hand.length) { this.event('play', seat, chk.combo); this.finish(seat); return { ok: true, combo: chk.combo, won: true }; }
      S.turn = (seat + 1) % 4;
      this.event('play', seat, chk.combo);
      return { ok: true, combo: chk.combo };
    }
    pass(seat) {
      const S = this.state;
      if (S.over) return { ok: false, msg: 'The round is over' };
      if (seat !== S.turn) return { ok: false, msg: 'Not your turn' };
      if (S.pendingTrick !== null) return { ok: false, msg: 'Choose your Chaos trick first (Peek, Swap or Skip)' };
      if (!S.table) return { ok: false, msg: S.needs3D ? 'You must open with 3' + SUITS[0] : 'You have free control — lead any hand' };
      S.passes++; S.passed[seat] = true;
      this.logLine(S.seats[seat].name + ' passed.');
      if (S.passes >= 3) {
        S.turn = S.lastPlayer; S.table = null; S.passes = 0; S.passed = [false, false, false, false];
        this.logLine('All passed — ' + S.seats[S.turn].name + ' has free control.');
        if (this.chaos && S.seats[S.turn].hand.length > 0) {
          S.pendingTrick = S.turn; S.trickUsed = false; S.peek = null; S.swaps = []; S.trickSeq++;
          this.logLine('Chaos: ' + S.seats[S.turn].name + ' may Peek, Swap or Skip before leading.');
          this.event('trickOffer', S.turn, null);
        } else this.event('clear', S.turn, null);
      } else {
        S.turn = (seat + 1) % 4;
        this.event('pass', seat, null);
      }
      return { ok: true };
    }
    /** Chaos Mode trick resolution for the seat that just won Free Control. */
    trick(seat, a) {
      const S = this.state;
      if (!this.chaos) return { ok: false, msg: 'Chaos Mode is off' };
      if (S.over) return { ok: false, msg: 'The round is over' };
      if (S.pendingTrick === null || S.pendingTrick !== seat) return { ok: false, msg: 'No Chaos trick available for you right now' };
      if (a.type === 'trickSkip') {
        S.pendingTrick = null;
        this.event('trickSkip', seat, null);
        return { ok: true };
      }
      const target = Number(a.target);
      if (!(target >= 0 && target < 4) || target === seat || target !== Math.floor(target)) return { ok: false, msg: 'Pick an opponent' };
      const me = S.seats[seat], op = S.seats[target];
      if (!op.hand.length) return { ok: false, msg: op.name + ' has no cards left' };
      if (a.type === 'trickPeek') {
        const pool = op.hand.slice();
        for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
        const cards = pool.slice(0, 3).sort(byValue);
        S.peek = { by: seat, target, cards, id: S.trickSeq };
        S.trickUsed = true;
        S.pendingTrick = null;
        this.logLine(me.name + ' secretly peeked at ' + op.name + "'s cards.");
        this.event('trickPeek', seat, null, { target });
        return { ok: true };
      }
      const card = Number(a.card);
      if (!me.hand.includes(card)) return { ok: false, msg: 'Pick 1 card from your own hand to give away' };
      const got = op.hand[Math.floor(this.rng() * op.hand.length)];
      me.hand = me.hand.filter(c => c !== card).concat([got]).sort(byValue);
      op.hand = op.hand.filter(c => c !== got).concat([card]).sort(byValue);
      S.swaps = [{ seat, other: target, gave: card, got, id: S.trickSeq }, { seat: target, other: seat, gave: got, got: card, id: S.trickSeq, victim: true }];
      S.trickUsed = true;
      S.pendingTrick = null;
      S.peek = null;
      this.logLine(me.name + ' swapped a card with ' + op.name + '.');
      this.event('trickSwap', seat, null, { target });
      return { ok: true };
    }
    finish(winner) {
      const S = this.state;
      S.over = true;
      const rows = S.seats.map((s, i) => { const left = s.hand.length, pen = penalty(left); return { seat: i, name: s.name, left, mult: pen.mult, label: pen.label, penalty: pen.pts, delta: -pen.pts, hand: s.hand.slice() }; });
      const total = rows.reduce((a, r) => a + r.penalty, 0);
      rows[winner].delta = total;
      rows.forEach(r => { S.seats[r.seat].score += r.delta; r.total = S.seats[r.seat].score; });
      S.result = { winner, rows, round: S.round, pot: total };
      this.logLine(S.seats[winner].name + ' wins the round and collects ' + total + '.');
      this.event('win', winner, null);
    }
    nextRound() { if (!this.state.over) return false; this.deal(); return true; }
    botMove(seat) {
      const S = this.state, me = S.seats[seat];
      if (S.pendingTrick === seat) {
        const opps = [1, 2, 3].map(k => ({ seat: (seat + k) % 4, count: S.seats[(seat + k) % 4].hand.length }));
        return aiTrick(me.hand, opps);
      }
      const opp = [1, 2, 3].map(k => S.seats[(seat + k) % 4].hand.length);
      const pick = aiChoose(me.hand, S.table, S.needs3D, opp);
      return pick ? { type: 'play', cards: pick } : { type: 'pass' };
    }
    /** Sanitised per-seat view: own hand only, card counts for everyone else. Result reveals hands only after the round ends. */
    viewFor(seat) {
      const S = this.state;
      return {
        me: seat, chaos: this.chaos, pendingTrick: S.pendingTrick, trickUsed: S.trickUsed, trickSeq: S.trickSeq,
        peek: S.peek && S.peek.by === seat ? { target: S.peek.target, cards: S.peek.cards.slice(), id: S.peek.id } : null,
        swap: (S.swaps.find(x => x.seat === seat)) ? Object.assign({}, S.swaps.find(x => x.seat === seat)) : null,
        round: S.round, turn: S.turn, needs3D: S.needs3D, over: S.over, passes: S.passes, passed: S.passed.slice(), lastPlayer: S.lastPlayer,
        table: S.table ? { type: S.table.type, n: S.table.n, cat: S.table.cat, key: S.table.key, name: S.table.name, short: S.table.short, cards: S.table.cards.slice(), seat: S.table.seat } : null,
        seats: S.seats.map((s, i) => ({ name: s.name, bot: s.bot, connected: s.connected, count: s.hand.length, score: s.score, hand: i === seat ? s.hand.slice() : null })),
        ev: S.ev ? Object.assign({}, S.ev) : null, seq: S.seq, log: S.log.slice(-12),
        result: S.over && S.result ? JSON.parse(JSON.stringify(S.result)) : null
      };
    }
  }

  return { RANKS, SUITS, SUIT_NAMES, RANK_NAMES, RANK_PLURAL, CAT_NAMES, SEAT_WINDS, THREE_D, TWO_S, rankOf, suitOf, label, parse, parseAll, byValue, bySuit,
    classify, beats, evaluate, allCombos, legalPlays, aiChoose, aiTrick, penalty, Game, mulberry32 };
});
