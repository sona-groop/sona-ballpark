// SPDX-License-Identifier: AGPL-3.0-or-later
// Sona Ballpark for Windows and Android (and a web browser, with the browser's voices).
// Copyright (C) 2026 Carol and Josh (jhdrummer3).
// The rules, sounds and pictures are the same files the Linux app uses.
"use strict";
const $ = id => document.getElementById(id);
const KEY = "sonaballpark";

// ---- The host: Windows (Electron) or Android give us the AI announcer voices -------------------------------
const host = (() => {
  if (window.AppHost) return window.AppHost;
  const n = window.AppNative;
  if (n && n.request) {
    const waiting = {}; let next = 1; const listeners = [];
    window.appReply = (id, ok, data) => { const w = waiting[id]; if (!w) return; delete waiting[id]; let v = data; try { v = JSON.parse(data); } catch (e) { /* text */ } ok ? w.res(v) : w.rej(new Error(String(v))); };
    window.appEvent = data => { let v; try { v = JSON.parse(data); } catch (e) { return; } listeners.forEach(f => f(v)); };
    return { platform: "android", call: (m, a) => new Promise((res, rej) => { const id = next++; waiting[id] = { res, rej }; n.request(id, m, JSON.stringify(a || {})); }), on: f => listeners.push(f), screenReader: () => !!(n.isScreenReaderOn && n.isScreenReaderOn()) };
  }
  return { platform: "web", screenReader: () => false, on: () => {}, call: () => Promise.reject(new Error("not here")) };
})();
const WINDOWS = host.platform === "windows", ANDROID = host.platform === "android", TEST = !!host.test;

// ---- The announcers' voices ---------------------------------------------------------------------------------------
const ROLES = [
  { id: "pbp", name: "Play-by-play announcer", voice: "en_US-ryan-high", pitch: 1, rate: 1.05 },
  { id: "color", name: "Color commentator", voice: "en_US-joe-medium", pitch: 0.9, rate: 1 },
  { id: "pa", name: "Stadium announcer", voice: "en_US-hfc_male-medium", pitch: 0.8, rate: 0.9 },
  { id: "ump", name: "Umpire", voice: "en_US-joe-medium", pitch: 0.75, rate: 1.15 },
  { id: "vendor", name: "Vendors", voice: "en_US-kristin-medium", pitch: 1.15, rate: 1.1 },
  { id: "coach", name: "Hitting coach (tutorial)", voice: "en_US-kristin-medium", pitch: 1, rate: 1 }
];
const PIPER_VOICES = [["en_US-ryan-high", "Ryan, United States"], ["en_US-joe-medium", "Joe, United States"], ["en_US-hfc_male-medium", "Hal, United States"], ["en_US-kristin-medium", "Kristin, United States"],
  ["en_US-lessac-medium", "Lessac, United States"], ["en_US-amy-medium", "Amy, United States"], ["en_US-hfc_female-medium", "Faith, United States"], ["en_GB-alan-medium", "Alan, England"],
  ["en_GB-northern_english_male-medium", "Northern English man"], ["en_GB-cori-high", "Cori, England"]];
const DEFAULTS = { mode: "play", difficulty: "Normal", pace: "normal", speech: true, announcers: true, piper: true, voiceKind: "", cage: { type: "FB", speed: 70, total: 25, batter: "" }, voices: {}, phoneVoices: {}, callRate: 1, rate: 1,
  sounds: true, volume: 85, crowd: true, crowdVolume: 45, music: true, pictures: true, large: false, contrast: false };
function fill(s) { s = s && typeof s === "object" ? s : {}; for (const k in DEFAULTS) if (!(k in s) || typeof s[k] !== typeof DEFAULTS[k]) s[k] = JSON.parse(JSON.stringify(DEFAULTS[k])); ROLES.forEach(r => { if (!s.voices[r.id]) s.voices[r.id] = r.voice; }); if (["piper", "reader", "system"].indexOf(s.voiceKind) < 0) s.voiceKind = s.piper === false || !window.AppHost ? "system" : "piper"; return s; }
let S, season = null, firstRun = false;
try { const raw = JSON.parse(localStorage.getItem(KEY)); S = fill(raw && raw.settings); season = BB.fixSeason(raw && raw.season); firstRun = !raw; } catch (e) { S = fill(null); firstRun = true; }
if (firstRun) S.speech = !host.screenReader();
if (TEST) { S.sounds = false; S.crowd = false; S.speech = false; S.music = false; }
function persist() { try { localStorage.setItem(KEY, JSON.stringify({ settings: S, season })); } catch (e) { /* full */ } }

// ---- Sound: every effect is made by sounds.js, uncompressed --------------------------------------------------------
let ac = null; const sbuf = {}; let crowdSrc = null, crowdGain = null, pitchStart = 0;
function audio() { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: SK.RATE }); } catch (e) { try { ac = new AudioContext(); } catch (e2) { ac = null; } } } if (ac && ac.state === "suspended") ac.resume(); return ac; }
function toBuffer(b) { const a = audio(); if (!a) return null; const x = a.createBuffer(2, b.l.length, SK.RATE); x.copyToChannel(b.l, 0); x.copyToChannel(b.r, 1); return x; }
function playBuf(buffer, vol, pan) {
  const a = audio(); if (!a || !buffer) return null;
  const src = a.createBufferSource(); src.buffer = buffer; const g = a.createGain(); g.gain.value = vol;
  let node = src.connect(g);
  if (pan && a.createStereoPanner) { const p = a.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node = node.connect(p); }
  node.connect(a.destination); src.start(); return src;
}
function play(name, pan, vol) {
  if (!S.sounds || TEST) return;
  if (!sbuf[name]) sbuf[name] = toBuffer(SK.make(name));
  playBuf(sbuf[name], (vol === undefined ? 1 : vol) * S.volume / 100, pan);
}
function music(name) { if (!S.music || TEST) return; play(name, 0, 0.9); }
function crowd(level) {
  if (TEST) return;
  const a = audio(); if (!a) return;
  if (!crowdSrc) { if (!sbuf.crowd) sbuf.crowd = toBuffer(SK.make("crowd")); crowdSrc = a.createBufferSource(); crowdSrc.buffer = sbuf.crowd; crowdSrc.loop = true; crowdGain = a.createGain(); crowdGain.gain.value = 0; crowdSrc.connect(crowdGain).connect(a.destination); crowdSrc.start(); }
  const target = S.crowd && level > 0 ? level * S.crowdVolume / 40 : 0;
  crowdGain.gain.setTargetAtTime(target, a.currentTime, 0.4);
}
function pitchSound(p) {
  const a = audio(); pitchStart = a ? a.currentTime : performance.now() / 1000;
  if (!S.sounds || TEST || !a) return;
  playBuf(toBuffer(SK.pitchSound(p.pan, p.height, p.dur, p.start)), S.volume / 100, 0);
}
function meterTone(pos) { if (!S.sounds || TEST) return; playBuf(toBuffer(SK.meterTone(pos)), S.volume / 100, 0); }
function applyLooks() { document.body.classList.toggle("contrast", !!S.contrast); document.body.classList.toggle("big", !!S.large); }

// ---- Speaking: the app's own voice for help, and the announcers for the game ----------------------------------------
let alt = false;
function status(text) { alt = !alt; $("status").textContent = text + (alt ? "" : " "); }
function say(text, urgent) {
  if (!text) return; status(text);
  if (!S.speech) return;
  if (ANDROID && window.AppNative.speak) window.AppNative.speak(text, S.rate, !!urgent);
  else if (window.speechSynthesis && !TEST) { if (urgent) speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = S.rate; u.lang = "en-US"; speechSynthesis.speak(u); }
}
function hush() { if (ANDROID && window.AppNative.stop) window.AppNative.stop(); else if (window.speechSynthesis) speechSynthesis.cancel(); }
let alt2 = false;
const booth = (() => {
  const queue = []; let playing = false, token = 0, cur = null; const cache = new Map();
  const role = id => ROLES.find(r => r.id === id) || ROLES[0];
  const kind = () => S.voiceKind === "reader" ? "reader" : S.voiceKind === "piper" && WINDOWS ? "piper" : "system";
  const usePiper = () => kind() === "piper";
  // How long a line may take, at most. Nothing waits longer, so a voice that never says it finished cannot stop the game.
  const limit = (text, rate) => (2 + String(text).split(/\s+/).length * 0.5 / (rate || 1)) * 1000 + 4000;
  const wait = (p, ms) => new Promise(res => { let fin = false; const id = setTimeout(() => { if (!fin) { fin = true; res("late"); } }, ms); p.then(v => { if (!fin) { fin = true; clearTimeout(id); res(v); } }, () => { if (!fin) { fin = true; clearTimeout(id); res("failed"); } }); });
  // Your screen reader says it: the words go into a live region that NVDA, JAWS, Narrator and TalkBack read at once.
  function reader(text, who) {
    return new Promise(res => {
      const box = $("announce"); alt2 = !alt2; box.textContent = text + (alt2 ? "" : " ");
      setTimeout(res, TEST ? 15 : 600 + String(text).split(/\s+/).length * 60000 / (175 * 1.3 * S.callRate * role(who).rate));
    });
  }
  function synth(text, who) {
    const key = S.voices[who] + "|" + S.callRate + "|" + text;
    if (cache.has(key)) return cache.get(key);
    const p = host.call("synth", { text, voice: S.voices[who], rate: S.callRate * role(who).rate }).then(r => toBuffer2(r.wav));
    p.catch(() => cache.delete(key));
    cache.set(key, p); if (cache.size > 60) cache.delete(cache.keys().next().value);
    return p;
  }
  function toBuffer2(b64) { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); const a = audio(); return a.decodeAudioData(bytes.buffer); }
  function system(text, who) {
    return new Promise(res => {
      if (TEST) { setTimeout(res, 15); return; }
      const r = role(who);
      if (ANDROID) { host.call("say", { text, rate: S.callRate * r.rate, pitch: r.pitch, voice: S.phoneVoices[who] || "" }).then(res, res); return; }
      if (!window.speechSynthesis) { setTimeout(res, 300); return; }
      const u = new SpeechSynthesisUtterance(text); u.rate = S.callRate * r.rate; u.pitch = r.pitch; u.lang = "en-US"; u.onend = res; u.onerror = res; speechSynthesis.speak(u);
    });
  }
  async function pump() {
    if (playing) return; playing = true; const my = token;
    while (queue.length && my === token) {
      const item = queue.shift(), lim = limit(item.text, S.callRate * role(item.who).rate);
      if (kind() !== "reader") status(item.text);
      try {
        if (usePiper() && !TEST) {
          if (queue[0]) synth(queue[0].text, queue[0].who).catch(() => {});
          const buf = await wait(synth(item.text, item.who), 6000); if (my !== token) break;
          if (buf && buf !== "late" && buf !== "failed") await wait(new Promise(res => { cur = playBuf(buf, Math.min(1, S.volume / 80), 0); if (!cur) return res(); cur.onended = res; }), lim);
          else await wait(system(item.text, item.who), lim);
        } else if (kind() === "reader") await wait(reader(item.text, item.who), lim);
        else await wait(system(item.text, item.who), lim);
      } catch (e) { console.log("announcer: " + e); }
      if (cur) { try { cur.stop(); } catch (e) { /* done */ } cur = null; }
    }
    cur = null; playing = false;
  }
  return {
    add(text, who) { if (!S.announcers) { status(text); return; } queue.push({ text, who }); pump(); },
    busy: () => playing || queue.length > 0,
    stop() { token++; queue.length = 0; if (cur) { try { cur.stop(); } catch (e) { /* done */ } } cur = null; playing = false; if (ANDROID) host.call("hush", {}).catch(() => {}); else if (window.speechSynthesis) speechSynthesis.cancel(); }
  };
})();

// ---- Building pages -------------------------------------------------------------------------------------------------
let pageId = "", backFn = null;
function el(tag, props, kids) {
  const e = document.createElement(tag);
  for (const k in props || {}) { if (k === "text") e.textContent = props[k]; else if (k === "cls") e.className = props[k]; else if (k === "on") e.addEventListener("click", props[k]); else if (props[k] !== null && props[k] !== undefined) e.setAttribute(k, props[k]); }
  for (const c of kids || []) if (c) e.appendChild(c);
  return e;
}
function btn(label, fn, cls, key) { const b = el("button", { type: "button", cls: cls || "", on: () => { play("click", 0, 0.5); fn(); }, "aria-keyshortcuts": key || null }); b.appendChild(el("span", { text: label })); return b; }
function para(t, cls) { return el("p", { text: t, cls: cls || "" }); }
function page(id, title, kids, focusEl, back) {
  pageId = id; backFn = back || null;
  const m = $("main"); m.textContent = "";
  const h = el("h1", { text: title, tabindex: "-1" }); m.appendChild(h);
  for (const k of kids) if (k) m.appendChild(k);
  document.title = title + " - " + BB.NAME;
  (focusEl || h).focus();
}
function check(label, on, fn) { const id = "c" + Math.random().toString(36).slice(2), c = el("input", { type: "checkbox", id }); c.checked = !!on; c.addEventListener("change", () => { fn(c.checked); persist(); }); return el("div", { cls: "check" }, [c, el("label", { for: id, text: label })]); }
function choose(label, options, value, fn) { const id = "s" + Math.random().toString(36).slice(2), s = el("select", { id }); for (const o of options) { const op = el("option", { value: String(o[0]), text: o[1] }); if (String(o[0]) === String(value)) op.selected = true; s.appendChild(op); } s.addEventListener("change", () => { fn(s.value); persist(); }); return el("div", { cls: "entry" }, [el("label", { for: id, text: label }), s]); }
function swatch(c) { const s = el("span", { cls: "swatch", "aria-hidden": "true" }); s.style.background = "rgb(" + c.map(x => Math.round(x * 255)).join(",") + ")"; return s; }

// ---- Choosing your team ------------------------------------------------------------------------------------------------
let seasonLength = 20;
function teamPage() {
  const buttons = BB.TEAMS.map(t => { const b = btn(t.city + " " + t.name + ", home park " + t.park, () => { season = BB.newSeason(t.id, seasonLength, (Date.now() & 0x7fffffff) || 1); persist(); play("organ_short"); homePage("Welcome to the " + t.city + " " + t.name + "! Your season starts now."); }); b.insertBefore(swatch(t.color), b.firstChild); return b; });
  page("team", "Choose your team", [para("Welcome to Sona Ballpark! Pick the team you want to play for. All eight teams and their players are made up."),
    choose("Games in the season", [[10, "10 games"], [20, "20 games"], [40, "40 games"], [81, "81 games, half a big-league season"]], seasonLength, v => { seasonLength = +v; }),
    ...buttons, season ? btn("Back", homePage) : null], buttons[0], season ? homePage : null);
  say("Welcome to Sona Ballpark! First, choose the team you want to play for. Use Tab to move and Enter to choose.", true);
}

// ---- Home ------------------------------------------------------------------------------------------------------------------
function homePage(note) {
  stopGame();
  if (!season) { teamPage(); return; }
  const me = season.teams[season.myTeam], rec = season.standings[season.myTeam];
  const m = BB.todaysGame(season), over = BB.seasonOver(season);
  const opp = m ? season.teams[m.home === season.myTeam ? m.away : m.home] : null;
  const next = over ? "The season is over. Start a new season whenever you like." : "Game " + (season.played + 1) + " of " + season.schedule.length + ": " + (m.home === season.myTeam ? "the " + opp.city + " " + opp.name + " visit " + me.park + "." : "at the " + opp.city + " " + opp.name + ", " + opp.park + ".");
  const playB = over ? null : btn("1. Play ball: you bat and pitch", () => beforeGame(() => startGame("play")), "main", "1");
  const manB = over ? null : btn("2. Manage this game: you run the team, the announcers call it", () => beforeGame(() => startGame("manage")), "", "2");
  const batB = over ? null : btn("8. Just bat: you bat, the computer pitches for your team", () => beforeGame(() => startGame("bat")), "", "8");
  const pitB = over ? null : btn("9. Just pitch: you pitch, the computer bats for your team", () => beforeGame(() => startGame("pitch")), "", "9");
  const cageB = btn("0. Batting cages: hit against a pitching machine, as long as you like", cagePage, "", "0");
  page("home", BB.teamName(me), [
    para(rec.w + " wins and " + rec.l + " losses. " + BB.dollars(season.money) + " for snacks.", "money"), para(next),
    playB, manB, batB, pitB, cageB, btn("3. Standings", standingsPage, "", "3"), btn("4. My team's stats", () => listPage("My team's stats", BB.teamStats(season, season.myTeam)), "", "4"),
    btn("5. League leaders", () => listPage("League leaders", BB.leaders(season)), "", "5"), btn("6. Settings", settingsPage, "", "6"),
    btn("7. Tutorial: learn to play in the batting cage, with your coach" + (season.tutorial ? "" : " (start here!)"), () => startTutorial(homePage), "", "7"), btn("Help", helpPage, "", "F1"),
    btn("Start a new season", teamPage), WINDOWS ? btn("Quit", () => host.call("quit", {})) : null
  ], playB || $("main").querySelector("button"));
  say((note ? note + " " : "") + BB.teamName(me) + ". " + rec.w + " wins, " + rec.l + " losses. " + next + (over ? "" : " Press 1 to play ball, or 2 to manage."), true);
}
function listPage(title, lines, back) {
  const b = btn("Back", back || homePage);
  page("list", title, lines.map(l => l ? para(l) : el("h2", { text: " " })).concat([b]), null, back || homePage);
  say(title + ". " + lines.slice(0, 2).join(" ") + " Use Tab or your screen reader to read on.", true);
}
function standingsPage() { listPage("Standings", BB.standings(season).concat(["", BB.snackText(season)])); }

// ---- The game ------------------------------------------------------------------------------------------------------------
let game = null, tut = null, timer = 0, lastT = 0, canvas = null, buttons = [];
function startGame(mode) {
  hush(); booth.stop();
  game = BB.newGame(season, { mode, difficulty: S.difficulty, pace: S.pace, seed: (Date.now() & 0x7fffffff) || 1, machine: S.cage });
  gamePage();
  run(BB.gameStart(game));
  lastT = performance.now();
  timer = setInterval(tick, 25);
  if (ANDROID && window.AppNative.keepAwake) window.AppNative.keepAwake(true);
}
function gamePage() {
  const g = game;
  canvas = el("canvas", { width: "900", height: "520", role: "img", "aria-label": "The ballpark: the field, the bases, and the scoreboard. Everything on it is also spoken.", hidden: S.pictures ? null : "hidden" });
  const row = el("div", { cls: "row" });
  buttons = BB.gameButtons(g).map((def, i) => { const b = el("button", { type: "button", on: () => act(i) }); b.appendChild(el("span", { text: def.label })); row.appendChild(b); return b; });
  page("game", g.mode === "cage" ? "The batting cages" : BB.teamName(g.away.team) + " at " + BB.teamName(g.home.team), [canvas, row,
    el("div", { cls: "row" }, g.mode === "cage" ? [btn("Leave the cage (Escape)", leaveGame)] : [btn("Concession stand (C)", standPage), btn("Box score (X)", () => listPage("Box score", BB.boxScore(game), gamePage2)), btn("Leave the game (Escape)", leaveGame)])],
  buttons[0], leaveGame);
  refresh();
}
function gamePage2() { gamePage(); say("Back to the game.", true); }
function act(i) { const def = tut ? BB.tutorialButtons(tut)[i] : BB.gameButtons(game)[i]; if (def) key(def.action); }
function key(action) {
  const cur = game || tut; if (!cur) return;
  let at;
  if (cur.flight && (action === "swing" || action === "power")) {
    const a = ac; const sinceStart = a ? a.currentTime - pitchStart : (performance.now() / 1000 - pitchStart);
    at = cur.t - cur.flight.t + sinceStart;   // when, on the pitch's own clock, you swung
  }
  run(game ? BB.gameKey(game, action, at) : BB.tutorialKey(tut, action, at));
}
function tick() {
  const now = performance.now(), dt = Math.min(0.2, (now - lastT) / 1000); lastT = now;
  // An error must never stop the game: it goes to the log, and the game goes on.
  try {
    if (game) run(BB.gameTick(game, dt, booth.busy()));
    else if (tut) run(BB.tutorialTick(tut, dt, booth.busy()));
  } catch (e) { console.log("game tick: " + (e && e.stack || e)); }
}
// ---- The tutorial, offered before the first game ------------------------------------------------------------------
function beforeGame(go) {
  if (season.tutorial || season.skippedTutorial) { go(); return; }
  const take = btn("Take the tutorial in the batting cage (about five minutes)", () => startTutorial(go), "main");
  page("offer", "Before your first game", [para("Your hitting coach can teach you every sound and key in the batting cage before you head into the stadium. You can take it again any time from the home screen."),
    take, btn("Skip it and go to the stadium", () => { season.skippedTutorial = true; persist(); go(); }), btn("Back", homePage)], take, homePage);
  say("Before your first game: would you like the tutorial in the batting cage? It teaches every sound and key. Take the tutorial, or skip it and go to the stadium.", true);
}
function startTutorial(after) {
  hush(); booth.stop(); game = null;
  tut = BB.newTutorial(season); tut.after = after || homePage;
  const row = el("div", { cls: "row" });
  buttons = BB.tutorialButtons(tut).map((def, i) => { const b = el("button", { type: "button", on: () => act(i) }); b.appendChild(el("span", { text: def.label })); row.appendChild(b); return b; });
  const leave = () => { stopGame(); tut = null; homePage(); };
  page("tutorial", "Tutorial in the batting cage", [para("Listen to your coach and press the key they ask for. R repeats. Escape leaves the tutorial."), row, el("div", { cls: "row" }, [btn("Leave the tutorial (Escape)", leave)])], buttons[0], leave);
  run(BB.tutorialStart(tut));
  lastT = performance.now(); if (!timer) timer = setInterval(tick, 20);
}
function run(evs) {
  for (const e of evs) {
    if (e.sound) play(e.sound, e.pan, e.vol);
    if (e.pitch) pitchSound(e.pitch);
    if (e.meter !== undefined) meterTone(e.meter);
    if (e.crowd !== undefined) crowd(e.crowd);
    if (e.music) music(e.music);
    if (e.say) { if (e.who === "help") say(e.say, e.urgent); else booth.add(e.say, e.who); }
  }
  refresh();
  if (tut && tut.over && !tut.shown) { tut.shown = true; persist(); const t = tut; const wait = () => { if (tut !== t) return; if (booth.busy()) { setTimeout(wait, 300); return; } stopGame(); tut = null; t.after(); }; setTimeout(wait, 800); }
  if (game && game.over && !game.shown) { game.shown = true; persist(); setTimeout(() => { if (game && game.over) { if (game.mode === "cage") cageFinal(); else finalPage(); } }, 1500); }
}
let drawn = 0;
function refresh() {
  if (tut && pageId === "tutorial") { BB.tutorialButtons(tut).forEach((def, i) => { const b = buttons[i]; if (b && b.textContent !== def.label) { b.textContent = ""; b.appendChild(el("span", { text: def.label })); } }); return; }
  if (!game || pageId !== "game") return;
  BB.gameButtons(game).forEach((def, i) => { const b = buttons[i]; if (b && b.textContent !== def.label) { b.textContent = ""; b.appendChild(el("span", { text: def.label })); } });
  if (canvas && S.pictures && performance.now() - drawn > 30) { drawn = performance.now(); BPD.field(BPD.canvasPen(canvas.getContext("2d")), game, canvas.width, canvas.height, S.contrast); }
}
function stopGame() { if (timer) clearInterval(timer); timer = 0; booth.stop(); crowd(0); if (ANDROID && window.AppNative.keepAwake) window.AppNative.keepAwake(false); }
function leaveGame() {
  if (game && game.mode === "cage") { const g = game; if (!g.over) run(BB.gameKey(g, "stop")); persist(); stopGame(); game = null; cagePage("You step out of the cage. " + (g.cageSummary ? g.cageSummary[0] : "")); return; }
  if (game && !game.over) { stopGame(); game = null; homePage("You left the game. It will be played again next time."); return; }
  stopGame(); game = null; homePage();
}
// ---- The batting cages: a pitching machine, and nothing counts -------------------------------------------------------
function cagePage(note) {
  stopGame(); game = null;
  const C = S.cage, team = season.teams[season.myTeam], rec = season.cage;
  const hitters = team.order.map(id => BB.findPlayer(team, id)).filter(Boolean);
  const go = btn("Step into the cage", () => startGame("cage"), "main");
  page("cages", "The batting cages", [para("A pitching machine throws to you. Nothing counts in your season, so swing away. Points: a home run 50, a line drive 25, a fly ball 10, a ground ball 5, a foul 2, and laying off a ball 5."),
    rec ? para("Your records: best round " + rec.bestPoints + " points, longest hit about " + rec.bestDistance + " feet, " + rec.homeRuns + " home runs in " + rec.sessions + (rec.sessions === 1 ? " round." : " rounds."), "money") : null,
    choose("Pitches", [["FB", "Fastballs only"], ["mix", "Every kind: fastballs, sliders, curveballs and changeups"]], C.type, v => { C.type = v; }),
    choose("Machine speed", [[55, "Slow: 55 miles an hour"], [70, "Medium: 70"], [85, "Fast: 85"], [95, "Big-league: 95"]], C.speed, v => { C.speed = +v; }),
    choose("Round", [[10, "10 pitches"], [25, "25 pitches"], [50, "50 pitches"], [0, "Until I step out"]], C.total, v => { C.total = +v; }),
    choose("Batter", [["", "Your best hitter at the top of the order"]].concat(hitters.map(p => [p.id, p.name + ", " + BB.POS_NAME[p.pos]])), C.batter, v => { C.batter = v; }),
    go, btn("Back", homePage)], go, homePage);
  say((note ? note + " " : "") + "The batting cages. Choose the pitches, the speed and how many, then step into the cage.", true);
}
function cageFinal() {
  const g = game; if (timer) { clearInterval(timer); timer = 0; }
  const again = btn("Another round", () => startGame("cage"), "main");
  page("final", "The end of the round", (g.cageSummary || []).map(l => para(l)).concat([again, btn("Change the machine", cagePage), btn("Home", homePage)]), again, cagePage);
}
function finalPage() {
  const g = game, lines = BB.boxScore(g);
  const nextB = BB.seasonOver(season) ? null : btn("Next game: play ball", () => startGame("play"), "main");
  page("final", "Final: " + BB.scoreText(g), [para(BB.dollars(season.money) + " for snacks.", "money"), nextB, btn("Next game: manage it", () => startGame("manage")),
    BB.seasonOver(season) ? null : btn("Next game: just bat", () => startGame("bat")), BB.seasonOver(season) ? null : btn("Next game: just pitch", () => startGame("pitch")), btn("Home", homePage),
    el("h2", { text: "Box score" }), ...lines.map(l => para(l))], nextB, homePage);
  if (timer) { clearInterval(timer); timer = 0; }
  setTimeout(() => crowd(0), 4000);
}

// ---- The concession stand -------------------------------------------------------------------------------------------------
function standPage(note) {
  const paused = !!timer; if (timer) { clearInterval(timer); timer = 0; }
  const items = BB.STAND.map(it => btn(it.short + ", " + BB.dollars(it.price), () => {
    const r = BB.buySnack(season, game, it.id); persist();
    if (r.ok) { play(r.sound); play("register", 0, 0.5); } else play("click");
    standPage(r.say);
  }));
  const back = btn("Back to the game (Escape)", () => { if (game && !game.over) { gamePage(); lastT = performance.now(); if (paused) timer = setInterval(tick, 25); say("Back to your seat.", true); } else homePage(); });
  page("stand", "Concession stand", [para("You have " + BB.dollars(season.money) + ".", "money"), ...items, back], items[0], () => back.click());
  say((note ? note + " " : "Welcome to the concession stand! ") + "You have " + BB.dollars(season.money) + ". Hot dogs are 6 dollars, peanuts 4, soda 4. The game waits for you.", true);
}

// ---- Settings and help -----------------------------------------------------------------------------------------------------------
async function settingsPage() {
  let phone = [];
  if (ANDROID) { try { phone = await host.call("voices", {}); } catch (e) { phone = []; } }
  const voiceRows = ROLES.map(r => WINDOWS ? choose(r.name + "'s voice", PIPER_VOICES, S.voices[r.id], v => { S.voices[r.id] = v; booth.add("This is the " + r.name.toLowerCase() + ".", r.id); })
    : ANDROID ? choose(r.name + "'s voice", [["", "The phone's own voice"]].concat(phone.map(v => [v.name, v.label || v.name])), S.phoneVoices[r.id] || "", v => { S.phoneVoices[r.id] = v; booth.add("This is the " + r.name.toLowerCase() + ".", r.id); }) : null);
  page("settings", "Settings", [
    el("h2", { text: "The game" }),
    choose("How hard", [["Easy", "Easy: a slower ball and a wider swing"], ["Normal", "Normal"], ["Pro", "Pro: close to real big-league speed"]], S.difficulty, v => { S.difficulty = v; }),
    choose("Pace when you manage", [["normal", "Every pitch called"], ["fast", "Faster: short calls"]], S.pace, v => { S.pace = v; }),
    el("h2", { text: "Announcers" }),
    check("Announcers call the game", S.announcers, v => { S.announcers = v; }),
    choose("Announcers' voice", (WINDOWS ? [["piper", "AI voices (Piper), a different voice for each announcer"]] : []).concat([["reader", "Your screen reader's voice"], ["system", ANDROID ? "The phone's voices" : "The computer's voices"]]), S.voiceKind,
      v => { S.voiceKind = v; S.piper = v === "piper"; booth.stop(); booth.add(v === "reader" ? "Your screen reader now calls the game." : v === "piper" ? "The AI voices now call the game." : "These voices now call the game.", "pbp"); }),
    ...voiceRows,
    choose("Announcers' speed", [[0.85, "Slow"], [1, "Normal"], [1.15, "Fast"], [1.3, "Very fast"]], S.callRate, v => { S.callRate = +v; }),
    el("h2", { text: "Sounds" }),
    check("Sound effects", S.sounds, v => { S.sounds = v; }), choose("Sound volume", [[50, "Quiet"], [70, "Medium"], [85, "Loud"], [100, "Loudest"]], S.volume, v => { S.volume = +v; play("glove"); }),
    check("Crowd noise", S.crowd, v => { S.crowd = v; }), choose("Crowd volume", [[25, "Quiet"], [45, "Medium"], [65, "Loud"]], S.crowdVolume, v => { S.crowdVolume = +v; }),
    check("Ballpark organ", S.music, v => { S.music = v; }),
    el("h2", { text: "Help voice and looks" }),
    check("App voice reads help and menus (turn off if your screen reader does)", S.speech, v => { S.speech = v; if (!v) hush(); }),
    check("Show the field picture", S.pictures, v => { S.pictures = v; }), check("Large text", S.large, v => { S.large = v; applyLooks(); }), check("High contrast", S.contrast, v => { S.contrast = v; applyLooks(); }),
    btn("Back", homePage)
  ], null, homePage);
  say("Settings. Changes are saved by themselves.", true);
}
function helpPage() {
  page("help", "Help", BB.HELP_TEXT.split("\n\n").map(t => para(t)).concat([para("Sounds: " + Object.keys(SK.GUIDE).map(k => SK.GUIDE[k]).join("; ") + "."), btn("Back", game && !game.over ? gamePage2 : homePage)]), null, game && !game.over ? gamePage2 : homePage);
  say("Help. Use Tab or your screen reader to read it. Escape goes back.", true);
}

// ---- Keys ----------------------------------------------------------------------------------------------------------------------
document.addEventListener("keydown", ev => {
  if (ev.key === "F1") { ev.preventDefault(); helpPage(); return; }
  if (ev.key === "F2") { ev.preventDefault(); S.speech = !S.speech; persist(); status(S.speech ? "App voice on." : "App voice off."); return; }
  if (ev.key === "F3") { ev.preventDefault(); S.sounds = !S.sounds; persist(); say(S.sounds ? "Sounds on." : "Sounds off.", true); return; }
  if (ev.key === "F4") { ev.preventDefault(); S.crowd = !S.crowd; persist(); crowd(S.crowd ? 0.55 : 0); say(S.crowd ? "Crowd on." : "Crowd off.", true); return; }
  if (ev.key === "Escape") { ev.preventDefault(); if (backFn) backFn(); return; }
  if (/^(SELECT|INPUT)$/.test(document.activeElement && document.activeElement.tagName) || ev.ctrlKey || ev.altKey || ev.metaKey) return;
  const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
  if (pageId === "home") { const map = { "8": () => BB.todaysGame(season) && beforeGame(() => startGame("bat")), "9": () => BB.todaysGame(season) && beforeGame(() => startGame("pitch")), "0": cagePage, "7": () => startTutorial(homePage), "1": () => BB.todaysGame(season) && beforeGame(() => startGame("play")), "2": () => BB.todaysGame(season) && beforeGame(() => startGame("manage")), "3": standingsPage, "5": () => listPage("League leaders", BB.leaders(season)), "6": settingsPage, "4": () => listPage("My team's stats", BB.teamStats(season, season.myTeam)) }; if (map[k]) { ev.preventDefault(); map[k](); } return; }
  if (pageId === "tutorial" && tut) {
    let t = null;
    if (ev.repeat) { ev.preventDefault(); return; }
    if (k === " " || k === "Enter") t = ev.shiftKey ? "power" : "swing";
    else if (ev.key === "Shift") t = "power";
    else if (/^[1-4]$/.test(k)) t = "pitch" + k;
    else if (/^Arrow/.test(ev.key)) t = ev.key.slice(5).toLowerCase();
    else t = { t: "steal", b: "bunt", k: "take", w: "walk", p: "change", s: "situation", o: "count", c: "stand", x: "box", r: "repeat" }[k] || null;
    if (t) { ev.preventDefault(); if (t === "swing" && TUT_MAIN()) t = TUT_MAIN(); key(t); }
    return;
  }
  if (pageId !== "game" || !game) return;
  const g = game, batting = BB.userBats(g), pitching = BB.userPitches(g);
  if (g.mode === "cage" && { f: 1, l: 1, q: 1 }[k]) { ev.preventDefault(); key({ f: "faster", l: "slower", q: "stop" }[k]); return; }
  let a = null;
  if (ev.key === "Shift") a = batting ? "power" : null;
  else if (k === " " || k === "Enter") a = batting ? (ev.shiftKey ? "power" : "swing") : pitching ? "space" : "go";
  else if (pitching && /^[1-4]$/.test(k) && !/^Numpad/.test(ev.code)) a = "pitch" + k;
  else if (pitching && /^Numpad[1-9]$/.test(ev.code)) a = "zone" + ev.code.slice(6);
  else if (pitching && /^Arrow/.test(ev.key)) a = ev.key.slice(5).toLowerCase();
  else a = { t: "steal", b: "bunt", k: "take", w: "walk", p: "change", s: "situation", o: "count", n: "pitchinfo" }[k] || null;
  if (k === "c" && g.mode !== "cage") { ev.preventDefault(); standPage(); return; }
  if (k === "x" && g.mode !== "cage") { ev.preventDefault(); listPage("Box score", BB.boxScore(game), gamePage2); return; }
  if (a) { ev.preventDefault(); key(a); }
});
// In the tutorial, Space means "swing", "go on", or "the meter", whichever the step needs.
function TUT_MAIN() { const st = tut && BB.TUTORIAL[tut.step]; if (!st) return null; if (st.type === "pitch" && st.want === "meter") return "space"; if (st.type === "say" || st.type === "demo") return tut.flight ? "swing" : "space"; return null; }
window.appBack = () => { if (backFn) { backFn(); return true; } return false; };
window.appPause = () => { if (game && timer && !game.over) standPage("The game is paused."); };

// A self-test for the test build: a team, a managed game played out fast, the stand, every page.
window.appSelfTest = async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const must = (ok, what) => { if (!ok) throw new Error(what); };
  const shot = async n => { if (host.call) { await wait(300); await host.call("shot", { name: n }).catch(() => {}); } };
  teamPage(); await shot("b1-team"); [...document.querySelectorAll("main button")].find(b => /Otters/.test(b.textContent)).click();
  must(season && season.myTeam === "otters", "team chosen"); await shot("b2-home");
  beforeGame(() => {}); must(pageId === "offer", "the tutorial is offered before the first game");
  startTutorial(homePage); await wait(200); await shot("b0-tutorial");
  for (let i = 0; i < 20000 && tut && !tut.over; i++) {
    const x = tut, st = BB.TUTORIAL[x.step];
    if (x.flight && !x.flight.swung && (st.type === "bat" || st.type === "power") && x.flight.t >= x.flight.cross - 0.01) run(BB.tutorialKey(x, st.type === "power" ? "power" : "swing", x.t));
    if (x.phase === "wait") { if (st.type === "say" || st.type === "demo") key("space"); else if (st.type === "pitch" && st.want === "meter") { if (!x.meter) key("space"); } else if (st.type === "pitch" || st.type === "key") key(st.want); }
    if (x.meter && BB.meterPos(x) > 0.97) key("space");
    run(BB.tutorialTick(x, 0.01, false)); if (i % 50 === 0) await wait(1);
  }
  must(season.tutorial === true, "tutorial finished"); await wait(1500); must(pageId === "home", "home after the tutorial " + pageId);
  S.pace = "fast"; startGame("manage"); await wait(1500); await shot("b3-game");
  standPage(); [...document.querySelectorAll("main button")].find(b => /^Hot dog/.test(b.textContent)).click();
  must(season.money === 34 && season.snacks.hotdog === 1, "bought a hot dog"); await shot("b4-stand");
  [...document.querySelectorAll("main button")].find(b => /^Back to the game/.test(b.textContent)).click();
  for (let i = 0; i < 1200 && !(game && game.over); i++) { for (let j = 0; j < 40 && game && !game.over; j++) run(BB.gameTick(game, 0.5, false)); await wait(20); }
  must(game && game.over, "the game ended"); await wait(1700);
  must(pageId === "final", "final page"); await shot("b5-final");
  startGame("play"); for (let i = 0; i < 200 && game.phase !== "waitchoice" && !game.flight; i++) await wait(25);
  await shot("b6-play");
  // The batting cages through the buttons, then a game where you only bat.
  S.cage.total = 10; homePage(); [...document.querySelectorAll("main button")].find(b => /^0\. Batting cages/.test(b.textContent)).click(); must(pageId === "cages", "cage page");
  [...document.querySelectorAll("main button")].find(b => /^Step into the cage/.test(b.textContent)).click(); must(game && game.mode === "cage", "in the cage"); await wait(300); await shot("b7-cage");
  for (let i = 0; i < 20000 && game && !game.over; i++) { const g = game; if (g.flight && !g.flight.swung && g.flight.inZone && g.flight.t >= g.flight.cross - 0.02) run(BB.gameKey(g, "swing", g.t)); run(BB.gameTick(g, 0.02, false)); if (i % 100 === 0) await wait(1); }
  await wait(1700); must(pageId === "final" && season.cage && season.cage.sessions === 1, "the round's results"); await shot("b8-cage-final");
  startGame("bat"); let asked = 0;
  for (let i = 0; i < 200000 && game && !game.over; i++) { const g = game; if (BB.userPitches(g)) asked++; if (g.flight && BB.userBats(g) && !g.flight.swung && g.flight.inZone && g.flight.t >= g.flight.cross - 0.02) run(BB.gameKey(g, "swing", g.t)); run(BB.gameTick(g, 0.05, false)); if (i % 500 === 0) await wait(1); }
  must(game && game.over && asked === 0, "just bat: a whole game, and you never pitched"); await wait(1700);
  S.voiceKind = "reader"; booth.stop(); await wait(50); booth.add("Strike three.", "pbp"); await wait(300); must($("announce").textContent.trim() === "Strike three.", "the screen reader's voice gets the call");
  standingsPage(); listPage("My team's stats", BB.teamStats(season, season.myTeam)); await settingsPage(); helpPage(); homePage();
  must(localStorage.getItem(KEY), "saved");
  return "OK played " + season.played + ", " + BB.standings(season)[0];
};

applyLooks();
homePage();
