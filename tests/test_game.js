// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Carol and Josh (jhdrummer3).
// Tests for the game rules (www/baseball.js). Run: node tests/test_game.js
"use strict";
const assert = require("assert"), BB = require("../www/baseball.js");
let passed = 0;
function test(name, fn) { try { fn(); passed++; console.log("ok   " + name); } catch (e) { console.log("FAIL " + name + "\n" + e.stack); process.exitCode = 1; } }

test("a season has 8 teams with full rosters and a schedule", () => {
  const s = BB.newSeason("otters", 14, 7);
  assert.strictEqual(Object.keys(s.teams).length, 8);
  for (const id in s.teams) { const t = s.teams[id]; assert.strictEqual(t.order.length, 9); assert.strictEqual(new Set(t.order).size, 9); assert.strictEqual(t.starters.length, 5); }
  assert.strictEqual(s.schedule.length, 14);
  for (const day of s.schedule) { const seen = new Set(); for (const m of day) { assert(!seen.has(m.home) && !seen.has(m.away)); seen.add(m.home); seen.add(m.away); } assert.strictEqual(seen.size, 8); }
});
test("many games played out look like real baseball", () => {
  const s = BB.newSeason("otters", 60, 11), rng = BB.makeRng(99);
  let games = 0, runs = 0, innings = 0, extra = 0;
  const t = { pa: 0, ab: 0, h: 0, hr: 0, bb: 0, so: 0, d: 0, t: 0 };
  for (let i = 0; i < 400; i++) {
    const ids = Object.keys(s.teams), h = ids[i % 8], a = ids[(i + 3) % 8];
    const r = BB.quickGame(s, h, a, rng); games++; runs += r.hr + r.ar;
    assert(r.hr !== r.ar, "no ties"); innings += r.game.inning; if (r.game.inning > 9) extra++;
    for (const side of [r.game.home, r.game.away]) for (const id in side.box) for (const k in t) t[k] += side.box[id][k] || 0;
  }
  const rpg = runs / games / 2, ba = t.h / t.ab, k = t.so / t.pa, bb = t.bb / t.pa, hr = t.hr / games / 2;
  console.log("     runs per team per game " + rpg.toFixed(2) + ", average " + ba.toFixed(3) + ", strikeouts " + (k * 100).toFixed(1) + "%, walks " + (bb * 100).toFixed(1) + "%, home runs per team " + hr.toFixed(2) + ", extra innings " + (extra / games * 100).toFixed(0) + "%");
  assert(rpg > 3.4 && rpg < 6.0, "runs " + rpg);
  assert(ba > 0.215 && ba < 0.285, "average " + ba);
  assert(k > 0.15 && k < 0.30, "strikeouts " + k);
  assert(bb > 0.05 && bb < 0.13, "walks " + bb);
  assert(hr > 0.5 && hr < 1.8, "home runs " + hr);
});
test("the box score adds up", () => {
  const s = BB.newSeason("otters", 10, 3), r = BB.quickGame(s, "otters", "gulls", BB.makeRng(5)), g = r.game;
  for (const side of [g.home, g.away]) {
    let runs = 0, hits = 0, line = 0; for (const id in side.box) { runs += side.box[id].r; hits += side.box[id].h; }
    side.line.forEach(x => { line += x || 0; });
    assert.strictEqual(runs, side.runs, "runs"); assert.strictEqual(hits, side.hits, "hits"); assert.strictEqual(line, side.runs, "line score");
  }
  const outs = side => Object.values(side.pit).reduce((n, p) => n + p.outs, 0);
  assert(outs(g.home) >= 24 && outs(g.away) >= 24, "pitchers' outs " + outs(g.home) + " " + outs(g.away));
  assert(BB.boxScore(g).length > 25);
});
test("a full game you manage, with speech, ends with a final score and money", () => {
  const s = BB.newSeason("otters", 10, 4), g = BB.newGame(s, { mode: "manage", seed: 8 }), says = [];
  const run = ev => ev.forEach(e => { if (e.say) says.push(e); });
  run(BB.gameStart(g));
  let n = 0; while (!g.over && n++ < 50000) { run(BB.gameTick(g, 0.25, false)); if (n === 300) run(BB.gameKey(g, "situation")); }
  assert(g.over, "the game ended");
  assert.strictEqual(s.played, 1); assert(s.money >= 44, "money " + s.money);
  for (const who of ["pbp", "color", "pa", "ump"]) assert(says.some(e => e.who === who), "no " + who);
  assert(says.some(e => /^Final score/.test(e.say)));
  assert(says.some(e => /Now batting for the/.test(e.say)));
  const w = Object.values(s.standings).reduce((n, x) => n + x.w, 0), l = Object.values(s.standings).reduce((n, x) => n + x.l, 0);
  assert.strictEqual(w, 4); assert.strictEqual(l, 4);
  assert(BB.standings(s).length === 8 && BB.leaders(s).length === 8 && BB.teamStats(s, "otters").length > 20);
});
test("batting yourself: a perfect swing hits, no swing is a ball or a strike", () => {
  const s = BB.newSeason("otters", 10, 4);
  let contact = 0, tries = 0;
  for (let seed = 1; seed < 120; seed++) {
    const g = BB.newGame(s, { mode: "play", seed, difficulty: "Normal" });
    g.top = BB.todaysGame(s).away !== "otters"; // make sure the Otters bat
    if (!BB.myBatting(g)) g.top = !g.top;
    g.phase = "prepitch"; g.wait = 0; BB.gameTick(g, 0.01, false);
    assert(g.flight, "a pitch is on its way");
    if (!g.flight.inZone) continue;
    tries++;
    const at = g.t + (g.flight.cross - g.flight.t);
    BB.gameKey(g, "swing", at);
    let ev = []; for (let i = 0; i < 400 && g.flight; i++) ev = ev.concat(BB.gameTick(g, 0.01, false));
    if (ev.some(e => /bat_/.test(e.sound || ""))) contact++;
  }
  assert(tries > 20 && contact / tries > 0.7, "contact " + contact + " of " + tries);
});
test("pitching yourself: choose, aim, meter, throw", () => {
  const s = BB.newSeason("otters", 10, 4), g = BB.newGame(s, { mode: "play", seed: 3 });
  if (BB.myBatting(g)) g.top = !g.top;
  g.phase = "prepitch"; g.wait = 0;
  let ev = BB.gameTick(g, 0.01, false); assert(ev.some(e => /Choose a pitch/.test(e.say || "")), "the first pitch explains how");
  assert.strictEqual(g.phase, "waitchoice");
  BB.gameKey(g, "pitch2"); BB.gameKey(g, "up"); assert.strictEqual(g.choice.zone, 8);
  BB.gameKey(g, "space"); assert(g.meter);
  for (let i = 0; i < 100; i++) BB.gameTick(g, 0.01, false);
  ev = BB.gameKey(g, "space"); assert(!g.meter && g.flight, "thrown");
  assert.strictEqual(g.flight.type, BB.pitcher(g).mix[1]);
});
test("concession stand: buying, money and snack count", () => {
  const s = BB.newSeason("otters", 10, 4), g = BB.newGame(s, {});
  let r = BB.buySnack(s, g, "hotdog"); assert(r.ok && s.money === 34 && /hot dog/.test(r.say));
  for (let i = 0; i < 10; i++) BB.buySnack(s, g, "pizza");
  r = BB.buySnack(s, g, "pizza"); assert(!r.ok && /costs \$8/.test(r.say));
  assert(/1 hot dog/.test(BB.snackText(s)));
  assert.strictEqual(BB.STAND.length, 12);
});
test("buttons keep their number and place", () => {
  const s = BB.newSeason("otters", 10, 4), g = BB.newGame(s, { mode: "play" });
  const n = BB.gameButtons(g).length; g.top = !g.top; assert.strictEqual(BB.gameButtons(g).length, n);
  g.mode = "manage"; assert.strictEqual(BB.gameButtons(g).length, n);
});
test("the tutorial: sounds, batting practice, taking a ball, pitching and the manager keys", () => {
  const s = BB.newSeason("otters", 10, 4), x = BB.newTutorial(s);
  let ev = BB.tutorialStart(x); assert(/batting cage/.test(ev[0].say));
  let pitches = 0, early = false, guard = 0;
  while (!x.over && guard++ < 40000) {
    ev = BB.tutorialTick(x, 0.01, false);
    pitches += ev.filter(e => e.pitch).length;
    const st = BB.TUTORIAL[x.step];
    if (x.flight && !x.flight.swung && (st.type === "bat" || st.type === "power")) {
      if (st.type === "bat" && !early) { early = true; BB.tutorialKey(x, "swing", x.t - x.flight.t + 0.2); continue; }
      if (x.flight.t >= x.flight.cross - 0.005) BB.tutorialKey(x, st.type === "power" ? "power" : "swing", x.t);
    }
    if (x.phase === "wait") {
      if (st.type === "say" || st.type === "demo") BB.tutorialKey(x, "space");
      else if (st.type === "pitch" && st.want === "meter") { if (!x.meter) BB.tutorialKey(x, "space"); }
      else if (st.type === "pitch" || st.type === "key") BB.tutorialKey(x, st.want);
    }
    if (x.meter && BB.meterPos(x) > 0.97) BB.tutorialKey(x, "space");
  }
  assert(x.over && s.tutorial === true, "finished at step " + x.step);
  assert(pitches >= 9, "pitches heard: " + pitches);
});

// A player who plays like a person: swings on time at strikes, throws when the meter is near the top.
function playOut(g, maxTicks) {
  let ev = [];
  for (let i = 0; i < (maxTicks || 400000) && !g.over; i++) {
    if (g.flight && BB.userBats(g) && !g.flight.swung && g.flight.inZone && g.flight.t >= g.flight.cross - 0.02) ev = ev.concat(BB.gameKey(g, "swing", g.t));
    if (BB.userPitches(g) && g.phase === "waitchoice") { if (!g.meter) BB.gameKey(g, "space"); else if (BB.meterPos(g) > 0.95) BB.gameKey(g, "space"); }
    ev = ev.concat(BB.gameTick(g, 0.02, false));
  }
  return ev;
}
test("just bat: you bat, the computer pitches for you, and the game ends", () => {
  const s = BB.newSeason("otters", 10, 4), g = BB.newGame(s, { mode: "bat", seed: 21 });
  BB.gameStart(g); let batted = 0, asked = 0;
  for (let i = 0; i < 600000 && !g.over; i++) {
    if (BB.userPitches(g)) asked++;
    if (g.flight && BB.userBats(g)) { batted++; if (!g.flight.swung && g.flight.inZone && g.flight.t >= g.flight.cross - 0.02) BB.gameKey(g, "swing", g.t); }
    BB.gameTick(g, 0.02, false);
  }
  assert(g.over, "the game ended"); assert(batted > 0, "you batted"); assert.strictEqual(asked, 0, "you never had to pitch");
  assert.strictEqual(BB.gameButtons(g).length, 6);
});
test("just pitch: you pitch, the computer bats for you, and the game ends", () => {
  const s = BB.newSeason("otters", 10, 4), g = BB.newGame(s, { mode: "pitch", seed: 22 });
  BB.gameStart(g); let pitched = 0, batTurns = 0;
  for (let i = 0; i < 600000 && !g.over; i++) {
    if (g.flight && BB.userBats(g)) batTurns++;
    if (BB.userPitches(g) && g.phase === "waitchoice") { if (!g.meter) { BB.gameKey(g, "space"); pitched++; } else if (BB.meterPos(g) > 0.95) BB.gameKey(g, "space"); }
    BB.gameTick(g, 0.02, false);
  }
  assert(g.over, "the game ended"); assert(pitched > 20, "you pitched " + pitched); assert.strictEqual(batTurns, 0, "you never had to bat");
});
test("the batting cages: a machine pitches, a good hitter scores, a round ends, records are kept", () => {
  const s = BB.newSeason("otters", 10, 4);
  const g = BB.newGame(s, { mode: "cage", seed: 5, machine: { type: "FB", speed: 70, total: 20 } });
  const start = BB.gameStart(g); assert(start.some(e => /batting cages/.test(e.say || "")));
  assert(BB.myBatting(g) && BB.userBats(g), "you bat in the cage");
  const ev = playOut(g, 200000);
  assert(g.over && g.cage.pitches === 20, "a round of 20: " + g.cage.pitches);
  assert(g.cage.hits >= 5, "a careful hitter gets hits: " + g.cage.hits);
  assert(g.cage.hr < g.cage.hits * 0.6, "home runs are special: " + g.cage.hr + " of " + g.cage.hits);
  assert(ev.some(e => /^bat_/.test(e.sound || "")), "the bat cracks");
  assert(s.cage && s.cage.sessions === 1 && s.cage.bestPoints === g.cage.points, "records kept");
  assert(Object.keys(s.stats).length === 0, "nothing counts in the season stats");
  console.log("     cage: " + BB.cageLines(g).slice(0, 2).join(" "));
  const g2 = BB.newGame(s, { mode: "cage", seed: 6, machine: { type: "mix", speed: 90 } });
  BB.gameStart(g2); BB.gameKey(g2, "faster"); assert.strictEqual(g2.machine.speed, 95);
  BB.gameKey(g2, "slower"); BB.gameKey(g2, "slower"); assert.strictEqual(g2.machine.speed, 85);
  for (let i = 0; i < 3000 && g2.cage.pitches < 3; i++) BB.gameTick(g2, 0.02, false);
  assert.strictEqual(g2.cage.lookStrikes + g2.cage.goodTakes, g2.cage.pitches, "no swing: balls and strikes go by");
  BB.gameKey(g2, "stop"); assert(g2.over && s.cage.sessions === 2, "stepping out ends it");
  assert.deepStrictEqual(BB.gameButtons(g2).map(b => b.action), ["swing", "power", "situation", "faster", "slower", "stop"]);
});
console.log(passed + " tests passed" + (process.exitCode ? ", some FAILED" : ""));
