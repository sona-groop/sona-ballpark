// SPDX-License-Identifier: AGPL-3.0-or-later
// Sona Ballpark: the heart of the game. Teams, players, the rules of baseball,
// every pitch, the stats, the announcers' words and the concession stands.
// The Linux, Windows and Android apps all use this same file.
// Copyright (C) 2026 Carol and Josh (jhdrummer3). All teams and players are made up.
//
// A game is driven by three calls, and answers with a list of events:
//   gameStart(g)            -> events
//   gameTick(g, dt, busy)   -> events   (dt in seconds; busy: the announcers are still talking)
//   gameKey(g, action, at)  -> events   (at: seconds since the game began, for exact timing)
// Events: { sound, pan, vol }  { pitch: { pan, height, dur, speed } }  { say, who, urgent }
//         { crowd: level }     { music: name }
"use strict";
var BB = (function () {
var VERSION = "1.2.2";
var NAME = "Sona Ballpark";

// ---- Random numbers (the same seed gives the same game, for tests) --------------------------------------
function makeRng(seed) {
  var a = (seed >>> 0) || 1;
  var r = function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.pick = function (list) { return list[Math.floor(r() * list.length)]; };
  r.range = function (lo, hi) { return lo + r() * (hi - lo); };
  r.int = function (lo, hi) { return lo + Math.floor(r() * (hi - lo + 1)); };
  r.seed = function () { return a; };
  return r;
}
function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

// ---- Teams and players --------------------------------------------------------------------------------
var TEAMS = [
  { id: "otters", city: "River City", name: "Otters", color: [0.12, 0.35, 0.7], park: "Riverside Field" },
  { id: "gulls", city: "Harbor Bay", name: "Gulls", color: [0.2, 0.55, 0.6], park: "Lighthouse Park" },
  { id: "bears", city: "Pine Ridge", name: "Bears", color: [0.45, 0.25, 0.12], park: "Timberline Stadium" },
  { id: "coyotes", city: "Copper Canyon", name: "Coyotes", color: [0.8, 0.45, 0.15], park: "Mesa Grounds" },
  { id: "lanterns", city: "Lake Shore", name: "Lanterns", color: [0.85, 0.7, 0.1], park: "Boardwalk Field" },
  { id: "comets", city: "Prairie Hill", name: "Comets", color: [0.45, 0.2, 0.65], park: "Starlight Park" },
  { id: "rams", city: "Summit Peaks", name: "Rams", color: [0.15, 0.45, 0.25], park: "High Country Field" },
  { id: "herons", city: "Bayou Bend", name: "Herons", color: [0.7, 0.15, 0.2], park: "Cypress Yard" }
];
var FIRST = ["Marcus", "Diego", "Tommy", "Jalen", "Kenji", "Luis", "Owen", "Mateo", "Darius", "Cole", "Andre", "Nico", "Ray", "Eli", "Hector", "Brady", "Jasper", "Malik", "Theo", "Rafael",
  "Gus", "Wes", "Isaiah", "Hiro", "Carlos", "Dante", "Finn", "Jose", "Quinn", "Victor", "Sam", "Tyrell", "Miguel", "Adam", "Bo", "Caleb", "Emilio", "Grant", "Ivan", "Jonah",
  "Kai", "Leo", "Manny", "Omar", "Pablo", "Reggie", "Shane", "Trey", "Xavier", "Zeke", "Arturo", "Benny", "Cruz", "Dmitri", "Felix", "Hank", "Ike", "Joel", "Lonnie", "Rocco"];
var LAST = ["Reed", "Alvarez", "Brooks", "Castillo", "Dawson", "Espinoza", "Fletcher", "Garza", "Holloway", "Ito", "Jennings", "Kowalski", "Landry", "Montoya", "Nakamura", "Ortega", "Pruitt", "Quintero",
  "Ramsey", "Sandoval", "Tatum", "Underwood", "Valdez", "Whitaker", "Yates", "Zamora", "Abbott", "Barrera", "Carver", "Delgado", "Ellison", "Figueroa", "Gaines", "Harlow", "Ibarra", "Jacobs",
  "Keller", "Lozano", "Mercer", "Navarro", "Okafor", "Pena", "Rhodes", "Salazar", "Thornton", "Vance", "Wilder", "Bishop", "Cordero", "Dunn", "Esposito", "Foster", "Guerrero", "Hayes",
  "Molina", "Park", "Quinn", "Rojas", "Sato", "Torres", "Upton", "Vargas", "Webb", "Young"];
var POSITIONS = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"];
var POS_NAME = { C: "catcher", "1B": "first baseman", "2B": "second baseman", "3B": "third baseman", SS: "shortstop", LF: "left fielder", CF: "center fielder", RF: "right fielder", DH: "designated hitter", P: "pitcher" };
var POS_SHORT = { C: "catcher", "1B": "first", "2B": "second", "3B": "third", SS: "short", LF: "left", CF: "center", RF: "right", P: "the mound" };
var PITCHES = { FB: { name: "fastball", base: 93 }, SL: { name: "slider", base: 85 }, CB: { name: "curveball", base: 78 }, CH: { name: "changeup", base: 84 } };

function newPlayer(rng, used, pos, pitcher) {
  var name; do { name = rng.pick(FIRST) + " " + rng.pick(LAST); } while (used[name]); used[name] = 1;
  var r = function () { return Math.round(clamp(38 + rng() * 40 + rng() * 22, 25, 99)); };
  var p = { id: name.replace(/\s/g, "_").toLowerCase() + "_" + rng.int(10, 99), name: name, pos: pos, bats: rng() < 0.3 ? "L" : rng() < 0.05 ? "S" : "R", num: rng.int(1, 79) };
  if (pitcher) {
    p.pos = "P"; p.throws = rng() < 0.28 ? "L" : "R";
    p.velo = r(); p.control = r(); p.stuff = r(); p.stamina = pitcher === "SP" ? Math.round(clamp(62 + rng() * 35, 60, 99)) : Math.round(clamp(25 + rng() * 25, 20, 55));
    p.role = pitcher; p.mix = ["FB", rng() < 0.6 ? "SL" : "CB", rng() < 0.7 ? "CH" : "CB", rng() < 0.4 ? "CB" : "SL"].filter(function (x, i, a) { return a.indexOf(x) === i; });
    p.contact = 20; p.power = 10; p.eye = 20; p.speed = 30; p.defense = 50;
  } else {
    p.contact = r(); p.power = r(); p.eye = r(); p.speed = r(); p.defense = pos === "DH" ? 35 : r(); p.arm = r();
    if (pos === "C") p.speed = Math.min(p.speed, 50);
  }
  return p;
}
function newTeam(base, rng, used) {
  var t = { id: base.id, city: base.city, name: base.name, color: base.color, park: base.park, hitters: [], bench: [], starters: [], relievers: [], rotation: 0 };
  POSITIONS.forEach(function (pos) { t.hitters.push(newPlayer(rng, used, pos)); });
  ["C", "SS", "CF", "1B"].forEach(function (pos) { t.bench.push(newPlayer(rng, used, pos)); });
  for (var i = 0; i < 5; i++) t.starters.push(newPlayer(rng, used, "P", "SP"));
  for (var j = 0; j < 5; j++) t.relievers.push(newPlayer(rng, used, "P", "RP"));
  t.relievers[0].role = "CL";
  // Batting order: best on-base first, power in the middle.
  var score = function (p) { return p.contact * 0.6 + p.eye * 0.5 + p.speed * 0.3; };
  t.order = t.hitters.slice().sort(function (a, b) { return score(b) - score(a); });
  var power = t.order.splice(1, 8).sort(function (a, b) { return b.power - a.power; });
  t.order = [t.order[0], power[2], power[0], power[1]].concat(power.slice(3));
  var seen = {}; t.order = t.order.filter(function (p) { if (seen[p.id]) return false; seen[p.id] = 1; return true; });
  t.order = t.order.map(function (p) { return p.id; });
  return t;
}
function teamName(t) { return t.city + " " + t.name; }
function allPlayers(t) { return t.hitters.concat(t.bench, t.starters, t.relievers); }
function findPlayer(t, id) { var l = allPlayers(t); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }

// ---- The season ---------------------------------------------------------------------------------------------
function newSeason(myTeam, games, seed) {
  var rng = makeRng(seed || 20260415), used = {};
  var s = { version: 1, myTeam: myTeam || "otters", games: games || 20, played: 0, day: 1, money: 40, snacks: {}, teams: {}, schedule: [], standings: {}, stats: {}, log: [], seed: rng.seed() };
  TEAMS.forEach(function (b) { s.teams[b.id] = newTeam(b, rng, used); s.standings[b.id] = { w: 0, l: 0 }; });
  // A schedule: every team plays every day, against a different team in turn.
  var ids = TEAMS.map(function (b) { return b.id; });
  for (var d = 0; d < s.games; d++) {
    var rot = ids.slice(1); for (var k = 0; k < d % rot.length; k++) rot.push(rot.shift());
    var order = [ids[0]].concat(rot), day = [];
    for (var i = 0; i < order.length / 2; i++) { var a = order[i], b = order[order.length - 1 - i]; day.push(d % 2 ? { home: a, away: b } : { home: b, away: a }); }
    s.schedule.push(day);
  }
  return s;
}
function fixSeason(s) { if (!s || !s.teams || !s.schedule || !s.teams[s.myTeam]) return null; s.snacks = s.snacks || {}; s.stats = s.stats || {}; if (typeof s.money !== "number") s.money = 40; return s; }
function todaysGame(s) { var day = s.schedule[s.played]; if (!day) return null; for (var i = 0; i < day.length; i++) if (day[i].home === s.myTeam || day[i].away === s.myTeam) return day[i]; return null; }
function seasonOver(s) { return s.played >= s.schedule.length; }

// ---- Stats -------------------------------------------------------------------------------------------------------
function blankBat() { return { g: 0, pa: 0, ab: 0, r: 0, h: 0, d: 0, t: 0, hr: 0, rbi: 0, bb: 0, so: 0, sb: 0, cs: 0 }; }
function blankPit() { return { g: 0, gs: 0, outs: 0, h: 0, r: 0, er: 0, bb: 0, so: 0, hr: 0, pc: 0, w: 0, l: 0, sv: 0 }; }
function avg(b) { return b.ab ? (b.h / b.ab) : 0; }
function fmt3(x) { return x >= 1 ? x.toFixed(3) : x.toFixed(3).replace(/^0/, ""); }
function obp(b) { var d = b.ab + b.bb; return d ? (b.h + b.bb) / d : 0; }
function slg(b) { return b.ab ? (b.h + b.d + 2 * b.t + 3 * b.hr) / b.ab : 0; }
function ip(outs) { return Math.floor(outs / 3) + (outs % 3 ? "." + (outs % 3) : ""); }
function era(p) { return p.outs ? (p.er * 27 / p.outs) : 0; }
function ipWords(outs) { var w = Math.floor(outs / 3), r = outs % 3; return (w ? w + (w === 1 ? " inning" : " innings") : "") + (w && r ? " and " : "") + (r ? r + (r === 1 ? " out" : " outs") : "") || "no innings"; }

// ---- Concessions -------------------------------------------------------------------------------------------------
var STAND = [
  { id: "hotdog", name: "a ballpark hot dog", short: "Hot dog", price: 6, sound: "sizzle", line: "One hot dog, with mustard and onions. Hot off the grill!" },
  { id: "peanuts", name: "a bag of roasted peanuts", short: "Peanuts", price: 4, sound: "crinkle", line: "Hot roasted peanuts, still warm in the bag." },
  { id: "popcorn", name: "a tub of popcorn", short: "Popcorn", price: 5, sound: "crinkle", line: "A big tub of buttered popcorn." },
  { id: "nachos", name: "nachos with cheese", short: "Nachos", price: 7, sound: "sizzle", line: "Nachos with warm cheese and jalapenos." },
  { id: "pretzel", name: "a soft pretzel", short: "Soft pretzel", price: 5, sound: "register", line: "A giant soft pretzel with salt." },
  { id: "pizza", name: "a slice of pizza", short: "Pizza slice", price: 8, sound: "register", line: "A big slice of pepperoni pizza." },
  { id: "caramelcorn", name: "a box of caramel corn", short: "Caramel corn", price: 4, sound: "crinkle", line: "Sweet caramel corn with peanuts, and a little prize in the box." },
  { id: "cottoncandy", name: "cotton candy", short: "Cotton candy", price: 4, sound: "register", line: "Pink cotton candy on a stick." },
  { id: "icecream", name: "ice cream in a little helmet", short: "Ice cream helmet", price: 6, sound: "register", line: "Vanilla ice cream in a little plastic batting helmet you can keep." },
  { id: "soda", name: "a cold soda", short: "Soda", price: 4, sound: "soda", line: "An ice-cold soda." },
  { id: "lemonade", name: "fresh lemonade", short: "Lemonade", price: 5, sound: "soda", line: "Fresh-squeezed lemonade over ice." },
  { id: "water", name: "a bottle of water", short: "Water", price: 3, sound: "soda", line: "A cold bottle of water." }
];
var VENDOR_CALLS = ["Peanuts! Get your hot roasted peanuts!", "Hot dogs! Get your hot dogs here!", "Ice-cold soda! Ice-cold!", "Cotton candy! Cotton candy!",
  "Popcorn! Fresh popcorn!", "Lemonade! Ice-cold lemonade!", "Caramel corn! Get your caramel corn!", "Hot dogs here! Red hots!"];
function standItem(id) { for (var i = 0; i < STAND.length; i++) if (STAND[i].id === id) return STAND[i]; return null; }
function buySnack(s, g, id) {
  var it = standItem(id); if (!it) return { ok: false, say: "That is not on the menu." };
  if (s.money < it.price) return { ok: false, say: "You have " + dollars(s.money) + ". " + it.short + " costs " + dollars(it.price) + ". Root for your team: a win earns more money for snacks." };
  s.money -= it.price; s.snacks[id] = (s.snacks[id] || 0) + 1;
  if (g) g.snacks.push(id);
  return { ok: true, say: it.line + " That's " + dollars(it.price) + ". You have " + dollars(s.money) + " left.", sound: it.sound };
}
function dollars(n) { return "$" + n; }

// ---- A game -------------------------------------------------------------------------------------------------------
var DIFFICULTY = { Easy: { window: 0.2, flight: 1.5, meter: 1.6 }, Normal: { window: 0.12, flight: 1.0, meter: 1.0 }, Pro: { window: 0.075, flight: 0.6, meter: 0.7 } };
function newGame(s, opts) {
  opts = opts || {};
  var m = todaysGame(s) || { home: s.myTeam, away: TEAMS[1].id };
  var rng = makeRng(opts.seed || (Date.now() & 0x7fffffff));
  var home = s.teams[m.home], away = s.teams[m.away];
  var side = function (t) {
    var sp = t.starters[t.rotation % t.starters.length];
    var box = {}; t.order.forEach(function (id) { box[id] = blankBat(); });
    var pit = {}; pit[sp.id] = blankPit(); pit[sp.id].gs = 1;
    return { team: t, order: t.order.slice(), next: 0, pitcher: sp.id, pitchers: [sp.id], box: box, pit: pit, runs: 0, hits: 0, errors: 0, line: [], used: {}, fatigue: 0 };
  };
  var g = {
    rng: rng, mode: opts.mode || "play", difficulty: DIFFICULTY[opts.difficulty] ? opts.difficulty : "Normal", mine: s.myTeam, season: s,
    away: side(away), home: side(home), inning: 1, top: true, outs: 0, balls: 0, strikes: 0, bases: [null, null, null],
    phase: "pregame", wait: 1.5, t: 0, pitchCount: 0, log: [], plays: [], snacks: [], over: false, winner: null, homeRuns: 0,
    choice: { pitch: "FB", zone: 5 }, manager: null, pace: opts.pace || "normal", seventh: false, lastVendor: 0, flight: null, meter: null, said: {}
  };
  g.away.line = []; g.home.line = [];
  if (g.mode === "cage") {
    var mc = opts.machine || {};
    g.machine = { type: mc.type === "mix" ? "mix" : "FB", speed: clamp(mc.speed || 75, 50, 100), total: mc.total || 0 };
    g.top = g.away.team.id === g.mine; var mine = bat(g);
    if (mc.batter && findPlayer(mine.team, mc.batter)) mine.next = Math.max(0, mine.order.indexOf(mc.batter));
    g.cage = { pitches: 0, swings: 0, hits: 0, hr: 0, fouls: 0, misses: 0, goodTakes: 0, lookStrikes: 0, best: 0, points: 0 };
  }
  return g;
}
function bat(g) { return g.top ? g.away : g.home; }
function fld(g) { return g.top ? g.home : g.away; }
function batter(g) { var b = bat(g); return findPlayer(b.team, b.order[b.next % 9]); }
function pitcher(g) { var f = fld(g); return findPlayer(f.team, f.pitcher); }
function myBatting(g) { return bat(g).team.id === g.mine; }
// Modes: "play" you bat and pitch; "bat" you only bat; "pitch" you only pitch; "manage" you run the team;
// "cage" the batting cages, where a pitching machine throws to you and nothing counts.
function userBats(g) { return (g.mode === "play" || g.mode === "bat" || g.mode === "cage") && myBatting(g); }
function userPitches(g) { return (g.mode === "play" || g.mode === "pitch") && !myBatting(g); }
function controlled(g) { return userBats(g) || userPitches(g); }
// The half-innings you don't play in "bat" and "pitch" go by quickly, like a fast-paced managed game.
function quick(g) { return (g.mode === "manage" && g.pace === "fast") || ((g.mode === "bat" || g.mode === "pitch") && !controlled(g)); }
function sayEv(text, who, urgent) { return { say: text, who: who || "pbp", urgent: !!urgent }; }
function sndEv(name, pan, vol) { return { sound: name, pan: pan || 0, vol: vol === undefined ? 1 : vol }; }
function last(name) { return name.split(" ").slice(1).join(" "); }
function ord(n) { return n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"); }
function inningName(g) { return (g.top ? "top of the " : "bottom of the ") + ord(g.inning); }
function scoreText(g) {
  var a = g.away, h = g.home;
  if (a.runs === h.runs) return "tied at " + a.runs;
  var lead = a.runs > h.runs ? a : h, trail = lead === a ? h : a;
  return "the " + lead.team.name + " " + lead.runs + ", the " + trail.team.name + " " + trail.runs;
}
function countText(g) { return g.balls + " and " + g.strikes; }
function basesText(g) {
  var b = g.bases, n = b.filter(Boolean).length;
  if (!n) return "nobody on";
  if (n === 3) return "the bases loaded";
  var names = ["first", "second", "third"], on = []; for (var i = 0; i < 3; i++) if (b[i]) on.push(names[i]);
  return n === 1 ? "a runner on " + on[0] : "runners on " + on.join(" and ");
}
function outsText(g) { return g.outs === 0 ? "nobody out" : g.outs === 1 ? "one out" : "two outs"; }
function situation(g) { return inningName(g) + ", " + outsText(g) + ", " + basesText(g) + ". " + cap(scoreText(g)) + "."; }
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function boxOf(g, side, id) { if (!side.box[id]) side.box[id] = blankBat(); return side.box[id]; }
function pitOf(g, side, id) { if (!side.pit[id]) side.pit[id] = blankPit(); return side.pit[id]; }
function seasonBat(g, id) { var st = g.season.stats; st[id] = st[id] || { bat: blankBat(), pit: blankPit() }; return st[id].bat; }
function seasonPit(g, id) { var st = g.season.stats; st[id] = st[id] || { bat: blankBat(), pit: blankPit() }; return st[id].pit; }

// ---- Starting, and the flow of the game ------------------------------------------------------------------------------
function gameStart(g) {
  if (g.mode === "cage") {
    var m = g.machine, b0 = batter(g);
    g.phase = "prepitch"; g.wait = 1.5;
    return [{ crowd: 0 }, sndEv("click"), sayEv("Welcome to the batting cages. " + b0.name + " steps in. The pitching machine throws " + (m.type === "FB" ? "fastballs" : "every kind of pitch") + " at " + m.speed + " miles an hour" + (m.total ? ", " + m.total + " pitches" : ", for as long as you like") + ". Nothing counts here, so swing away. Space swings, Shift is a power swing. F makes the machine faster, and L slower. S tells you how you're doing.", "help")];
  }
  var ev = [{ crowd: 0.55 }, { music: "anthem" }];
  var home = g.home.team, away = g.away.team;
  ev.push(sayEv("Good evening everybody, and welcome to " + home.park + " for today's game between the " + teamName(away) + " and the " + teamName(home) + ".", "pbp"));
  ev.push(sayEv("It's a beautiful night for baseball. On the mound for the " + away.name + ", " + pitcher2(g.away).name + ". And for the " + home.name + ", " + pitcher2(g.home).name + ".", "color"));
  g.phase = "pregame"; g.wait = 1.0;
  return ev;
}
function pitcher2(side) { return findPlayer(side.team, side.pitcher); }
// Called many times a second.
function gameTick(g, dt, busy) {
  var ev = [];
  if (g.over) return ev;
  g.t += dt;
  if (g.flight) return flightTick(g, dt, ev);
  if (g.meter) { g.meter.t += dt; var mp = meterPos(g); if (Math.floor(mp * 8) !== g.meter.band) { g.meter.band = Math.floor(mp * 8); ev.push({ meter: mp }); } if (g.meter.t > g.meter.len * 2.2) { g.meter.t = 0; } return ev; }
  if (busy && g.phase !== "waitchoice") return ev;
  if (g.wait > 0) { g.wait -= dt; if (g.wait > 0) return ev; }
  if (g.phase === "pregame") { g.phase = "playball"; ev.push(sndEv("organ_short"), sayEv("Play ball!", "ump", true)); g.wait = 1.2; return ev; }
  if (g.phase === "playball" || g.phase === "nextbatter") return ev.concat(introduceBatter(g));
  if (g.phase === "prepitch") return ev.concat(prePitch(g));
  if (g.phase === "halfend") return ev.concat(nextHalf(g));
  if (g.phase === "final") return ev.concat(finishGame(g));
  return ev;
}
function introduceBatter(g) {
  var b = batter(g), side = bat(g), ev = [];
  var box = boxOf(g, side, b.id), sb = seasonBat(g, b.id);
  var line = "Now batting for the " + side.team.name + ", the " + POS_NAME[b.pos] + ", number " + b.num + ", " + b.name + ".";
  if (!quick(g)) ev.push(sayEv(line, "pa"));
  if (quick(g)) ev.push(sayEv(b.name + " up for the " + side.team.name + ".", "pbp"));
  var talk = [];
  if (box.pa) talk.push(b.name + " is " + box.h + " for " + box.ab + " today" + (box.hr ? ", with a home run" : "") + ".");
  else if (sb.ab >= 10) talk.push("He comes in hitting " + fmt3(avg(sb)) + " with " + sb.hr + (sb.hr === 1 ? " home run" : " home runs") + " and " + sb.rbi + " runs batted in.");
  if (g.rng() < 0.5 && talk.length) ev.push(sayEv(talk[0], "color"));
  if (g.rng() < 0.18 && g.t - g.lastVendor > 90) { g.lastVendor = g.t; ev.push(sayEv(g.rng.pick(VENDOR_CALLS), "vendor")); }
  g.balls = 0; g.strikes = 0; g.phase = "prepitch"; g.wait = 0.6;
  side.box[b.id] = box;
  return ev;
}
function prePitch(g) {
  var ev = [];
  if (userPitches(g)) {
    // You are pitching: wait for your pitch and spot, then the timing meter.
    if (g.phase !== "waitchoice") { g.phase = "waitchoice"; ev.push(sayEv(g.said.pitchHelp ? "Your pitch. " + countText(g) + "." : pitchPrompt(g), "help")); g.said.pitchHelp = true; }
    return ev;
  }
  if (g.mode === "manage" && g.manager && g.manager.ask) return ev;
  return ev.concat(throwPitch(g, null));
}
function pitchPrompt(g) {
  var b = batter(g);
  return countText(g) + " to " + b.name + ". Choose a pitch: 1 fastball, 2 " + PITCHES[pitcher(g).mix[1]].name + ", 3 " + PITCHES[pitcher(g).mix[2] || "CH"].name + (pitcher(g).mix[3] ? ", 4 " + PITCHES[pitcher(g).mix[3]].name : "") +
    ". Choose a spot with the arrow keys, then press Space to start the meter, and Space again at the top.";
}

// ---- Pitches ------------------------------------------------------------------------------------------------------------
// Zones: 1 to 9 are the strike zone like a phone keypad from the pitcher's view (7 8 9 high, 1 2 3 low);
// 0 means a ball off the plate. x: -1 left to 1 right; y: -1 low to 1 high. Inside the zone: |x| <= 0.6 and |y| <= 0.6.
function zoneSpot(z) { var c = (z - 1) % 3, r = Math.floor((z - 1) / 3); return { x: (c - 1) * 0.42, y: (r - 1) * 0.42 }; }
function inZone(x, y) { return Math.abs(x) <= 0.6 && Math.abs(y) <= 0.6; }
function aiPitchChoice(g) {
  var p = pitcher(g), r = g.rng, mix = p.mix;
  var type = r() < 0.55 ? "FB" : mix[1 + Math.floor(r() * (mix.length - 1))];
  if (g.balls === 3 && g.strikes < 2) type = "FB";
  var wantStrike = g.balls === 3 ? 0.8 : g.balls === 2 ? 0.6 : g.strikes === 2 ? 0.32 : 0.44;
  var zone = r() < wantStrike ? r.int(1, 9) : 0;
  return { type: type, zone: zone, accuracy: 0.5 + p.control / 200 };
}
function throwPitch(g, mine) {
  var p = pitcher(g), b = batter(g), r = g.rng, side = fld(g), ev = [];
  var c = mine || (g.mode === "cage" ? cagePitch(g) : aiPitchChoice(g));
  var target = c.zone ? zoneSpot(c.zone) : { x: (r() < 0.5 ? -1 : 1) * r.range(0.75, 1.1), y: r.range(-0.9, 0.9) };
  var miss = (1 - c.accuracy) * (1.2 - p.control / 150) * 0.9;
  var tired = Math.max(0, pitOf(g, side, p.id).pc - p.stamina * 1.05) / 40;
  var x = clamp(target.x + (r() - 0.5) * 2 * (miss + tired * 0.3), -1.4, 1.4), y = clamp(target.y + (r() - 0.5) * 2 * (miss + tired * 0.3), -1.4, 1.4);
  var speed = Math.round(PITCHES[c.type].base + (p.velo - 60) / 8 + r.range(-1.5, 1.5) - tired * 2);
  if (g.mode === "cage") { speed = Math.round(g.machine.speed * PITCHES[c.type].base / 93 + r.range(-1, 1)); x = clamp(target.x + r.range(-0.08, 0.08), -1.4, 1.4); y = clamp(target.y + r.range(-0.08, 0.08), -1.4, 1.4); }
  var D = DIFFICULTY[g.difficulty];
  var dur = (userBats(g) ? D.flight : 0.6) * (1.05 - (speed - 75) / 70);
  if (quick(g)) dur = 0.15;
  g.flight = { type: c.type, x: x, y: y, speed: speed, t: 0, dur: dur + 0.55, cross: dur + 0.55, swung: false, swingAt: null, power: false, inZone: inZone(x, y), windup: 0.55 };
  var pc = pitOf(g, side, p.id); pc.pc += 1; g.pitchCount++;
  ev.push(sndEv("windup", 0, 0.6), { pitch: { pan: clamp(x, -1, 1), height: clamp(y, -1, 1), dur: dur, start: 0.55, speed: speed } });
  g.phase = "flight";
  return ev;
}
function flightTick(g, dt, ev) {
  var f = g.flight; f.t += dt;
  if (f.t < f.cross + (userBats(g) ? 0.3 : 0.05)) return ev;
  g.flight = null;
  return ev.concat(resolvePitch(g, f));
}
// The pitch reaches the plate: what happens?
function resolvePitch(g, f) {
  var b = batter(g), p = pitcher(g), r = g.rng, ev = [];
  var user = userBats(g);
  var swing, contact = false, quality = 0, timing = 0;
  if (user) {
    swing = f.swung;
    if (swing) {
      timing = f.swingAt - f.cross;                                  // negative: early
      var win = DIFFICULTY[g.difficulty].window * (0.85 + b.contact / 300);
      var off = Math.abs(timing) / win;
      var reach = f.inZone ? 1 : Math.max(0, 1 - (Math.max(Math.abs(f.x), Math.abs(f.y)) - 0.6) * 2.2);
      contact = off < 1.9 && r() < reach * (off < 1 ? 0.97 : 0.55);
      quality = clamp((1 - off / 1.9) * reach * (0.7 + b.contact / 330 + b.power / 500) + r.range(-0.15, 0.15), 0, 1);
    }
  } else {
    var eye = b.eye / 100;
    if (g.manager && g.manager.take) swing = false;
    else swing = f.inZone ? r() < 0.66 + (g.strikes === 2 ? 0.2 : 0) - eye * 0.06 : r() < 0.36 - eye * 0.22 + (g.strikes === 2 ? 0.12 : 0);
    if (g.manager && g.manager.bunt) swing = true;
    if (swing) {
      var stuff = p.stuff / 100, cpt = b.contact / 100;
      var cp = (f.inZone ? 0.83 : 0.58) + (cpt - stuff) * 0.22 - (f.type === "FB" ? 0 : 0.04) + (g.strikes === 2 ? 0.03 : 0);
      contact = r() < cp;
      quality = clamp(r() * 0.75 + cpt * 0.18 + (b.power / 100) * 0.12 - stuff * 0.1 + (f.inZone ? 0.06 : -0.12), 0, 1);
      timing = r.range(-0.6, 0.6) * 0.1;
    }
  }
  if (g.mode === "cage") return ev.concat(cageResult(g, f, swing, contact, quality, timing));
  if (g.manager && g.manager.bunt && swing) return ev.concat(bunt(g, f));
  if (!swing) {
    if (f.inZone || (Math.abs(f.x) < 0.68 && Math.abs(f.y) < 0.68 && r() < 0.35)) return ev.concat(strike(g, f, "looking"));
    return ev.concat(ball(g, f));
  }
  if (!contact) return ev.concat(strike(g, f, "swinging"));
  // A foul ball: more often when the timing is off.
  var foulChance = 0.5 + Math.min(0.35, Math.abs(timing) * (user ? 2.2 : 3)) - quality * 0.25;
  if (r() < foulChance) return ev.concat(foul(g, f, timing));
  return ev.concat(inPlay(g, f, quality, timing));
}
// ---- The batting cages ---------------------------------------------------------------------------------------------
function cagePitch(g) {
  var r = g.rng, m = g.machine, p = pitcher(g);
  return { type: m.type === "FB" ? "FB" : r.pick(["FB", "SL", "CB", "CH"]), zone: r() < 0.72 ? r.int(1, 9) : 0, accuracy: 0.97 };
}
function cageResult(g, f, swing, contact, q, timing) {
  var c = g.cage, r = g.rng, ev = [], words, b = batter(g);
  c.pitches++;
  var early = timing < 0 ? "a little early" : "a little late";
  if (!swing) {
    if (f.inZone) { c.lookStrikes++; words = "Strike, right over the plate. You let a good one go by."; ev.push(sndEv("glove")); }
    else { c.goodTakes++; c.points += 5; words = "Ball, " + missWhere(f) + ". Good eye, you laid off it. Five points."; ev.push(sndEv("glove", 0, 0.6)); }
  } else if (!contact) { c.swings++; c.misses++; words = "Swing and a miss, " + early + "."; ev.push(sndEv("glove")); }
  else {
    c.swings++;
    var foulChance = 0.3 + Math.min(0.45, Math.abs(timing) * 2.2) - q * 0.25;
    if (r() < foulChance) { c.fouls++; c.points += 2; words = "Foul ball, " + (timing < 0 ? "pulled foul" : "sliced foul") + ". You were " + early + ". Two points."; ev.push(sndEv("bat_foul")); }
    else {
      var pull = b.bats === "L" ? 1 : -1, dirNum = clamp(timing * 6 * -pull + r.range(-0.6, 0.6), -2, 2);
      var dir = ["left", "leftc", "center", "rightc", "right"][Math.round(dirNum) + 2];
      var dist = Math.round(100 + q * 250 + (f.power ? 40 : 0) + (b.power - 60) * 0.8 + r.range(-25, 25) - Math.max(0, g.machine.speed - 85) * 0.5);
      var kind = dist >= 370 && r() < 0.35 + b.power / 300 ? "HR" : q > 0.55 ? "LD" : q > 0.35 ? "FB" : "GB";
      var pts = { HR: 50, LD: 25, FB: 10, GB: 5 }[kind];
      if (kind === "HR" || kind === "LD") c.hits++;
      if (kind === "HR") c.hr++;
      c.best = Math.max(c.best, kind === "GB" ? 0 : dist); c.points += pts;
      words = kind === "HR" ? "Crushed! That one's gone, " + FIELD_WORDS[dir] + ", about " + dist + " feet! A home run in the cage. Fifty points."
        : kind === "LD" ? "A line drive " + FIELD_WORDS[dir] + ", about " + dist + " feet. That's a hit. Twenty-five points."
        : kind === "FB" ? "A fly ball " + FIELD_WORDS[dir] + ", about " + dist + " feet. Ten points." : "A ground ball " + FIELD_WORDS[dir] + ". Five points.";
      ev.push(sndEv(kind === "HR" ? "bat_crush" : kind === "GB" ? "bat_ground" : "bat_crack", dirNum / 2.4));
      if (kind === "HR") ev.push(sndEv("cheer_small", 0, 0.5));
    }
  }
  ev.push(sayEv(words, "pbp"));
  if (g.machine.total && c.pitches >= g.machine.total) {
    g.over = true; g.phase = "over"; g.cageSummary = cageLines(g);
    var cg = g.season.cage = g.season.cage || { sessions: 0, bestPoints: 0, bestDistance: 0, homeRuns: 0 };
    cg.sessions++; cg.homeRuns += c.hr; var newBest = c.points > cg.bestPoints; cg.bestPoints = Math.max(cg.bestPoints, c.points); cg.bestDistance = Math.max(cg.bestDistance, c.best);
    ev.push(sndEv("organ_short"), sayEv("That's the end of the round. " + g.cageSummary[0] + (newBest ? " A new personal best!" : ""), "help"));
    return ev;
  }
  g.phase = "prepitch"; g.wait = 1.0;
  return ev;
}
function cageLines(g) {
  var c = g.cage;
  return ["You scored " + c.points + " points in " + c.pitches + (c.pitches === 1 ? " pitch." : " pitches."),
    "Hits: " + c.hits + ", with " + c.hr + (c.hr === 1 ? " home run." : " home runs.") + " Fouls: " + c.fouls + ". Misses: " + c.misses + ".",
    "Good takes on balls: " + c.goodTakes + ". Strikes you let go by: " + c.lookStrikes + ".",
    c.best ? "Longest hit: about " + c.best + " feet." : "No long hits yet. Try swinging a little earlier or later.",
    "The machine is at " + g.machine.speed + " miles an hour."];
}
function cageKey(g, a) {
  if (a === "situation" || a === "count") return [sayEv(cageLines(g).slice(0, a === "count" ? 1 : 4).join(" ") + (g.machine.total ? " " + (g.machine.total - g.cage.pitches) + " pitches left." : ""), "help", true)];
  if (a === "faster" || a === "slower") { g.machine.speed = clamp(g.machine.speed + (a === "faster" ? 5 : -5), 50, 100); return [sndEv("click"), sayEv("The machine is now at " + g.machine.speed + " miles an hour.", "help", true)]; }
  if (a === "stop") { g.over = true; g.phase = "over"; g.cageSummary = cageLines(g); var cg = g.season.cage = g.season.cage || { sessions: 0, bestPoints: 0, bestDistance: 0, homeRuns: 0 };
    cg.sessions++; cg.homeRuns += g.cage.hr; cg.bestPoints = Math.max(cg.bestPoints, g.cage.points); cg.bestDistance = Math.max(cg.bestDistance, g.cage.best); return [sndEv("organ_short"), sayEv("You step out of the cage. " + g.cageSummary[0], "help", true)]; }
  return null;
}
function ump(g, text) { return sayEv(text, "ump", true); }
function ball(g, f) {
  var ev = [sndEv("glove", 0, 0.9)], p = pitcher(g);
  g.balls++;
  if (g.balls >= 4) {
    ev.push(ump(g, "Ball four!"), sayEv(batter(g).name + " draws a walk.", "pbp"));
    var b = batter(g); recordPA(g, b, { bb: 1 });
    pitOf(g, fld(g), p.id).bb++; seasonPit(g, p.id).bb++;
    return ev.concat(advanceForced(g, b), endPA(g));
  }
  ev.push(ump(g, "Ball."));
  ev.push(sayEv(pitchWords(f) + " misses " + missWhere(f) + ". The count is " + countText(g) + ".", "pbp"));
  g.phase = "prepitch"; g.wait = 0.5;
  return ev;
}
function pitchWords(f) { return cap(PITCHES[f.type].name) + ", " + f.speed + " miles an hour,"; }
function missWhere(f) { return Math.abs(f.y) > Math.abs(f.x) ? (f.y > 0 ? "up high" : "down low") : (f.x > 0 ? "off the right side of the plate" : "off the left side of the plate"); }
function strike(g, f, how) {
  var ev = [sndEv("glove", 0, 1)], b = batter(g), p = pitcher(g);
  g.strikes++;
  if (how === "swinging") ev.unshift(sndEv("swish", 0, 0.8));
  if (g.strikes >= 3) {
    ev.push(ump(g, how === "looking" ? "Strike three! You're out!" : "Strike three!"));
    ev.push(sayEv(b.name + (how === "looking" ? " is caught looking at a " + PITCHES[f.type].name + "." : " goes down swinging on a " + PITCHES[f.type].name + ", " + f.speed + "."), "pbp"));
    if (g.rng() < 0.4) ev.push(sayEv(p.name + " has " + (pitOf(g, fld(g), p.id).so + 1) + " strikeouts tonight.", "color"));
    recordPA(g, b, { ab: 1, so: 1 }); pitOf(g, fld(g), p.id).so++; seasonPit(g, p.id).so++;
    if (myBatting(g)) ev.push({ crowd: 0.35 }, sndEv("groan", 0, 0.5)); else ev.push(sndEv("cheer_small", 0, 0.7));
    return ev.concat(outMade(g, 1), endPA(g));
  }
  ev.push(ump(g, how === "looking" ? "Strike!" : "Strike!"));
  ev.push(sayEv((how === "looking" ? pitchWords(f) + " called strike." : "Swing and a miss at a " + PITCHES[f.type].name + ".") + " " + countText(g) + ".", "pbp"));
  g.phase = "prepitch"; g.wait = 0.5;
  return ev;
}
function foul(g, f, timing) {
  var ev = [sndEv("bat_foul", timing < 0 ? -0.6 : 0.6), sndEv("ooh", 0, 0.4)];
  if (g.strikes < 2) g.strikes++;
  ev.push(ump(g, "Foul ball."));
  ev.push(sayEv(g.rng.pick(["Fouled back.", "Fouled off " + (timing < 0 ? "into the left field seats." : "down the right field line."), "Just foul.", "Spoiled that one."]) + " " + countText(g) + ".", "pbp"));
  g.phase = "prepitch"; g.wait = 0.5;
  return ev;
}
function bunt(g, f) {
  var r = g.rng, b = batter(g), ev = [sndEv("bat_jam")]; g.manager.bunt = false;
  if (r() < 0.25) { if (g.strikes < 2) g.strikes++; return ev.concat([ump(g, "Foul ball."), sayEv("Bunted foul. " + countText(g) + ".", "pbp")]); }
  ev.push(sayEv(b.name + " squares and lays down the bunt...", "pbp"));
  if (g.bases.some(Boolean) && r() < 0.78) {
    var moved = g.bases.slice(); g.bases = [null, null, null]; var runs = 0;
    if (moved[2]) { if (g.outs < 2 && r() < 0.35) { runs += scoreRunner(g, moved[2], b, true); } else g.bases[2] = moved[2]; }
    if (moved[1]) g.bases[2] = g.bases[2] ? g.bases[2] : moved[1]; if (moved[0]) g.bases[1] = moved[0];
    ev.push(sayEv("A good sacrifice. The runners move up, and " + b.name + " is thrown out at first.", "pbp"), sndEv("glove"));
    recordPA(g, b, { rbi: runs }); g.phase = "nextbatter";
    return ev.concat(outMade(g, 1), endPA(g));
  }
  if (r() < 0.3) { ev.push(sayEv("And he beats it out! A bunt single!", "pbp"), sndEv("cheer", 0, 0.7)); recordPA(g, b, { ab: 1, h: 1 }); hitAllowed(g); return ev.concat(advance(g, b, 1, true), endPA(g)); }
  ev.push(sayEv("Popped up! The pitcher has it.", "pbp"), sndEv("glove")); recordPA(g, b, { ab: 1 });
  return ev.concat(outMade(g, 1), endPA(g));
}

// ---- The ball is in play ----------------------------------------------------------------------------------------------
var FIELDERS = { left: { GB: "3B", LD: "LF", FB: "LF", PU: "3B" }, leftc: { GB: "SS", LD: "CF", FB: "CF", PU: "SS" }, center: { GB: "P", LD: "CF", FB: "CF", PU: "2B" }, rightc: { GB: "2B", LD: "CF", FB: "RF", PU: "2B" }, right: { GB: "1B", LD: "RF", FB: "RF", PU: "1B" } };
var FIELD_WORDS = { left: "to left", leftc: "to left center", center: "up the middle", rightc: "to right center", right: "to right" };
function inPlay(g, f, q, timing) {
  var b = batter(g), p = pitcher(g), r = g.rng, ev = [];
  var pull = b.bats === "L" ? 1 : -1;   // a right-handed batter pulls to the left
  var dirNum = clamp(timing * (userBats(g) ? 6 : 4) * -pull + r.range(-0.9, 0.9) + pull * 0.25, -2, 2);
  var dir = ["left", "leftc", "center", "rightc", "right"][Math.round(dirNum) + 2];
  var power = b.power / 100;
  var t = r(), kind = t < 0.43 - q * 0.12 ? "GB" : t < 0.65 ? "LD" : t < 0.92 ? "FB" : "PU";
  if (q > 0.82 && kind === "GB") kind = "LD";
  var hit = null;
  if (kind === "FB" && r() < (0.035 + power * 0.19) * (0.5 + q) * (f.inZone ? 1 : 0.6)) hit = "HR";
  else if (kind === "LD") hit = r() < 0.45 + q * 0.2 ? (r() < 0.68 - power * 0.12 ? "1B" : r() < 0.88 ? "2B" : "3B") : null;
  else if (kind === "GB") hit = r() < 0.13 + q * 0.08 + b.speed / 1000 ? (r() < 0.93 ? "1B" : "2B") : null;
  else if (kind === "FB") hit = r() < 0.05 + q * 0.08 ? (r() < 0.45 ? "1B" : r() < 0.85 ? "2B" : "3B") : null;
  if (hit === "3B" && b.speed < 45 && r() < 0.6) hit = "2B";
  var fielderPos = FIELDERS[dir][kind], fielder = fieldPlayer(g, fielderPos);
  var crack = hit === "HR" ? "bat_crush" : q > 0.6 ? "bat_crack" : kind === "GB" ? "bat_ground" : "bat_crack";
  ev.push(sndEv(crack, dirNum / 2.4));
  // An error now and then.
  if (!hit && kind !== "PU" && r() < 0.025 + (60 - (fielder ? fielder.defense : 60)) / 2500) {
    ev.push(sayEv(battedWords(kind, dir) + "... and it's bobbled! " + (fielder ? fielder.name : "The fielder") + " can't make the play. " + b.name + " is safe on the error.", "pbp"), sndEv("cheer", 0, 0.6));
    fld(g).errors++; recordPA(g, b, { ab: 1 });
    return ev.concat(advance(g, b, 1, false, true), endPA(g));
  }
  if (hit) return ev.concat(hitBall(g, b, hit, kind, dir, q));
  return ev.concat(outBall(g, b, kind, dir, fielderPos, fielder, q));
}
function fieldPlayer(g, pos) {
  var side = fld(g); if (pos === "P") return pitcher(g);
  var list = side.team.hitters; for (var i = 0; i < list.length; i++) if (list[i].pos === pos) return list[i];
  return null;
}
function battedWords(kind, dir) {
  if (kind === "GB") return "Ground ball " + FIELD_WORDS[dir];
  if (kind === "LD") return "Line drive " + FIELD_WORDS[dir];
  if (kind === "PU") return "Popped up";
  return "Fly ball " + FIELD_WORDS[dir];
}
function hitAllowed(g) { var p = pitcher(g); pitOf(g, fld(g), p.id).h++; seasonPit(g, p.id).h++; bat(g).hits++; }
function hitBall(g, b, hit, kind, dir, q) {
  var ev = [], r = g.rng, bases = { "1B": 1, "2B": 2, "3B": 3, HR: 4 }[hit];
  hitAllowed(g);
  var mineHit = myBatting(g);
  if (hit === "HR") {
    var runners = g.bases.filter(Boolean).length;
    var call = r.pick(["Swung on and hit deep " + FIELD_WORDS[dir] + "... way back... that ball is gone!", "There's a long drive " + FIELD_WORDS[dir] + "... it is high... it is far... it is out of here!", "Crushed " + FIELD_WORDS[dir] + "! Goodbye, baseball!"]);
    ev.push(sayEv(call, "pbp", true), { crowd: mineHit ? 1 : 0.4 }, sndEv(mineHit || bat(g) === g.home ? "cheer_big" : "groan", 0, 1));
    if (bat(g) === g.home) ev.push(sndEv("fireworks", 0, 0.8), { music: "homer" });
    ev.push(sayEv((runners === 3 ? "A grand slam for " : runners ? "A " + (runners + 1) + "-run homer for " : "A solo home run for ") + b.name + "! " + cap(scoreText(afterRuns(g, runners + 1))) + ".", "pbp"));
    var p = pitcher(g); pitOf(g, fld(g), p.id).hr++; seasonPit(g, p.id).hr++;
    var sb = seasonBat(g, b.id); ev.push(sayEv("That's his " + ord(sb.hr + 1) + " home run of the season. " + g.rng.pick(["What a swing!", "He got all of that one.", "No doubt about it."]), "color"));
    if (mineHit) { g.homeRuns++; g.season.money += 2; ev.push(sayEv("Two dollars for your snack money, for that home run!", "help")); }
    recordPA(g, b, { ab: 1, h: 1, hr: 1 });
    return ev.concat(advance(g, b, 4, true), endPA(g));
  }
  var words = { "1B": "a base hit", "2B": "a double", "3B": "a triple" }[hit];
  ev.push(sayEv(battedWords(kind, dir) + "... " + r.pick(["and that's " + words + "!", "it falls in for " + words + "!", hit === "1B" ? "base hit!" : "into the gap for " + words + "!"]), "pbp"));
  ev.push(sndEv(mineHit ? "cheer" : "cheer_small", 0, mineHit ? 0.9 : 0.4));
  recordPA(g, b, { ab: 1, h: 1, d: hit === "2B" ? 1 : 0, t: hit === "3B" ? 1 : 0 });
  return ev.concat(advance(g, b, bases, true), endPA(g));
}
function afterRuns(g, n) { var copy = { away: { runs: g.away.runs, team: g.away.team }, home: { runs: g.home.runs, team: g.home.team } }; (g.top ? copy.away : copy.home).runs += n; return copy; }
function outBall(g, b, kind, dir, pos, fielder, q) {
  var ev = [], r = g.rng, name = fielder ? fielder.name : "the fielder";
  if (kind === "GB") {
    // A double play?
    if (g.bases[0] && g.outs < 2 && r() < 0.48 - b.speed / 500) {
      ev.push(sayEv("Ground ball " + FIELD_WORDS[dir] + "... " + name + " to second for one, on to first... double play!", "pbp"), sndEv("glove"), sndEv(myBatting(g) ? "groan" : "cheer", 0, 0.6));
      var lead = g.bases[0]; g.bases[0] = null;
      var runs = 0, moved = [null, g.bases[1], g.bases[2]];
      if (g.outs === 0 && moved[2]) { runs += scoreRunner(g, moved[2], null, true); moved[2] = null; }
      g.bases = [null, null, moved[1] ? moved[1] : moved[2]]; if (moved[1] && moved[2]) g.bases[2] = moved[1];
      recordPA(g, b, { ab: 1 }); void lead;
      return ev.concat(outMade(g, 2), endPA(g));
    }
    ev.push(sayEv("Ground ball " + FIELD_WORDS[dir] + ". " + name + " fields it" + (pos === "1B" ? " and steps on the bag." : ", throws to first... in time!"), "pbp"), sndEv("glove"));
    var adv = 0, before = g.bases.slice();
    if (g.outs < 2) {
      g.bases = [null, null, null];
      if (before[2] && r() < 0.55) adv += scoreRunner(g, before[2], b, true); else if (before[2]) g.bases[2] = before[2];
      if (before[1]) { if (!g.bases[2]) g.bases[2] = before[1]; else g.bases[1] = before[1]; }
      if (before[0]) g.bases[1] = before[0];
      if (adv) ev.push(sayEv("The runner scores from third on the play.", "pbp"));
    }
    recordPA(g, b, { ab: 1, rbi: adv });
    return ev.concat(outMade(g, 1), endPA(g));
  }
  if (kind === "PU") { ev.push(sayEv("Popped up. " + name + " settles under it... and makes the catch.", "pbp"), sndEv("glove")); recordPA(g, b, { ab: 1 }); return ev.concat(outMade(g, 1), endPA(g)); }
  if (kind === "LD") { ev.push(sayEv("Line drive " + FIELD_WORDS[dir] + "... right at " + name + ". Caught.", "pbp"), sndEv("glove")); recordPA(g, b, { ab: 1 }); return ev.concat(outMade(g, 1), endPA(g)); }
  // A fly ball: maybe a sacrifice fly.
  var deep = q > 0.45;
  ev.push(sayEv("Fly ball " + FIELD_WORDS[dir] + (deep ? ", deep... " : "... ") + name + " under it... and makes the catch.", "pbp"), sndEv("glove"));
  if (g.bases[2] && g.outs < 2 && deep && r() < 0.8) {
    var runner = g.bases[2]; g.bases[2] = null;
    ev.push(sayEv("Here comes the runner from third... he tags and scores! A sacrifice fly.", "pbp"), sndEv(myBatting(g) ? "cheer" : "cheer_small", 0, 0.6));
    var rb = scoreRunner(g, runner, b, true); recordPA(g, b, { rbi: rb });
    return ev.concat(outMade(g, 1), endPA(g));
  }
  recordPA(g, b, { ab: 1 });
  return ev.concat(outMade(g, 1), endPA(g));
}
// Runners move after a hit (or a walk with force), the batter takes his base.
function advance(g, b, bases, hit, error) {
  var ev = [], r = g.rng, old = g.bases.slice(), rbi = 0; g.bases = [null, null, null];
  var place = function (runner, to) { if (to >= 3) { rbi += scoreRunner(g, runner, error ? null : b, !error && runner.earned !== false); ev.push(sayEv(runner.name + " scores!", "pbp")); } else if (!g.bases[to]) g.bases[to] = runner; else if (to < 2 && !g.bases[to + 1]) g.bases[to + 1] = runner; else { rbi += scoreRunner(g, runner, error ? null : b, true); ev.push(sayEv(runner.name + " scores!", "pbp")); } };
  for (var i = 2; i >= 0; i--) {
    var run = old[i]; if (!run) continue;
    var extra = 0;
    if (hit && bases === 1 && i === 1 && r() < 0.55 + (run.speed - 50) / 200) extra = 1;
    if (hit && bases === 1 && i === 0 && r() < 0.28 + (run.speed - 50) / 250) extra = 1;
    if (hit && bases === 2 && i === 0 && r() < 0.42 + (run.speed - 50) / 200) extra = 1;
    place(run, i + bases + extra);
  }
  var runner = { id: b.id, name: b.name, speed: b.speed, earned: !error, pitcher: pitcher(g).id };
  if (bases >= 4) { rbi += scoreRunner(g, runner, b, true); } else g.bases[bases - 1] = runner;
  if (rbi && !error) { boxOf(g, bat(g), b.id).rbi += rbi; seasonBat(g, b.id).rbi += rbi; }
  return ev;
}
function advanceForced(g, b) {
  var ev = [], rbi = 0, runner = { id: b.id, name: b.name, speed: b.speed, earned: true, pitcher: pitcher(g).id };
  if (g.bases[0]) { if (g.bases[1]) { if (g.bases[2]) { rbi += scoreRunner(g, g.bases[2], b, true); ev.push(sayEv("A run is walked in!", "pbp")); } g.bases[2] = g.bases[1]; } g.bases[1] = g.bases[0]; }
  g.bases[0] = runner;
  if (rbi) { boxOf(g, bat(g), b.id).rbi += rbi; seasonBat(g, b.id).rbi += rbi; }
  return ev;
}
// A run scores. Returns 1 if it counts as a run batted in.
function scoreRunner(g, runner, by, earned) {
  var side = bat(g); side.runs++;
  var inn = g.inning - 1; side.line[inn] = (side.line[inn] || 0) + 1;
  var rb = boxOf(g, side, runner.id); rb.r++; seasonBat(g, runner.id).r++;
  var pid = runner.pitcher || pitcher(g).id, fs = fld(g);
  pitOf(g, fs, pid).r++; seasonPit(g, pid).r++;
  if (earned && runner.earned !== false) { pitOf(g, fs, pid).er++; seasonPit(g, pid).er++; }
  return by ? 1 : 0;
}
function recordPA(g, b, add) {
  var box = boxOf(g, bat(g), b.id), sb = seasonBat(g, b.id);
  box.pa++; sb.pa++;
  for (var k in add) { if (k === "rbi") { box.rbi += add.rbi || 0; sb.rbi += add.rbi || 0; continue; } box[k] = (box[k] || 0) + add[k]; sb[k] = (sb[k] || 0) + add[k]; }
  g.plays.push({ inning: g.inning, top: g.top, batter: b.id, add: add });
}
function outMade(g, n) {
  var p = pitcher(g); pitOf(g, fld(g), p.id).outs += Math.min(n, 3 - g.outs); seasonPit(g, p.id).outs += Math.min(n, 3 - g.outs);
  g.outs += n; if (g.outs > 3) g.outs = 3;
  return [];
}
// After each batter: walk-off? side retired? the next batter.
function endPA(g) {
  var ev = [], side = bat(g);
  side.next = (side.next + 1) % 9; g.balls = 0; g.strikes = 0;
  if (g.manager) { g.manager.take = false; g.manager.bunt = false; g.manager.steal = false; }
  if (!g.top && g.inning >= 9 && g.home.runs > g.away.runs) { g.phase = "final"; g.wait = 2.5; ev.push(sayEv("And that will end it! The " + g.home.team.name + " win it in the bottom of the " + ord(g.inning) + "!", "pbp", true), sndEv("cheer_big"), sndEv("fireworks"), { music: "win" }); return ev; }
  if (g.outs >= 3) { g.phase = "halfend"; g.wait = 1.2; return ev; }
  var talk = aiManage(g);
  ev = ev.concat(talk);
  if (g.outs > 0 || g.bases.some(Boolean)) if (g.rng() < 0.35) ev.push(sayEv(cap(outsText(g)) + ", " + basesText(g) + ".", "pbp"));
  g.phase = "nextbatter"; g.wait = 0.8;
  return ev;
}
// The computer manager changes pitchers when one is tired or hit hard.
function aiManage(g) {
  var side = fld(g), ev = [];
  // Your own pitcher is changed for you only when he is very tired; P changes him any time.
  return changeIfTired(g, side, false, side.team.id === g.mine ? 25 : 0);
}
function changeIfTired(g, side, force, slack) {
  var p = findPlayer(side.team, side.pitcher), st = pitOf(g, side, p.id), ev = [];
  var limit = p.role === "SP" ? 70 + p.stamina * 0.45 : 15 + p.stamina * 0.5;
  var shelled = st.r >= (p.role === "SP" ? 6 : 3);
  if (!force && st.pc < limit + (slack || 0) && !(shelled && !slack)) return ev;
  var next = null;
  var late = g.inning >= 9 && Math.abs(g.home.runs - g.away.runs) <= 3;
  var pool = side.team.relievers.filter(function (x) { return side.pitchers.indexOf(x.id) < 0; });
  if (late) next = pool.filter(function (x) { return x.role === "CL"; })[0];
  if (!next) next = pool.filter(function (x) { return x.role !== "CL"; })[0] || pool[0];
  if (!next) return ev;
  side.pitcher = next.id; side.pitchers.push(next.id); pitOf(g, side, next.id); side.pit[next.id].g = 1;
  ev.push(sndEv("organ_short", 0, 0.6), sayEv("There's a pitching change for the " + side.team.name + ". " + p.name + " is done after " + st.pc + " pitches.", "pbp"));
  ev.push(sayEv("Now pitching for the " + side.team.name + ", number " + next.num + ", " + next.name + ".", "pa"));
  return ev;
}
function nextHalf(g) {
  var ev = [], side = bat(g), inn = g.inning - 1;
  side.line[inn] = side.line[inn] || 0;
  ev.push(sndEv("organ_short", 0, 0.5));
  var lead = (g.top ? "That's the end of the top of the " : "And that will end the ") + ord(g.inning) + ". " + cap(scoreText(g)) + ".";
  // Game over after the top of the 9th (or later) if the home team leads, or after a full extra inning.
  if (g.top && g.inning >= 9 && g.home.runs > g.away.runs) { g.phase = "final"; g.wait = 1.5; return ev.concat([sayEv("That's the ballgame! The " + g.home.team.name + " hold on.", "pbp", true), sndEv("cheer_big"), { music: "win" }]); }
  if (!g.top && g.inning >= 9 && g.home.runs !== g.away.runs) { g.phase = "final"; g.wait = 1.5; return ev.concat([sayEv("That's the ballgame! The " + g.away.team.name + " win it!", "pbp", true), sndEv("groan"), { music: "organ_short" }]); }
  ev.push(sayEv(lead, "pbp"));
  if (g.top) { g.top = false; } else { g.top = true; g.inning++; if (g.inning > 9) ev.push(sayEv("We're going to extra innings!", "color")); }
  g.outs = 0; g.balls = 0; g.strikes = 0; g.bases = [null, null, null];
  if (g.inning === 7 && !g.top && !g.seventh) { g.seventh = true; ev.push(sayEv("Ladies and gentlemen, please rise for the seventh inning stretch!", "pa"), { music: "stretch" }, { crowd: 0.8 }); }
  else if (g.rng() < 0.5) ev.push(sayEv(g.rng.pick(VENDOR_CALLS), "vendor"));
  if (g.rng() < 0.4 && g.inning <= 9) ev.push(sayEv(g.rng.pick(["Don't forget, the concession stands are open. Press C for something to eat.", "A great time to grab a snack. The stands are open behind section one-twelve.", "Hot dogs are on the grill. Press C to visit the concession stand."]), "pa"));
  ev = ev.concat(changeIfTired(g, fld(g)));
  g.phase = "nextbatter"; g.wait = 2.0;
  ev.push(sayEv((g.top ? "Top of the " : "Bottom of the ") + ord(g.inning) + ". The " + bat(g).team.name + " come to bat.", "pbp"));
  return ev;
}
function finishGame(g) {
  var ev = [], s = g.season, home = g.home, away = g.away;
  g.over = true; g.phase = "over";
  var win = home.runs > away.runs ? home : away, lose = win === home ? away : home;
  g.winner = win.team.id;
  // Win and loss for the pitchers: the pitcher of record, kept simple.
  var wp = win.pitchers[0], lp = lose.pitchers[0];
  if (win.pitchers.length > 1 && pitOf(g, win, wp).outs < 15) wp = win.pitchers[1];
  pitOf(g, win, wp).w = 1; pitOf(g, lose, lp).l = 1; seasonPit(g, wp).w++; seasonPit(g, lp).l++;
  var closer = win.pitchers[win.pitchers.length - 1];
  if (closer !== wp && win.runs - lose.runs <= 3) { pitOf(g, win, closer).sv = 1; seasonPit(g, closer).sv++; }
  [home, away].forEach(function (side) {
    for (var id in side.box) if (side.box[id].pa) seasonBat(g, id).g++;
    for (var pid in side.pit) { seasonPit(g, pid).g++; if (side.pit[pid].gs) seasonPit(g, pid).gs++; seasonPit(g, pid).pc += side.pit[pid].pc; }
    side.team.rotation++;
  });
  s.standings[win.team.id].w++; s.standings[lose.team.id].l++;
  var myWin = win.team.id === s.myTeam;
  s.money += myWin ? 10 : 4;
  // The rest of today's games are played out quickly, for the standings.
  var others = simulateOthers(s, g.rng);
  s.played++;
  s.log.push({ day: s.played, home: home.team.id, away: away.team.id, hr: home.runs, ar: away.runs });
  ev.push(sayEv("Final score: " + scoreText(g) + ". " + pitchLine(g, wp, win) + " " + pitchLine(g, lp, lose), "pbp"));
  ev.push(sayEv((myWin ? "A win for your " + teamName(s.teams[s.myTeam]) + "! Ten dollars for the concession stands next time." : "A tough loss tonight. Four dollars for snacks next game. We'll get them tomorrow.") + " " + others, "color"));
  ev.push({ crowd: 0.3 });
  return ev;
}
function pitchLine(g, pid, side) { var p = findPlayer(side.team, pid), st = side.pit[pid]; return p.name + " gets the " + (st.w ? "win" : "loss") + "."; }
function simulateOthers(s, rng) {
  var day = s.schedule[s.played] || [], words = [];
  day.forEach(function (m) {
    if (m.home === s.myTeam || m.away === s.myTeam) return;
    var r = quickGame(s, m.home, m.away, rng);
    words.push(s.teams[r.win].name + " " + Math.max(r.hr, r.ar) + ", " + s.teams[r.lose].name + " " + Math.min(r.hr, r.ar));
  });
  return words.length ? "Around the league: " + words.join(". ") + "." : "";
}
// A whole game with no talking, for the other teams and for tests.
function quickGame(s, homeId, awayId, rng) {
  var save = s.myTeam, oldPlayed = s.played;
  var g = newGame(s, { mode: "manage", pace: "fast", seed: Math.floor(rng() * 1e9) + 1 });
  g.home = g.home.team.id === homeId ? g.home : g.home; // the schedule entry is the player's; rebuild sides for these teams
  var mk = function (t) { var sp = t.starters[t.rotation % t.starters.length], box = {}; t.order.forEach(function (id) { box[id] = blankBat(); }); var pit = {}; pit[sp.id] = blankPit(); pit[sp.id].gs = 1; return { team: t, order: t.order.slice(), next: 0, pitcher: sp.id, pitchers: [sp.id], box: box, pit: pit, runs: 0, hits: 0, errors: 0, line: [], used: {} }; };
  g.home = mk(s.teams[homeId]); g.away = mk(s.teams[awayId]); g.mine = "__none__"; g.quick = true;
  var guard = 0;
  gameStart(g);
  while (g.phase !== "final" && guard++ < 20000) gameTick(g, 0.5, false);
  // Record it like a real game, but without counting it as the player's day.
  var win = g.home.runs > g.away.runs ? g.home : g.away, lose = win === g.home ? g.away : g.home;
  s.standings[win.team.id].w++; s.standings[lose.team.id].l++;
  [g.home, g.away].forEach(function (side) { for (var id in side.box) if (side.box[id].pa) seasonBat(g, id).g++; for (var pid in side.pit) { seasonPit(g, pid).g++; if (side.pit[pid].gs) seasonPit(g, pid).gs++; } side.team.rotation++; });
  s.myTeam = save; s.played = oldPlayed;
  return { win: win.team.id, lose: lose.team.id, hr: g.home.runs, ar: g.away.runs, game: g };
}

// ---- Keys ---------------------------------------------------------------------------------------------------------------
// Actions: "swing", "power", "space", "pitch1".."pitch4", "up", "down", "left", "right", "zone1".."zone9",
// "steal", "bunt", "take", "walk", "change", "go", "situation", "count", "box"
function gameKey(g, a, at) {
  var ev = [];
  if (g.over) return ev;
  if (g.mode === "cage") { var ck = cageKey(g, a); if (ck) return ck; if (a !== "swing" && a !== "power") return ev; }
  if (a === "situation") return [sayEv(situation(g) + " " + countText(g) + " to " + batter(g).name + ".", "help", true)];
  if (a === "count") return [sayEv("The count is " + countText(g) + ", " + outsText(g) + ".", "help", true)];
  if (a === "pitchinfo") { var p0 = pitcher(g); return [sayEv(p0.name + " has thrown " + pitOf(g, fld(g), p0.id).pc + " pitches.", "help", true)]; }
  // Batting: swing while the ball is on its way.
  if ((a === "swing" || a === "power") && g.flight && userBats(g)) {
    var f = g.flight;
    if (f.swung) return ev;
    f.swung = true; f.swingAt = (at === undefined ? f.t : at - (g.t - f.t)); f.power = a === "power";
    if (f.swingAt < f.windup) { f.swingAt = f.windup; }
    return [sndEv("swish", 0, 0.5)];
  }
  // Pitching: choose, aim, and the meter.
  if (userPitches(g) && g.phase === "waitchoice") {
    var p = pitcher(g);
    var m = /^pitch([1-4])$/.exec(a);
    if (m && !g.meter) { var t = p.mix[parseInt(m[1], 10) - 1]; if (!t) return [sayEv("He does not throw a fourth pitch.", "help", true)]; g.choice.pitch = t; return [sndEv("click"), sayEv(cap(PITCHES[t].name) + ".", "help", true)]; }
    var z = /^zone([1-9])$/.exec(a);
    if (z && !g.meter) { g.choice.zone = parseInt(z[1], 10); return [sndEv("click"), sayEv(zoneWords(g.choice.zone), "help", true)]; }
    var moves = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] };
    if (moves[a] && !g.meter) {
      var zn = g.choice.zone, col = (zn - 1) % 3, row = Math.floor((zn - 1) / 3), out = g.choice.outside || false;
      col += moves[a][0]; row += moves[a][1];
      if (col < 0 || col > 2 || row < 0 || row > 2) { g.choice.outside = true; col = clamp(col, 0, 2); row = clamp(row, 0, 2); g.choice.zone = row * 3 + col + 1; return [sndEv("click"), sayEv(zoneWords(g.choice.zone) + ", just off the plate, to tempt him.", "help", true)]; }
      g.choice.outside = false; g.choice.zone = row * 3 + col + 1; void out;
      return [sndEv("click", (col - 1) * 0.6), sayEv(zoneWords(g.choice.zone), "help", true)];
    }
    if (a === "space" || a === "swing") {
      if (!g.meter) { g.meter = { t: 0, len: DIFFICULTY[g.difficulty].meter, band: -1 }; return [sndEv("click"), sayEv("Meter.", "help", true)]; }
      var acc = 1 - Math.abs(meterPos(g) - 1);
      g.meter = null; g.phase = "prepitch";
      var choice = { type: g.choice.pitch, zone: g.choice.outside ? 0 : g.choice.zone, accuracy: clamp(acc, 0, 1) };
      if (g.choice.outside) { g.choice.outside = false; }
      ev.push(sayEv(acc > 0.9 ? "Right on the spot." : acc > 0.7 ? "Close to the spot." : "Wild!", "help", true));
      return ev.concat(throwPitch(g, choice));
    }
  }
  // The manager's choices, for the next pitch. In play mode they work too, for your team.
  var mine = bat(g).team.id === g.mine;
  g.manager = g.manager || {};
  if (a === "steal") {
    if (!mine) return [sayEv("You can steal only when your team is batting.", "help", true)];
    var who = g.bases[1] && !g.bases[2] ? 1 : g.bases[0] && !g.bases[1] ? 0 : -1;
    if (who < 0) return [sayEv("There is no runner who can steal.", "help", true)];
    return ev.concat(steal(g, who));
  }
  if (a === "bunt") { if (!mine) return [sayEv("Your team is not batting.", "help", true)]; g.manager.bunt = true; return [sayEv("The bunt sign is on.", "help", true)]; }
  if (a === "take") { if (!mine) return [sayEv("Your team is not batting.", "help", true)]; g.manager.take = true; return [sayEv("He'll take this pitch.", "help", true)]; }
  if (a === "walk") {
    if (mine) return [sayEv("Your team is batting.", "help", true)];
    if (g.flight || g.meter) return ev;
    var b = batter(g); ev.push(sayEv("The " + fld(g).team.name + " will intentionally walk " + b.name + ".", "pbp"), ump(g, "Take your base."));
    recordPA(g, b, { bb: 1 }); pitOf(g, fld(g), pitcher(g).id).bb++; seasonPit(g, pitcher(g).id).bb++;
    if (g.phase === "waitchoice") g.phase = "prepitch";
    return ev.concat(advanceForced(g, b), endPA(g));
  }
  if (a === "change") {
    if (mine) return [sayEv("Your team is batting. You can change pitchers when you are in the field.", "help", true)];
    if (g.flight || g.meter) return ev;
    var c = changeIfTired(g, fld(g), true);
    return c.length ? c : [sayEv("There are no fresh pitchers left in the bullpen.", "help", true)];
  }
  if (a === "go" || a === "space") { g.wait = 0; return ev; }
  return ev;
}
function zoneWords(z) { var rows = ["low", "middle", "high"], cols = ["left", "middle", "right"], c = (z - 1) % 3, r = Math.floor((z - 1) / 3); return c === 1 && r === 1 ? "Right down the middle." : cap(rows[r]) + " and " + (c === 1 ? "over the middle" : cols[c]) + "."; }
function meterPos(g) { var m = g.meter; if (!m) return 0; var x = (m.t % (m.len * 2)) / m.len; return x <= 1 ? x : 2 - x; }
function steal(g, from) {
  var r = g.rng, runner = g.bases[from], c = fieldPlayer(g, "C"), ev = [];
  var chance = 0.5 + (runner.speed - 50) / 130 - ((c ? c.arm : 50) - 50) / 300 - (from === 1 ? 0.08 : 0);
  ev.push(sayEv("And there goes " + runner.name + "! The throw...", "pbp", true), sndEv("glove"));
  g.bases[from] = null;
  if (r() < chance) {
    g.bases[from + 1] = runner; ev.push(sayEv("Safe! He steals " + (from === 0 ? "second" : "third") + "!", "pbp"), ump(g, "Safe!"), sndEv("cheer", 0, 0.7));
    boxOf(g, bat(g), runner.id).sb++; seasonBat(g, runner.id).sb++;
  } else {
    ev.push(sayEv("Out! He's caught stealing.", "pbp"), ump(g, "You're out!"), sndEv("groan", 0, 0.6));
    boxOf(g, bat(g), runner.id).cs++; seasonBat(g, runner.id).cs++;
    ev = ev.concat(outMade(g, 1));
    if (g.outs >= 3) { g.phase = "halfend"; g.wait = 1.2; }
  }
  return ev;
}

// ---- Words for the screen: status, buttons, box score, stats -----------------------------------------------------------------
function gameStatus(g) {
  var b = g.phase === "over" ? null : batter(g), p = pitcher(g);
  return cap(scoreText(g)) + ". " + cap(inningName(g)) + ", " + outsText(g) + ", " + basesText(g) + "." + (b ? " " + b.name + " batting, count " + countText(g) + ". " + p.name + " pitching, " + pitOf(g, fld(g), p.id).pc + " pitches." : "");
}
// The on-screen buttons. The number and order stay the same; only the words change.
function gameButtons(g) {
  if (g.mode === "cage") return [{ action: "swing", label: "Swing (Space)" }, { action: "power", label: "Power swing (Shift)" }, { action: "situation", label: "How am I doing? (S)" },
    { action: "faster", label: "Faster pitches (F)" }, { action: "slower", label: "Slower pitches (L)" }, { action: "stop", label: "Step out of the cage (Q)" }];
  var bt = userBats(g), pt = userPitches(g), mineBat = bat(g).team.id === g.mine, mix = pitcher(g).mix;
  var main = bt ? "Swing (Space)" : pt ? (g.meter ? "Throw now (Space)" : "Start the pitch meter (Space)") : "Next (Space)";
  return [
    { action: bt ? "swing" : "space", label: main },
    { action: bt ? "power" : pt ? "pitch1" : "count", label: bt ? "Power swing (Shift)" : pt ? "1: " + cap(PITCHES[mix[0]].name) : "Count (O)" },
    { action: pt ? "pitch2" : mineBat ? "steal" : "walk", label: pt ? "2: " + cap(PITCHES[mix[1]].name) : mineBat ? "Steal (T)" : "Intentional walk (W)" },
    { action: pt ? "pitch3" : mineBat ? "bunt" : "change", label: pt ? "3: " + cap(PITCHES[mix[2] || "CH"].name) : mineBat ? "Bunt (B)" : "Change pitcher (P)" },
    { action: pt ? "change" : mineBat ? "take" : "pitchinfo", label: pt ? "Change pitcher (P)" : mineBat ? "Take a pitch (K)" : "Pitch count (N)" },
    { action: "situation", label: "Situation (S)" }
  ];
}
function lineScore(g) {
  var n = Math.max(9, g.inning), rows = [g.away, g.home].map(function (side) {
    var cells = []; for (var i = 0; i < n; i++) cells.push(side.line[i] === undefined ? "-" : String(side.line[i]));
    return side.team.name + ": " + cells.join(" ") + ". Runs " + side.runs + ", hits " + side.hits + ", errors " + side.errors + ".";
  });
  return rows;
}
function boxScore(g) {
  var out = ["Line score, by inning."].concat(lineScore(g));
  [g.away, g.home].forEach(function (side) {
    out.push("", side.team.name + " batting: at bats, runs, hits, runs batted in, walks, strikeouts.");
    side.order.forEach(function (id) { var p = findPlayer(side.team, id), b = side.box[id] || blankBat(); out.push(p.name + ", " + p.pos + ": " + b.ab + " AB, " + b.r + " R, " + b.h + " H, " + b.rbi + " RBI, " + b.bb + " BB, " + b.so + " K" + (b.hr ? ", " + b.hr + " HR" : "") + (b.d ? ", " + b.d + " 2B" : "") + "."); });
    out.push(side.team.name + " pitching: innings, hits, runs, earned runs, walks, strikeouts, pitches.");
    side.pitchers.forEach(function (id) { var p = findPlayer(side.team, id), st = side.pit[id]; out.push(p.name + ": " + ip(st.outs) + " IP, " + st.h + " H, " + st.r + " R, " + st.er + " ER, " + st.bb + " BB, " + st.so + " K, " + st.pc + " pitches" + (st.w ? ", win" : st.l ? ", loss" : st.sv ? ", save" : "") + "."); });
  });
  if (g.snacks.length) out.push("", "Your snacks tonight: " + g.snacks.map(function (id) { return standItem(id).short; }).join(", ") + ".");
  return out;
}
function standings(s) {
  return Object.keys(s.standings).map(function (id) { var t = s.standings[id]; return { id: id, w: t.w, l: t.l, pct: t.w + t.l ? t.w / (t.w + t.l) : 0 }; })
    .sort(function (a, b) { return b.pct - a.pct || b.w - a.w; })
    .map(function (row, i, all) { var gb = ((all[0].w - row.w) + (row.l - all[0].l)) / 2; return (i + 1) + ". " + teamName(s.teams[row.id]) + ": " + row.w + " wins, " + row.l + " losses" + (gb > 0 ? ", " + gb + " games back" : "") + "."; });
}
function teamStats(s, id) {
  var t = s.teams[id], out = [teamName(t) + " batting: games, average, on-base, slugging, home runs, runs batted in, stolen bases."];
  t.hitters.concat(t.bench).forEach(function (p) { var b = (s.stats[p.id] || {}).bat || blankBat(); out.push(p.name + ", " + p.pos + ": " + b.g + " G, " + fmt3(avg(b)) + " AVG, " + fmt3(obp(b)) + " OBP, " + fmt3(slg(b)) + " SLG, " + b.hr + " HR, " + b.rbi + " RBI, " + b.sb + " SB."); });
  out.push("", teamName(t) + " pitching: wins, losses, earned run average, innings, strikeouts, saves.");
  t.starters.concat(t.relievers).forEach(function (p) { var q = (s.stats[p.id] || {}).pit || blankPit(); out.push(p.name + " (" + (p.role === "SP" ? "starter" : p.role === "CL" ? "closer" : "reliever") + "): " + q.w + "-" + q.l + ", " + era(q).toFixed(2) + " ERA, " + ip(q.outs) + " IP, " + q.so + " K" + (q.sv ? ", " + q.sv + " saves" : "") + "."); });
  return out;
}
function leaders(s) {
  var bats = [], pits = [];
  for (var tid in s.teams) allPlayers(s.teams[tid]).forEach(function (p) { var st = s.stats[p.id]; if (!st) return; if (p.pos !== "P") bats.push({ p: p, t: tid, b: st.bat }); else pits.push({ p: p, t: tid, q: st.pit }); });
  var line = function (title, list, val, show) { var top = list.slice().sort(function (a, b) { return val(b) - val(a); }).slice(0, 3); return title + ": " + (top.length ? top.map(function (x) { return x.p.name + " of the " + s.teams[x.t].name + ", " + show(x); }).join("; ") : "none yet") + "."; };
  var games = Math.max(1, s.played);
  return [
    line("Batting average", bats.filter(function (x) { return x.b.pa >= 2.5 * games; }), function (x) { return avg(x.b); }, function (x) { return fmt3(avg(x.b)); }),
    line("Home runs", bats, function (x) { return x.b.hr; }, function (x) { return String(x.b.hr); }),
    line("Runs batted in", bats, function (x) { return x.b.rbi; }, function (x) { return String(x.b.rbi); }),
    line("Stolen bases", bats, function (x) { return x.b.sb; }, function (x) { return String(x.b.sb); }),
    line("Wins", pits, function (x) { return x.q.w; }, function (x) { return String(x.q.w); }),
    line("Strikeouts", pits, function (x) { return x.q.so; }, function (x) { return String(x.q.so); }),
    line("Earned run average", pits.filter(function (x) { return x.q.outs >= 3 * games; }), function (x) { return -era(x.q); }, function (x) { return era(x.q).toFixed(2); }),
    line("Saves", pits, function (x) { return x.q.sv; }, function (x) { return String(x.q.sv); })
  ];
}
function snackText(s) {
  var list = Object.keys(s.snacks).filter(function (k) { return s.snacks[k]; });
  return list.length ? "This season you have eaten: " + list.map(function (k) { return s.snacks[k] + " " + standItem(k).short.toLowerCase(); }).join(", ") + "." : "No snacks yet this season.";
}


// ---- The tutorial: your coach teaches you in the batting cage, before your first game ---------------------------
// Steps: say (wait for Space), demo (play sounds, then Space), bat (practice swings), take (let a ball go),
// power (a power swing), pitch (choose, aim, meter), key (a manager key).
var TUTORIAL = [
  { type: "say", say: "Welcome to the batting cage! I'm your hitting coach. I'll show you how to play by ear before you head into the stadium. Headphones help: the ball moves from left to right. Press Space when you're ready." },
  { type: "demo", say: "First, listen to one pitch. You hear the pitcher's windup, then the whoosh of the ball coming at you. The ball reaches you right when the whoosh ends. Press Space to go on, or R to hear it again.", pitches: [[0, 0]] },
  { type: "demo", say: "The tone of the whoosh tells you how high the pitch is. Here's a high pitch, then a low one. Press Space to go on, or R to hear them again.", pitches: [[0, 0.8], [0, -0.8]] },
  { type: "demo", say: "Where the sound is tells you left and right. Here's one on your left side, then one on your right. Press Space to go on, or R to hear them again.", pitches: [[-0.8, 0], [0.8, 0]] },
  { type: "bat", say: "Batting practice! Press Space to swing right as the whoosh ends. I'll tell you if you're early or late. Get three good hits.", goal: 3 },
  { type: "take", say: "Good hitters don't swing at bad pitches. This next one will be way off the plate, and high. Don't swing: just let it go." },
  { type: "power", say: "Shift is a power swing: more home runs, but harder to time. Press Shift as the whoosh ends." },
  { type: "pitch", say: "Now you pitch. First, choose a pitch with the number keys: 1 is the fastball, 2, 3 and 4 are breaking balls and the changeup. Press 2.", want: "pitch2" },
  { type: "pitch", say: "Next, aim with the arrow keys. The middle of the strike zone is where you start. Press the Up arrow to aim high.", want: "up" },
  { type: "pitch", say: "Last, the meter. Press Space to start it. Its tone rises and falls. Press Space again right at the top of the tone for a perfect pitch.", want: "meter" },
  { type: "key", say: "When your team is batting, you can play manager too: T sends the runner to steal, B bunts, and K takes a pitch. In the field, W is an intentional walk and P changes pitchers. Press T.", want: "steal" },
  { type: "key", say: "S tells you the situation: the inning, the outs, the runners and the score. O tells you the count. Press S.", want: "situation" },
  { type: "key", say: "Hungry? Press C any time in a game for the concession stand: hot dogs, peanuts, soda and more. X shows the box score. Press C.", want: "stand" },
  { type: "done", say: "That's it! In the game: listen for the windup and the whoosh, swing as it ends, and let the bad ones go. Choose Play ball to bat and pitch yourself, or Manage to run the team. F1 has every key. Play ball!" }
];
function newTutorial(s) { return { season: s, step: 0, t: 0, phase: "say", wait: 0, flight: null, meter: null, good: 0, tries: 0, over: false, rng: makeRng(Date.now() & 0x7fffffff), queue: [] }; }
function tutorialStart(x) { x.step = 0; return tutStep(x); }
function tutStep(x) {
  var st = TUTORIAL[x.step], ev = [sayEv(st.say, "coach", true)];
  x.phase = "listen"; x.wait = 0.5; x.good = 0; x.tries = 0; x.flight = null; x.meter = null;
  if (st.type === "done") { x.over = true; x.season.tutorial = true; ev.push(sndEv("organ_short")); }
  if (st.type === "demo") x.queue = st.pitches.slice();
  return ev;
}
function tutPitch(x, pan, height, dur) {
  dur = dur || 1.1;
  x.flight = { t: 0, cross: 0.55 + dur, windup: 0.55, swung: false, swingAt: null, power: false, x: pan * 1.2, y: height, inZone: Math.abs(pan) < 0.6 && Math.abs(height) < 0.6 };
  return [sndEv("windup", 0, 0.6), { pitch: { pan: pan, height: height, dur: dur, start: 0.55, speed: 80 } }];
}
function tutorialTick(x, dt, busy) {
  var ev = [], st = TUTORIAL[x.step];
  if (x.over) return ev;
  x.t += dt;
  if (x.flight) { x.flight.t += dt; if (x.flight.t >= x.flight.cross + 0.3) { var f = x.flight; x.flight = null; return tutLanded(x, f); } return ev; }
  if (x.meter) { x.meter.t += dt; var mp = meterPos(x); if (Math.floor(mp * 8) !== x.meter.band) { x.meter.band = Math.floor(mp * 8); ev.push({ meter: mp }); } return ev; }
  if (busy) return ev;
  if (x.wait > 0) { x.wait -= dt; if (x.wait > 0) return ev; }
  if (x.phase === "next") { x.step++; return tutStep(x); }
  if (x.phase === "listen") {
    x.phase = "wait";
    if (st.type === "demo" && x.queue.length) { var q = x.queue.shift(); x.phase = "demo"; return tutPitch(x, q[0], q[1], 1.0); }
    if (st.type === "bat") return tutPitch(x, x.rng.range(-0.3, 0.3), x.rng.range(-0.3, 0.3), 1.1);
    if (st.type === "take") return tutPitch(x, 1.0, 0.95, 1.0);
    if (st.type === "power") return tutPitch(x, 0, 0, 1.1);
    return ev;
  }
  if (x.phase === "demo") { if (x.queue.length) { var q2 = x.queue.shift(); return tutPitch(x, q2[0], q2[1], 1.0); } x.phase = "wait"; }
  return ev;
}
function tutLanded(x, f) {
  var st = TUTORIAL[x.step], ev = [];
  if (st.type === "demo") { ev.push(sndEv("glove")); if (!x.queue.length) x.phase = "wait"; else x.wait = 0.6; return ev; }
  if (st.type === "take") {
    if (f.swung) { x.phase = "listen"; x.wait = 0.8; return [sndEv("swish"), sndEv("glove"), sayEv("You swung! That one was way off the plate. Let it go this time.", "coach", true)]; }
    x.phase = "next"; x.wait = 0.3; return [sndEv("glove"), sayEv("Ball! Good eye. That's how you earn a walk.", "coach", true)];
  }
  if (!f.swung) { ev.push(sndEv("glove")); x.phase = "listen"; x.wait = 0.6; return ev.concat([sayEv("You didn't swing. Press " + (st.type === "power" ? "Shift" : "Space") + " right as the whoosh ends.", "coach", true)]); }
  var off = f.swingAt - f.cross, win = 0.16;
  x.tries++;
  if (st.type === "power" && !f.power) { x.phase = "listen"; x.wait = 0.6; return [sndEv("glove"), sayEv("That was a normal swing. Use Shift for the power swing.", "coach", true)]; }
  if (Math.abs(off) <= win * (st.type === "power" ? 0.8 : 1)) {
    x.good++;
    ev.push(sndEv(st.type === "power" ? "bat_crush" : "bat_crack"), sndEv("cheer_small", 0, 0.5));
    if (st.type === "power") { x.phase = "next"; x.wait = 0.3; return ev.concat([sayEv("Crushed it! That one's out of here!", "coach", true)]); }
    if (x.good >= st.goal) { x.phase = "next"; x.wait = 0.3; return ev.concat([sayEv("That's three good hits! You've got it.", "coach", true)]); }
    x.phase = "listen"; x.wait = 0.5; return ev.concat([sayEv(x.rng.pick(["Right on time! Base hit!", "Nice and smooth. That's a hit!", "Perfect timing!"]) + " " + x.good + " of " + st.goal + ".", "coach", true)]);
  }
  ev.push(sndEv(Math.abs(off) < win * 2 ? "bat_foul" : "swish"), sndEv("glove"));
  x.phase = "listen"; x.wait = 0.5;
  if (x.tries >= 10 && st.type === "bat") { x.phase = "next"; return ev.concat([sayEv("Good work. You'll get the timing with practice. Easy level in Settings gives you a slower ball.", "coach", true)]); }
  return ev.concat([sayEv(off < 0 ? "A little early. Wait for the end of the whoosh." : "A little late. Swing a touch sooner.", "coach", true)]);
}
function tutorialKey(x, a, at) {
  var st = TUTORIAL[x.step], ev = [];
  if (x.over) return ev;
  if (a === "repeat") { if (st.type === "demo") x.queue = st.pitches.slice(); x.phase = "listen"; x.wait = 0.3; return [sayEv(st.say, "coach", true)]; }
  if ((a === "swing" || a === "power") && x.flight && (st.type === "bat" || st.type === "take" || st.type === "power")) {
    var f = x.flight; if (f.swung) return ev;
    f.swung = true; f.power = a === "power"; f.swingAt = at === undefined ? f.t : at - (x.t - f.t);
    return [sndEv("swish", 0, 0.5)];
  }
  if (x.phase !== "wait") return ev;
  if (st.type === "say" || st.type === "demo") { if (a === "space" || a === "go" || a === "swing") { x.phase = "next"; x.wait = 0.1; return [sndEv("click")]; } return ev; }
  if (st.type === "pitch" && st.want === "meter") {
    if (a !== "space" && a !== "swing") return [sayEv("Press Space to start the meter.", "coach", true)];
    if (!x.meter) { x.meter = { t: 0, len: 1.0, band: -1 }; return [sndEv("click")]; }
    var acc = 1 - Math.abs(meterPos(x) - 1); x.meter = null;
    if (acc > 0.8) { x.phase = "next"; x.wait = 0.3; return [sndEv("glove"), sayEv("Strike! Right on the spot. Great pitch!", "coach", true)]; }
    return [sndEv("glove"), sayEv(acc > 0.5 ? "Close. Press Space right at the top of the tone. Try again: Space starts the meter." : "Wild! Listen for the highest tone. Space starts the meter again.", "coach", true)];
  }
  if (st.type === "pitch" || st.type === "key") {
    if (a === st.want) {
      x.phase = "next"; x.wait = 0.3;
      var ok = { pitch2: "That's your breaking ball.", up: "Aiming high.", steal: "And he's off! The runner steals.", situation: "Top of the first, nobody out, nobody on. It's tied at nothing.", stand: "Mmm, smell that grill. In a game, the stand opens right here." }[a] || "Good.";
      return [sndEv(a === "stand" ? "sizzle" : "click"), sayEv(ok, "coach", true)];
    }
    if (/^(pitch[1-4]|up|down|left|right|steal|bunt|take|walk|change|situation|count|stand|box|space|swing)$/.test(a)) return [sayEv("Not that one. Listen again, or press R to repeat.", "coach", true)];
  }
  return ev;
}
function tutorialButtons(x) {
  var st = TUTORIAL[x.step] || {};
  return [{ action: st.type === "power" ? "power" : "swing", label: st.type === "pitch" && st.want === "meter" ? "Meter (Space)" : "Swing, or go on (Space)" }, { action: "power", label: "Power swing (Shift)" },
    { action: "pitch2", label: "2: breaking ball" }, { action: "up", label: "Aim high (Up)" }, { action: "steal", label: "Steal (T)" }, { action: "situation", label: "Situation (S)" }, { action: "stand", label: "Concession stand (C)" }, { action: "repeat", label: "Repeat (R)" }];
}
var HELP_TEXT = [
  NAME + " " + VERSION + ": a full baseball season, called by AI announcers, with concession stands. Made for blind and sighted players. Use headphones if you can.",
  "Ways to play. Play ball: you bat and pitch every pitch yourself. Just bat: you bat, and the computer pitches for your team, quickly. Just pitch: you pitch, and the computer bats for your team, quickly. Manager: you run the team and listen while the announcers call the game. Choose on the home page, or between games.",
  "The batting cages (key 0 on the home page): a pitching machine throws to you, and nothing counts. Choose fastballs only or every kind of pitch, a speed from 55 to 95 miles an hour, and a round of 10, 25 or 50 pitches, or until you step out. F makes the machine faster and L slower, S tells you how you're doing, and Q steps out. Points: a home run 50, a line drive 25, a fly ball 10, a ground ball 5, a foul 2, and laying off a ball 5. Your best round is kept.",
  "Batting: after the windup you hear the ball coming. Its sound moves from left to right to show where it is, and its tone shows the height: higher tone, higher pitch. Press Space to swing when the ball reaches you, at the end of the whoosh. Shift is a power swing: more home runs, more misses. Do nothing to take the pitch.",
  "Pitching: 1 to 4 choose the pitch. The arrow keys, or the number keys on the number pad, choose the spot: 7, 8, 9 high, 4, 5, 6 middle, 1, 2, 3 low. Going past the edge aims just off the plate. Press Space to start the meter, and Space again when its tone is highest.",
  "Running the team: T steal, B bunt, K take a pitch, W intentional walk, P change pitchers. S says the situation, O the count. Space skips ahead.",
  "Concessions: press C any time for the concession stand. You start with 40 dollars. A win earns 10 dollars, a loss 4, and each of your home runs 2 more.",
  "The announcers: the play-by-play voice calls every pitch, the color voice adds stats and stories, the stadium announcer calls each batter, and the umpire calls balls and strikes. Vendors walk the aisles. On Linux and Windows they are Piper AI voices, downloaded the first time.",
  "The tutorial on the home screen teaches every sound and key in the batting cage, with your coach. It is offered before your first game.",
  "The announcers' voice, in Settings: the AI voices, a different one for each job; your screen reader's voice, so the calls come through Linda, NVDA, JAWS, Narrator or TalkBack; or the computer's own voice.",
  "Keys anywhere: F1 help, F2 app voice, F3 sounds, F4 crowd, Escape pause. Home: 1 play ball, 2 manage, 8 just bat, 9 just pitch, 0 batting cages. Every key also has a button."
].join("\n\n");

return {
  VERSION: VERSION, NAME: NAME, TEAMS: TEAMS, STAND: STAND, PITCHES: PITCHES, DIFFICULTY: DIFFICULTY, POS_NAME: POS_NAME, HELP_TEXT: HELP_TEXT, VENDOR_CALLS: VENDOR_CALLS,
  makeRng: makeRng, newSeason: newSeason, fixSeason: fixSeason, todaysGame: todaysGame, seasonOver: seasonOver, newGame: newGame, gameStart: gameStart, gameTick: gameTick, gameKey: gameKey,
  gameStatus: gameStatus, gameButtons: gameButtons, boxScore: boxScore, lineScore: lineScore, standings: standings, teamStats: teamStats, leaders: leaders, snackText: snackText,
  buySnack: buySnack, standItem: standItem, quickGame: quickGame, teamName: teamName, findPlayer: findPlayer, batter: batter, pitcher: pitcher, bat: bat, fld: fld, myBatting: myBatting,
  TUTORIAL: TUTORIAL, newTutorial: newTutorial, tutorialStart: tutorialStart, tutorialTick: tutorialTick, tutorialKey: tutorialKey, tutorialButtons: tutorialButtons,
  userBats: userBats, userPitches: userPitches, cageLines: cageLines,
  inZone: inZone, zoneSpot: zoneSpot, meterPos: meterPos, scoreText: scoreText, situation: situation, avg: avg, era: era, fmt3: fmt3, ip: ip, dollars: dollars
};
})();
if (typeof module !== "undefined") module.exports = BB;
