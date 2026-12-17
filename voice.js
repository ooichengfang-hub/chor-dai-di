/* Chor Dai Di — Live Voice channel (Discord-style, always-on) over PeerJS media calls. window.CDDVoice
 * Full mesh of up to 4 players. The host keeps the voice roster and broadcasts it; media flows peer-to-peer.
 * Mesh rule: of two players in the roster, the one with the lexicographically larger peerId calls the smaller one. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const V = window.CDDVoice = {
    joined: false, joining: false, muted: false, stream: null, roster: [], calls: {}, audios: {}, pending: [], levels: {}, speaking: {},
    api: null, meterTimer: null, ctx: null, analysers: {}, notice: '', sources: {}
  };
  const SPEAK_TH = 0.035;

  function api() { return V.api || {}; }
  function mode() { return api().mode ? api().mode() : null; }
  function online() { const m = mode(); return m === 'host' || m === 'guest'; }
  function myPeer() { return api().peer ? api().peer() : null; }
  function myId() { const p = myPeer(); return p ? p.id : null; }
  function mySeat() { return api().seat ? api().seat() : 0; }
  function myName() { return api().name ? api().name() : 'You'; }
  function toast(t, ms) { if (api().toast) api().toast(t, ms); }

  // ---------- UI ----------
  function build() {
    const hud = document.querySelector('.hud-right');
    const hb = document.createElement('button'); hb.id = 'voiceBtnHud'; hb.className = 'icon-btn voice-btn'; hb.type = 'button'; hb.title = 'Live Voice (Discord-style)';
    hb.innerHTML = '🎙️<span class="voice-lbl"> Voice</span>';
    const chatHud = $('chatBtnHud');
    hud.insertBefore(hb, chatHud ? chatHud.nextSibling : hud.firstChild);
    hb.onclick = togglePanel;

    const lb = document.createElement('button'); lb.id = 'voiceFabLobby'; lb.className = 'voice-fab hidden'; lb.type = 'button'; lb.title = 'Live Voice (Discord-style)';
    lb.innerHTML = '🎙️ Live Voice'; lb.onclick = togglePanel;
    document.body.appendChild(lb);

    const head = document.querySelector('#chatDrawer .chat-head');
    if (head) { const cb = document.createElement('button'); cb.id = 'voiceBtnChat'; cb.className = 'voice-chat-btn'; cb.type = 'button'; cb.title = 'Live Voice (Discord-style)'; cb.textContent = '🎙️'; cb.onclick = togglePanel; head.insertBefore(cb, head.querySelector('.chat-auto')); }

    const panel = document.createElement('div'); panel.id = 'voicePanel'; panel.className = 'voice-panel hidden'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Live Voice');
    panel.innerHTML = '<div class="vp-title">🎙️ Live Voice <small>即时语音</small></div><div id="voicePanelInfo" class="vp-info"></div><div id="voicePanelMembers" class="vp-members"></div>' +
      '<div class="vp-btns"><button id="voiceJoinBtn" class="btn small gold" type="button">Join Live Voice</button><button id="voicePanelClose" class="btn small" type="button">Close</button></div><div id="voiceNotice" class="vp-notice hidden" role="alert"></div>';
    document.body.appendChild(panel);
    $('voiceJoinBtn').onclick = () => { if (V.joined) leave(); else join(); };
    $('voicePanelClose').onclick = () => panel.classList.add('hidden');

    const bar = document.createElement('div'); bar.id = 'voiceBar'; bar.className = 'voice-live-bar hidden'; bar.setAttribute('aria-label', 'Live Voice controls');
    bar.innerHTML = '<span class="vl-title">🟢 Live Voice</span><span id="voiceMembers" class="vl-members"></span>' +
      '<button id="voiceMuteBtn" class="vl-btn" type="button">🎙️ Mute</button><button id="voiceLeaveBtn" class="vl-btn leave" type="button">📞 Leave</button>';
    document.body.appendChild(bar);
    $('voiceMuteBtn').onclick = toggleMute;
    $('voiceLeaveBtn').onclick = () => leave();

    const holder = document.createElement('div'); holder.id = 'voiceAudioHolder'; holder.style.display = 'none'; document.body.appendChild(holder);

    const mo = new MutationObserver(syncVisibility);
    for (const s of document.querySelectorAll('.screen')) mo.observe(s, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('pointerdown', e => { const p = $('voicePanel'); if (!p.classList.contains('hidden') && !p.contains(e.target) && !e.target.closest('.voice-btn,.voice-fab,.voice-chat-btn')) p.classList.add('hidden'); });
    syncVisibility(); render();
  }
  function syncVisibility() {
    const lobby = !$('screen-lobby').classList.contains('hidden'), title = !$('screen-title').classList.contains('hidden');
    $('voiceFabLobby').classList.toggle('hidden', !(lobby && online()));
    if (title) { $('voicePanel').classList.add('hidden'); if (V.joined || V.joining) teardown(false); }
  }
  function togglePanel() {
    if (api().unlock) api().unlock();
    if (!online()) { toast('Live Voice is for Online Rooms — use 🎤 in Chat to test voice clips solo!', 3600); return; }
    const p = $('voicePanel'); p.classList.toggle('hidden'); render();
  }
  function showNotice(t) { V.notice = t || ''; const n = $('voiceNotice'); if (!n) return; n.textContent = V.notice; n.classList.toggle('hidden', !V.notice); if (V.notice) $('voicePanel').classList.remove('hidden'); }

  function rosterView() {
    // roster from host; while joined make sure we appear even before the host echoes it back
    const r = V.roster.slice();
    if (V.joined && !r.some(x => x.peerId === myId())) r.push({ peerId: myId(), seat: mySeat(), name: myName(), muted: V.muted });
    return r.sort((a, b) => a.seat - b.seat);
  }
  function pill(x) {
    const me = x.peerId === myId();
    const el = document.createElement('span'); el.className = 'vpill' + (V.speaking[x.peerId] ? ' speaking' : '') + (x.muted ? ' muted' : ''); el.dataset.peer = x.peerId;
    el.textContent = (x.muted ? '🔇 ' : '🎙️ ') + (me ? 'You' : x.name);
    return el;
  }
  function render() {
    const r = rosterView();
    for (const b of [$('voiceBtnHud'), $('voiceFabLobby'), $('voiceBtnChat')]) if (b) b.classList.toggle('on', V.joined);
    const bar = $('voiceBar'); bar.classList.toggle('hidden', !V.joined);
    document.body.classList.toggle('voice-on', V.joined);
    if (V.joined) {
      const mb = $('voiceMuteBtn'); mb.textContent = V.muted ? '🔇 Unmute' : '🎙️ Mute'; mb.classList.toggle('muted', V.muted); mb.setAttribute('aria-pressed', V.muted ? 'true' : 'false');
      const m = $('voiceMembers'); m.textContent = ''; for (const x of r) m.appendChild(pill(x));
    }
    const info = $('voicePanelInfo');
    if (info) {
      info.textContent = !online() ? 'Live Voice is for online rooms.' : V.joining ? 'Connecting microphone…' : V.joined ? 'You are in Live Voice. Everyone in the channel hears you instantly.' :
        r.length ? r.length + ' player' + (r.length > 1 ? 's are' : ' is') + ' in Live Voice right now. Join to talk hands-free while playing.' : 'Talk with everyone in this room instantly, like Discord. Nobody is in Live Voice yet.';
      const pm = $('voicePanelMembers'); pm.textContent = ''; for (const x of r) pm.appendChild(pill(x));
      const jb = $('voiceJoinBtn'); jb.textContent = V.joined ? 'Leave Live Voice' : 'Join Live Voice'; jb.disabled = V.joining;
    }
    paintSeats();
  }
  function paintSeats() {
    const bySeat = {}; for (const x of V.roster) bySeat[x.seat] = x;
    if (V.joined) bySeat[mySeat()] = { peerId: myId(), muted: V.muted };
    for (const pl of document.querySelectorAll('.plate[data-seat]')) {
      const x = bySeat[+pl.dataset.seat];
      pl.classList.toggle('voice-in', !!x);
      pl.classList.toggle('voice-speaking', !!(x && V.speaking[x.peerId] && !x.muted));
      pl.classList.toggle('voice-muted', !!(x && x.muted));
    }
  }
  V.paintSeats = paintSeats;

  // ---------- signalling ----------
  function sendHost(msg) { if (api().sendToHost) api().sendToHost(msg); }
  function hostRoster() { // host only
    const list = Object.values(APP_VP()).map(x => ({ peerId: x.peerId, seat: x.seat, name: x.name, muted: !!x.muted }));
    return list;
  }
  function APP_VP() { V.hostPeers = V.hostPeers || {}; return V.hostPeers; }
  function hostBroadcastRoster() {
    if (mode() !== 'host') return;
    const peers = hostRoster();
    if (api().broadcast) api().broadcast({ t: 'voiceRoster', peers });
    onRoster(peers);
  }
  V.hostBroadcastRoster = hostBroadcastRoster;
  /** Host: a seated guest sent a voice message. */
  V.hostHandle = function (seat, msg, conn) {
    if (mode() !== 'host' || !msg) return;
    const vp = APP_VP();
    const peerId = conn && conn.peer; if (!peerId) return;
    if (msg.t === 'voiceJoin') {
      const nm = api().seatName ? api().seatName(seat) : 'Player';
      vp[seat] = { peerId, seat, name: nm, muted: !!msg.muted };
    } else if (msg.t === 'voiceLeave') { delete vp[seat]; }
    else if (msg.t === 'voiceMute') { if (vp[seat]) vp[seat].muted = !!msg.muted; }
    hostBroadcastRoster();
  };
  V.hostGuestGone = function (seat) { const vp = APP_VP(); if (vp[seat]) { delete vp[seat]; hostBroadcastRoster(); } };
  V.hostRosterForWelcome = function () { return mode() === 'host' ? hostRoster() : []; };

  function onRoster(peers) {
    V.roster = Array.isArray(peers) ? peers.filter(x => x && typeof x.peerId === 'string').map(x => ({ peerId: x.peerId, seat: x.seat | 0, name: String(x.name || 'Player').slice(0, 14), muted: !!x.muted })) : [];
    if (V.joined) reconcile();
    render();
  }
  V.onRoster = onRoster;

  // ---------- join / leave ----------
  async function join() {
    if (V.joined || V.joining) return;
    if (!online()) { toast('Live Voice is for Online Rooms — use 🎤 in Chat to test voice clips solo!', 3600); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { showNotice('🎙️ Live Voice is not supported in this browser' + (location.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? ' (needs HTTPS)' : '') + '.'); return; }
    const peer = myPeer(); if (!peer || !peer.id) { showNotice('🎙️ Not connected to the room yet — try again in a moment.'); return; }
    V.joining = true; showNotice(''); render();
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) {
      V.joining = false;
      const n = e && e.name;
      showNotice(n === 'NotAllowedError' || n === 'SecurityError' ? '🎙️ Microphone permission denied. Allow microphone access for this site to use Live Voice.' : n === 'NotFoundError' ? '🎙️ No microphone found.' : '🎙️ Could not start the microphone (' + (n || 'error') + ').');
      render(); return;
    }
    if (!online() || myPeer() !== peer) { stream.getTracks().forEach(t => t.stop()); V.joining = false; render(); return; }
    V.stream = stream; V.joined = true; V.joining = false; V.muted = false;
    attachPeer(peer);
    addAnalyser(myId(), stream);
    if (mode() === 'host') { APP_VP()[0] = { peerId: peer.id, seat: 0, name: myName(), muted: false }; hostBroadcastRoster(); }
    else sendHost({ t: 'voiceJoin', peerId: peer.id, muted: false });
    for (const c of V.pending.splice(0)) answerCall(c);
    startMeter();
    reconcile(); render();
    $('voicePanel').classList.add('hidden');
    toast('🎙️ Joined Live Voice', 1800);
  }
  V.join = join;

  function leave(notify) {
    if (!V.joined && !V.joining) return;
    if (notify !== false && V.joined) {
      if (mode() === 'host') { delete APP_VP()[0]; hostBroadcastRoster(); }
      else if (mode() === 'guest') sendHost({ t: 'voiceLeave' });
    }
    teardown(true);
    render();
  }
  V.leave = leave;
  function teardown() {
    for (const id of Object.keys(V.calls)) closeCall(id);
    V.calls = {};
    for (const id of Object.keys(V.audios)) removeAudio(id);
    for (const c of V.pending.splice(0)) { try { c.close(); } catch (e) {} }
    if (V.stream) { V.stream.getTracks().forEach(t => { try { t.stop(); } catch (e) {} }); V.stream = null; }
    stopMeter();
    for (const id of Object.keys(V.analysers)) dropAnalyser(id);
    V.joined = false; V.joining = false; V.muted = false; V.speaking = {}; V.levels = {};
    V.roster = V.roster.filter(x => x.peerId !== myId());
  }
  /** Called by app.js when leaving the room / lobby / disconnecting. */
  V.onLeave = function () {
    if (V.joined && mode() === 'guest') { try { sendHost({ t: 'voiceLeave' }); } catch (e) {} }
    teardown(); V.roster = []; V.hostPeers = {}; showNotice('');
    const p = $('voicePanel'); if (p) p.classList.add('hidden');
    render();
  };

  function toggleMute() {
    if (!V.joined || !V.stream) return;
    V.muted = !V.muted;
    V.stream.getAudioTracks().forEach(t => { t.enabled = !V.muted; });
    if (V.muted) V.speaking[myId()] = false;
    if (mode() === 'host') { if (APP_VP()[0]) APP_VP()[0].muted = V.muted; hostBroadcastRoster(); }
    else sendHost({ t: 'voiceMute', muted: V.muted });
    render();
  }
  V.toggleMute = toggleMute;

  // ---------- mesh media calls ----------
  function attachPeer(peer) {
    if (!peer || peer._cddVoice) return;
    peer._cddVoice = true;
    peer.on('call', call => {
      if (!V.joined || !V.stream) {
        // roster may not have reached us yet? If not joined, ignore: close politely.
        try { call.close(); } catch (e) {}
        return;
      }
      answerCall(call);
    });
  }
  V.attachPeer = attachPeer;
  function answerCall(call) {
    try { call.answer(V.stream); } catch (e) { return; }
    bindCall(call.peer, call);
  }
  function bindCall(remoteId, call) {
    const old = V.calls[remoteId];
    if (old && old !== call) { try { old.close(); } catch (e) {} removeAudio(remoteId); }
    V.calls[remoteId] = call;
    call.on('stream', rs => { if (V.calls[remoteId] === call) attachRemote(remoteId, rs); });
    call.on('close', () => { if (V.calls[remoteId] === call) { delete V.calls[remoteId]; removeAudio(remoteId); dropAnalyser(remoteId); render(); if (V.joined) setTimeout(reconcile, 800); } });
    call.on('error', () => {});
  }
  function attachRemote(remoteId, rs) {
    removeAudio(remoteId);
    const a = document.createElement('audio'); a.autoplay = true; a.playsInline = true; a.setAttribute('playsinline', ''); a.dataset.peer = remoteId;
    a.srcObject = rs; $('voiceAudioHolder').appendChild(a);
    V.audios[remoteId] = a; V.remoteStreams = V.remoteStreams || {}; V.remoteStreams[remoteId] = rs;
    const pr = a.play(); if (pr && pr.catch) pr.catch(() => { V.remoteBlocked = true; });
    addAnalyser(remoteId, rs);
    render();
  }
  function removeAudio(remoteId) {
    const a = V.audios[remoteId]; if (!a) return;
    try { a.pause(); } catch (e) {} try { a.srcObject = null; } catch (e) {} a.remove(); delete V.audios[remoteId];
    if (V.remoteStreams) delete V.remoteStreams[remoteId];
  }
  function closeCall(id) { const c = V.calls[id]; if (c) { try { c.close(); } catch (e) {} delete V.calls[id]; } removeAudio(id); dropAnalyser(id); }
  function reconcile() {
    if (!V.joined || !V.stream) return;
    const me = myId(), peer = myPeer(); if (!me || !peer) return;
    const others = V.roster.filter(x => x.peerId !== me).map(x => x.peerId);
    for (const id of Object.keys(V.calls)) if (!others.includes(id)) closeCall(id);
    for (const id of Object.keys(V.audios)) if (!others.includes(id)) { removeAudio(id); dropAnalyser(id); }
    for (const id of others) {
      if (me > id && !V.calls[id]) {
        let call; try { call = peer.call(id, V.stream, { metadata: { seat: mySeat(), name: myName() } }); } catch (e) { call = null; }
        if (call) bindCall(id, call);
      }
    }
  }

  // ---------- speaking detection (Web Audio AnalyserNode, ~10 Hz) ----------
  function actx() {
    if (!V.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; try { V.ctx = new AC(); } catch (e) { return null; } }
    if (V.ctx.state === 'suspended') V.ctx.resume().catch(() => {});
    return V.ctx;
  }
  function addAnalyser(id, stream) {
    const ctx = actx(); if (!ctx || !id) return;
    dropAnalyser(id);
    try { const src = ctx.createMediaStreamSource(stream); const an = ctx.createAnalyser(); an.fftSize = 512; src.connect(an); V.analysers[id] = an; V.sources[id] = src; } catch (e) {}
  }
  function dropAnalyser(id) { const s = V.sources[id]; if (s) { try { s.disconnect(); } catch (e) {} delete V.sources[id]; } delete V.analysers[id]; delete V.levels[id]; delete V.speaking[id]; }
  function startMeter() { if (V.meterTimer) return; V.meterTimer = setInterval(() => { measure(); V.tickN = (V.tickN || 0) + 1; if (V.tickN % 20 === 0) reconcile(); }, 100); }
  function stopMeter() { clearInterval(V.meterTimer); V.meterTimer = null; }
  function measure() {
    if (!V.joined) return;
    let changed = false; const buf = new Uint8Array(512);
    for (const id of Object.keys(V.analysers)) {
      const an = V.analysers[id]; an.getByteTimeDomainData(buf);
      let sum = 0; for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
      const rms = Math.sqrt(sum / buf.length); V.levels[id] = rms;
      let sp = rms > SPEAK_TH;
      if (id === myId() && V.muted) sp = false;
      const r = V.roster.find(x => x.peerId === id); if (r && r.muted && id !== myId()) sp = false;
      if (!!V.speaking[id] !== sp) { V.speaking[id] = sp; changed = true; }
      if (sp) V.lastSpeak = V.lastSpeak || {}, V.lastSpeak[id] = Date.now();
    }
    if (changed) render();
  }
  V.measure = measure;

  V.init = function (a) { V.api = a; build(); };
  V.debug = () => ({ joined: V.joined, muted: V.muted, roster: V.roster, calls: Object.keys(V.calls), audios: Object.keys(V.audios), levels: V.levels, speaking: V.speaking,
    localTracks: V.stream ? V.stream.getTracks().map(t => ({ enabled: t.enabled, state: t.readyState })) : [],
    remote: Object.fromEntries(Object.entries(V.remoteStreams || {}).map(([k, s]) => [k, s.getAudioTracks().map(t => ({ state: t.readyState, muted: t.muted }))])) });
})();
