/* Chor Dai Di — Chat Room with text, quick reactions and voice messages. window.CDDChat
 * Transport is provided by app.js through CDDChat.init({...}); chat never touches game state. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const MAX_TEXT = 300, MAX_HISTORY = 80, MAX_AUDIO_B64 = 512 * 1024, MAX_REC_MS = 15000, MIN_REC_MS = 400;
  const QUICK = ['快点!', '大D!', '哈哈哈', '被炒了!', 'Nice!', '😂', '👍', '😭'];
  const SEAT_COLORS = ['#f2c14e', '#6fc3ff', '#ff8fa3', '#8fe3b0'];
  const C = window.CDDChat = {
    msgs: [], open: false, unread: 0, autoplay: true, rec: null, recStream: null, recChunks: [], recStart: 0, recTimer: null, recCancelled: false,
    playing: null, api: null, seq: 0, queue: [], pillTimer: null, urls: {}, err: ''
  };
  C.blocked = false; C.playLog = []; C.unlocked = false; C.player = null;
  try { const v = localStorage.getItem('cdd-chat-autoplay'); C.autoplay = v === null ? true : v === '1'; } catch (e) {}
  // 50 ms silent WAV used to unlock the audio element inside a user gesture (iOS Safari / autoplay policies)
  const SILENT = 'data:audio/wav;base64,UklGRmQGAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

  const fmt = s => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const hhmm = ts => { const d = new Date(ts || Date.now()); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const clean = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

  /** Validate + normalise a chat message (used on every side; the host is authoritative for name/seat). Returns null if invalid. */
  C.sanitize = function (m) {
    if (!m || typeof m !== 'object') return null;
    const kind = m.kind === 'voice' ? 'voice' : m.kind === 'text' ? 'text' : null;
    if (!kind) return null;
    const out = { id: clean(m.id).slice(0, 40) || ('m' + Date.now() + Math.random().toString(36).slice(2, 7)), from: clean(m.from).slice(0, 14) || 'Player',
      seat: Number.isInteger(m.seat) && m.seat >= 0 && m.seat < 4 ? m.seat : 0, kind, ts: Number.isFinite(m.ts) ? m.ts : Date.now() };
    if (kind === 'text') { out.text = clean(m.text).trim().slice(0, MAX_TEXT); if (!out.text) return null; }
    else {
      if (typeof m.audio !== 'string' || !m.audio.length || m.audio.length > MAX_AUDIO_B64 || !/^[A-Za-z0-9+/=]+$/.test(m.audio)) return null;
      out.audio = m.audio; out.mime = typeof m.mime === 'string' && /^audio\/[\w.+;-]*(codecs=[\w.,"]+)?$/i.test(m.mime.replace(/\s/g, '')) ? m.mime.slice(0, 60) : '';
      out.dur = Math.max(0, Math.min(20, Number(m.dur) || 0));
    }
    return out;
  };

  // ---------- UI ----------
  function build() {
    const root = document.createElement('div');
    root.id = 'chatRoot';
    root.innerHTML =
      '<button id="chatFabLobby" class="chat-fab hidden" type="button" title="Chat">💬 Chat<span class="chat-badge hidden">0</span></button>' +
      '<button id="chatPill" class="chat-pill hidden" type="button"></button>' +
      '<button id="voiceTapBanner" class="voice-tap hidden" type="button">🔊 Tap to play incoming voice</button>' +
      '<aside id="chatDrawer" class="chat-drawer" aria-label="Chat room" aria-hidden="true">' +
        '<div class="chat-head"><span class="chat-title">💬 Chat Room</span><label class="chat-auto" title="Play incoming voice messages automatically"><input type="checkbox" id="chatAuto"> Auto-play voice</label><button id="chatClose" class="chat-x" type="button" aria-label="Close chat">✕</button></div>' +
        '<div id="chatList" class="chat-list" aria-live="polite"></div>' +
        '<div id="chatQuick" class="chat-quick"></div>' +
        '<div id="chatErr" class="chat-err hidden" role="alert"></div>' +
        '<div class="chat-input-row" id="chatInputRow"><button id="chatMic" class="chat-mic" type="button" title="Record a voice message">🎤</button>' +
          '<input id="chatInput" maxlength="' + MAX_TEXT + '" placeholder="Type a message…" autocomplete="off" enterkeyhint="send"><button id="chatSend" class="chat-send" type="button">Send</button></div>' +
        '<div class="chat-rec-row hidden" id="chatRecRow"><span class="rec-dot"></span><span id="chatRecTime" class="rec-time">0:00 / 0:15</span><span class="rec-label">Recording…</span>' +
          '<button id="chatRecCancel" class="chat-cancel" type="button">Cancel</button><button id="chatRecSend" class="chat-send" type="button">Send ➤</button></div>' +
      '</aside>';
    document.body.appendChild(root);
    const q = $('chatQuick');
    for (const t of QUICK) { const b = document.createElement('button'); b.type = 'button'; b.className = 'quick-btn'; b.textContent = t; b.onclick = () => sendText(t); q.appendChild(b); }
    $('chatAuto').checked = C.autoplay;
    $('chatAuto').onchange = e => { C.autoplay = e.target.checked; if (!C.autoplay) { C.queue = []; hideTapBanner(); } else playQueue(); try { localStorage.setItem('cdd-chat-autoplay', C.autoplay ? '1' : '0'); } catch (x) {} };
    $('chatClose').onclick = () => setOpen(false);
    $('chatFabLobby').onclick = () => setOpen(!C.open);
    $('chatPill').onclick = () => setOpen(true);
    $('voiceTapBanner').onclick = onTapBanner;
    for (const ev of ['pointerdown', 'touchend', 'keydown']) document.addEventListener(ev, unlockPlayback, { capture: true, passive: true });
    $('chatSend').onclick = () => { sendText($('chatInput').value); };
    $('chatInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sendText($('chatInput').value); } e.stopPropagation(); });
    $('chatMic').onclick = startRec;
    $('chatRecSend').onclick = () => stopRec(true);
    $('chatRecCancel').onclick = () => stopRec(false);
    $('chatList').addEventListener('click', e => { const b = e.target.closest('.voice-play'); if (b) togglePlay(b.dataset.id); });
    // HUD chat button (game screen)
    const hud = document.querySelector('.hud-right');
    const hb = document.createElement('button'); hb.id = 'chatBtnHud'; hb.className = 'icon-btn chat-hud-btn'; hb.title = 'Chat'; hb.type = 'button';
    hb.innerHTML = '💬<span class="chat-badge hidden">0</span>'; hb.onclick = () => setOpen(!C.open);
    hud.insertBefore(hb, hud.firstChild);
    renderList();
  }
  function buttons() { return [$('chatBtnHud'), $('chatFabLobby')]; }
  function updateBadges() {
    for (const b of buttons()) { const bd = b.querySelector('.chat-badge'); bd.textContent = C.unread > 99 ? '99+' : String(C.unread); bd.classList.toggle('hidden', C.unread === 0); }
  }
  function syncFab() {
    const lobby = !$('screen-lobby').classList.contains('hidden'), title = !$('screen-title').classList.contains('hidden');
    $('chatFabLobby').classList.toggle('hidden', !lobby);
    if (title && C.open) setOpen(false);
    if (title) { $('chatPill').classList.add('hidden'); }
  }
  function setOpen(o) {
    C.open = !!o;
    $('chatDrawer').classList.toggle('open', C.open); $('chatDrawer').setAttribute('aria-hidden', C.open ? 'false' : 'true');
    document.body.classList.toggle('chat-open', C.open);
    if (C.open) { C.unread = 0; updateBadges(); $('chatPill').classList.add('hidden'); scrollBottom(); if (window.innerWidth > 900) setTimeout(() => $('chatInput').focus({ preventScroll: true }), 250); }
    else if (C.rec) stopRec(false);
  }
  C.setOpen = setOpen;
  function scrollBottom() { const l = $('chatList'); l.scrollTop = l.scrollHeight; }
  function showErr(msg) { const e = $('chatErr'); e.textContent = msg; e.classList.remove('hidden'); clearTimeout(C.errT); C.errT = setTimeout(() => e.classList.add('hidden'), 6000); }

  function me() { return C.api ? C.api.me() : { seat: 0, name: 'You' }; }
  function isMine(m) { const x = me(); return C.api && C.api.online() ? m.seat === x.seat : m.mine === true; }

  function renderList() {
    const list = $('chatList');
    list.textContent = '';
    if (!C.msgs.length) { const p = document.createElement('div'); p.className = 'chat-empty'; p.textContent = C.api && C.api.online() ? 'Say hi to the table! 👋' : 'Solo test chat — try text, quick phrases or 🎤 voice.'; list.appendChild(p); return; }
    for (const m of C.msgs) list.appendChild(renderMsg(m));
    scrollBottom();
  }
  function renderMsg(m) {
    const mine = isMine(m);
    const row = document.createElement('div'); row.className = 'chat-msg' + (mine ? ' mine' : ''); row.dataset.id = m.id;
    const meta = document.createElement('div'); meta.className = 'chat-meta';
    const nm = document.createElement('span'); nm.className = 'chat-name'; nm.textContent = mine ? 'You' : m.from; nm.style.color = mine ? '#ffe28a' : SEAT_COLORS[m.seat] || '#fff';
    const tm = document.createElement('span'); tm.className = 'chat-time'; tm.textContent = hhmm(m.ts);
    meta.appendChild(nm); meta.appendChild(tm); row.appendChild(meta);
    const bub = document.createElement('div'); bub.className = 'chat-bubble' + (m.kind === 'voice' ? ' voice' : '');
    if (m.kind === 'text') bub.textContent = m.text; // textContent: user text is never parsed as HTML
    else {
      const pb = document.createElement('button'); pb.type = 'button'; pb.className = 'voice-play'; pb.dataset.id = m.id; pb.textContent = '▶'; pb.setAttribute('aria-label', 'Play voice message');
      const bar = document.createElement('div'); bar.className = 'voice-bar'; const fill = document.createElement('div'); fill.className = 'voice-fill'; bar.appendChild(fill);
      const dl = document.createElement('span'); dl.className = 'voice-dur'; dl.textContent = fmt(m.dur);
      const ic = document.createElement('span'); ic.className = 'voice-ic'; ic.textContent = '🎤';
      bub.appendChild(pb); bub.appendChild(bar); bub.appendChild(dl); bub.appendChild(ic);
    }
    row.appendChild(bub);
    return row;
  }

  function showPill(m) {
    if (C.open) return;
    const pill = $('chatPill');
    pill.textContent = '';
    const s = document.createElement('span');
    const who = isMine(m) ? 'You' : m.from;
    s.textContent = m.kind === 'voice' ? '🎤 ' + who + ' sent a voice message (' + Math.max(1, Math.round(m.dur)) + 's)' : '💬 ' + who + ': ' + (m.text.length > 40 ? m.text.slice(0, 40) + '…' : m.text);
    pill.appendChild(s);
    pill.classList.remove('hidden');
    clearTimeout(C.pillTimer); C.pillTimer = setTimeout(() => pill.classList.add('hidden'), 4500);
  }

  /** Add a message to the local history (deduped by id). */
  C.receive = function (raw, opts) {
    const m = C.sanitize(raw); if (!m) return;
    if (raw && raw.mine) m.mine = true;
    if (C.msgs.some(x => x.id === m.id)) return;
    C.msgs.push(m);
    while (C.msgs.length > MAX_HISTORY) { const old = C.msgs.shift(); dropUrl(old.id); }
    renderList();
    const silent = opts && opts.history;
    if (!silent && !isMine(m)) {
      if (!C.open) { C.unread++; updateBadges(); showPill(m); }
      if (m.kind === 'voice' && C.autoplay) C.queue.push(m.id);
      if (m.kind === 'text' && C.api && C.api.sound) C.api.sound('chat');
      if (m.kind === 'voice' && C.api && C.api.sound) C.api.sound('chat');
    }
    playQueue();
  };
  C.setHistory = function (arr) {
    if (!Array.isArray(arr)) return;
    for (const raw of arr) { const m = C.sanitize(raw); if (m && !C.msgs.some(x => x.id === m.id)) { if (raw.mine) m.mine = true; C.msgs.push(m); } }
    C.msgs.sort((a, b) => a.ts - b.ts);
    while (C.msgs.length > MAX_HISTORY) { const old = C.msgs.shift(); dropUrl(old.id); }
    renderList();
  };
  C.reset = function () { stopAllAudio(); C.blocked = false; hideTapBanner(); for (const id of Object.keys(C.urls)) dropUrl(id); C.msgs = []; C.unread = 0; C.queue = []; updateBadges(); renderList(); setOpen(false); $('chatPill').classList.add('hidden'); };

  // ---------- sending ----------
  function newId() { C.seq++; return (C.api ? C.api.tag() : 'l') + '-' + Date.now().toString(36) + '-' + C.seq; }
  function dispatch(m) {
    const mode = C.api ? C.api.mode() : 'solo';
    if (mode === 'guest') { C.api.sendToHost({ t: 'chat', msg: m }); return; }   // host echoes the canonical message back
    if (mode !== 'host') m.mine = true;
    if (mode === 'host') { m = C.api.hostCanonical(m, 0); C.api.broadcast(m); }
    C.receive(m);
  }
  function sendText(text) {
    text = clean(text).trim().slice(0, MAX_TEXT);
    if (!text) return;
    const x = me();
    dispatch({ id: newId(), from: x.name, seat: x.seat, kind: 'text', text, ts: Date.now() });
    $('chatInput').value = '';
    if (C.api && C.api.sound) C.api.sound('tick');
  }
  C.sendText = sendText;

  // ---------- recording ----------
  function pickMime() {
    const list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4'];
    if (typeof MediaRecorder === 'undefined') return '';
    for (const t of list) { try { if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) return t; } catch (e) {} }
    return '';
  }
  async function startRec() {
    if (C.rec) return;
    if (C.api && C.api.unlock) C.api.unlock();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      showErr('🎤 Voice messages are not supported in this browser' + (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1' ? ' (needs HTTPS)' : '') + '. Text chat still works.');
      return;
    }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) {
      const n = e && e.name;
      showErr(n === 'NotAllowedError' || n === 'SecurityError' ? '🎤 Microphone permission denied. Allow microphone access for this site to send voice messages.' : n === 'NotFoundError' ? '🎤 No microphone found.' : '🎤 Could not start the microphone (' + (n || 'error') + ').');
      return;
    }
    let rec;
    const mime = pickMime();
    try { rec = new MediaRecorder(stream, Object.assign(mime ? { mimeType: mime } : {}, { audioBitsPerSecond: 24000 })); }
    catch (e) { try { rec = new MediaRecorder(stream); } catch (e2) { stream.getTracks().forEach(t => t.stop()); showErr('🎤 Recording is not supported in this browser.'); return; } }
    C.rec = rec; C.recStream = stream; C.recChunks = []; C.recCancelled = false; C.recStart = Date.now(); C.recMime = rec.mimeType || mime || '';
    rec.ondataavailable = e => { if (e.data && e.data.size) C.recChunks.push(e.data); };
    rec.onstop = onRecStop;
    try { rec.start(250); } catch (e) { rec.start(); }
    $('chatInputRow').classList.add('hidden'); $('chatRecRow').classList.remove('hidden');
    const tick = () => { const el = (Date.now() - C.recStart) / 1000; $('chatRecTime').textContent = fmt(Math.min(15, el)) + ' / 0:15'; if (el * 1000 >= MAX_REC_MS) stopRec(true); };
    tick(); C.recTimer = setInterval(tick, 200);
  }
  function stopRec(send) {
    if (!C.rec) return;
    C.recCancelled = !send;
    clearInterval(C.recTimer);
    try { if (C.rec.state !== 'inactive') C.rec.stop(); else onRecStop(); } catch (e) { onRecStop(); }
  }
  function blobToB64(blob) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });
  }
  async function onRecStop() {
    const rec = C.rec; if (!rec) return;
    C.rec = null;
    const dur = Math.min(15, (Date.now() - C.recStart) / 1000);
    if (C.recStream) { C.recStream.getTracks().forEach(t => t.stop()); C.recStream = null; }
    $('chatRecRow').classList.add('hidden'); $('chatInputRow').classList.remove('hidden');
    const chunks = C.recChunks; C.recChunks = [];
    if (C.recCancelled) return;
    if (dur * 1000 < MIN_REC_MS) { showErr('🎤 Too short — record at least half a second.'); return; }
    const type = (chunks[0] && chunks[0].type) || C.recMime || 'audio/webm';
    const blob = new Blob(chunks, { type });
    if (!blob.size) { showErr('🎤 Nothing was recorded. Please try again.'); return; }
    let b64;
    try { b64 = await blobToB64(blob); } catch (e) { showErr('🎤 Could not process the recording.'); return; }
    if (b64.length > MAX_AUDIO_B64) { showErr('🎤 Voice message is too large to send.'); return; }
    const x = me();
    C.lastVoice = { mime: type, bytes: blob.size, dur };
    dispatch({ id: newId(), from: x.name, seat: x.seat, kind: 'voice', audio: b64, mime: type, dur: Math.round(dur * 10) / 10, ts: Date.now() });
  }

  // ---------- playback ----------
  function urlFor(m) {
    if (C.urls[m.id]) return C.urls[m.id];
    const bin = atob(m.audio), arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([arr], { type: m.mime || 'audio/webm' }));
    C.urls[m.id] = url; return url;
  }
  function dropUrl(id) { if (C.urls[id]) { try { URL.revokeObjectURL(C.urls[id]); } catch (e) {} delete C.urls[id]; } }
  function bubbleFor(id) { return $('chatList').querySelector('.chat-msg[data-id="' + CSS.escape(id) + '"]'); }
  function stopAllAudio() { if (C.playing) { try { C.playing.audio.pause(); } catch (e) {} setBtn(C.playing.id, false, 0); C.playing = null; } }
  function setBtn(id, playing, prog) {
    const row = bubbleFor(id); if (!row) return;
    const b = row.querySelector('.voice-play'); if (b) { b.textContent = playing ? '⏸' : '▶'; b.classList.toggle('playing', playing); }
    const f = row.querySelector('.voice-fill'); if (f && prog !== undefined) f.style.width = Math.round(Math.max(0, Math.min(1, prog)) * 100) + '%';
    row.querySelector('.chat-bubble').classList.toggle('is-playing', playing);
  }
  function player() { // one reused <audio> element; unlocked on the first user gesture so later auto-play is allowed
    if (!C.player) {
      const a = document.createElement('audio'); a.id = 'chatVoicePlayer'; a.setAttribute('playsinline', ''); a.preload = 'auto'; a.style.display = 'none';
      document.body.appendChild(a); C.player = a;
      a.onended = () => { const p = C.playing; if (!p) return; setBtn(p.id, false, 0); C.playing = null; C.playLog.push({ id: p.id, ev: 'end', t: Date.now(), auto: p.auto }); playQueue(); };
      a.onerror = () => { const p = C.playing; if (!p) return; setBtn(p.id, false, 0); C.playing = null; if (!p.auto) showErr('Could not play this voice message.'); playQueue(); };
      a.ontimeupdate = () => { const p = C.playing; if (!p) return; const m = C.msgs.find(x => x.id === p.id) || {}; const total = (isFinite(a.duration) && a.duration > 0 ? a.duration : m.dur) || 1; setBtn(p.id, true, a.currentTime / total); };
    }
    return C.player;
  }
  function unlockPlayback() {
    const a = player();
    if (C.unlocked || C.playing) return;
    try {
      a.src = SILENT; a.muted = false;
      const pr = a.play();
      if (pr && pr.then) pr.then(() => { C.unlocked = true; if (!C.playing) { try { a.pause(); } catch (e) {} } if (C.blocked) { C.blocked = false; hideTapBanner(); playQueue(); } }, () => {});
      else C.unlocked = true;
    } catch (e) {}
  }
  C.unlockPlayback = unlockPlayback;
  function showTapBanner() { const b = $('voiceTapBanner'); if (b) b.classList.remove('hidden'); }
  function hideTapBanner() { const b = $('voiceTapBanner'); if (b) b.classList.add('hidden'); }
  function play(id, auto) {
    const m = C.msgs.find(x => x.id === id); if (!m || m.kind !== 'voice') return Promise.resolve(false);
    if (C.playing && C.playing.id === id) { // pause
      try { C.playing.audio.pause(); } catch (e) {}
      setBtn(id, false); C.playing = null; playQueue(); return Promise.resolve(false);
    }
    stopAllAudio();
    let url; try { url = urlFor(m); } catch (e) { showErr('Could not decode this voice message.'); return Promise.resolve(false); }
    const a = player();
    C.playing = { id, audio: a, auto: !!auto };
    try { a.src = url; a.currentTime = 0; } catch (e) {}
    C.lastPlay = { id, ok: null };
    let pr;
    try { pr = a.play(); } catch (e) { pr = Promise.reject(e); }
    if (!pr || !pr.then) pr = Promise.resolve();
    return pr.then(() => { if (C.playing && C.playing.id === id) { setBtn(id, true, 0); C.playLog.push({ id, ev: 'start', t: Date.now(), auto: !!auto }); } C.lastPlay.ok = true; C.unlocked = true; return true; }, err => {
      C.lastPlay.ok = false; C.lastPlay.err = err && err.name; setBtn(id, false, 0);
      if (C.playing && C.playing.id === id) C.playing = null;
      if (auto && err && (err.name === 'NotAllowedError')) { // blocked by autoplay policy: keep it queued and ask for one tap
        if (C.msgs.some(x => x.id === id) && !C.queue.includes(id)) C.queue.unshift(id);
        C.blocked = true; showTapBanner();
      } else {
        if (!auto) showErr('Playback was blocked by the browser — tap ▶ again.');
        setTimeout(playQueue, 0);
      }
      return false;
    });
  }
  function onTapBanner() {
    hideTapBanner(); C.blocked = false;
    if (C.api && C.api.unlock) C.api.unlock();
    playQueue();
  }
  function togglePlay(id) { if (C.api && C.api.unlock) C.api.unlock(); hideTapBanner(); C.blocked = false; play(id, false); }
  // Sequential queue: the next incoming voice clip starts only after the current one ends (never overlaps).
  function playQueue() {
    if (C.playing || C.blocked || !C.queue.length) return;
    while (C.queue.length) { const id = C.queue.shift(); if (C.msgs.some(x => x.id === id)) { play(id, true); return; } }
  }

  C.init = function (api) {
    C.api = api;
    build();
    const mo = new MutationObserver(syncFab);
    for (const s of document.querySelectorAll('.screen')) mo.observe(s, { attributes: true, attributeFilter: ['class'] });
    syncFab();
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && C.open) setOpen(false); });
  };
})();
