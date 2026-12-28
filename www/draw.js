// SPDX-License-Identifier: AGPL-3.0-or-later
// Sona Ballpark: the picture of the field, drawn with a small "pen" that the Linux app
// (Cairo) and the web app (canvas) both provide: rect, circle, ring, line, poly, text.
// Pictures are only for sighted players: everything in them is also spoken.
// Copyright (C) 2026 Carol and Josh (jhdrummer3). All drawings are original.
"use strict";
var BPD = (function () {
var GRASS = [0.16, 0.5, 0.22], GRASS2 = [0.2, 0.58, 0.26], DIRT = [0.72, 0.5, 0.3], CHALK = [1, 1, 1], BOARD = [0.06, 0.12, 0.08], YELLOW = [1, 0.85, 0.1], RED = [0.9, 0.2, 0.15], GREEN = [0.3, 0.9, 0.4], INK = [0.08, 0.08, 0.08];
function field(p, g, w, h, contrast) {
  var bg = contrast ? [0, 0, 0] : [0.12, 0.2, 0.4];
  p.rect(0, 0, w, h, bg);
  var top = 92, cx = w / 2, fh = h - top - 8, base = Math.min(w * 0.42, fh * 0.55), home = { x: cx, y: top + fh - 26 };
  // Outfield grass and stripes.
  p.poly([[cx, home.y + 10], [cx - fh * 1.05, home.y - fh * 0.95], [cx + fh * 1.05, home.y - fh * 0.95]], contrast ? [0, 0.25, 0] : GRASS);
  if (!contrast) for (var k = 1; k < 6; k += 2) p.poly([[cx, home.y], [cx - fh * 1.05 * k / 6, home.y - fh * 0.95 * k / 6], [cx - fh * 1.05 * (k + 1) / 6, home.y - fh * 0.95 * (k + 1) / 6]], GRASS2);
  var b1 = { x: cx + base * 0.5, y: home.y - base * 0.5 }, b2 = { x: cx, y: home.y - base }, b3 = { x: cx - base * 0.5, y: home.y - base * 0.5 };
  p.poly([[home.x, home.y + 14], [b1.x + 18, b1.y], [b2.x, b2.y - 18], [b3.x - 18, b3.y]], contrast ? [0.3, 0.2, 0.1] : DIRT);
  p.poly([[home.x, home.y - 10], [b1.x - 12, b1.y], [b2.x, b2.y + 12], [b3.x + 12, b3.y]], contrast ? [0, 0.25, 0] : GRASS);
  p.line(home.x, home.y, cx - fh, home.y - fh * 0.9, CHALK, 2); p.line(home.x, home.y, cx + fh, home.y - fh * 0.9, CHALK, 2);
  var mound = { x: cx, y: home.y - base * 0.47 };
  p.circle(mound.x, mound.y, 16, contrast ? [0.3, 0.2, 0.1] : DIRT); p.rect(mound.x - 7, mound.y - 2, 14, 4, CHALK);
  p.poly([[home.x - 8, home.y - 6], [home.x + 8, home.y - 6], [home.x + 8, home.y + 2], [home.x, home.y + 9], [home.x - 8, home.y + 2]], CHALK);
  [b1, b2, b3].forEach(function (b, i) {
    p.poly([[b.x, b.y - 10], [b.x + 10, b.y], [b.x, b.y + 10], [b.x - 10, b.y]], g.bases[i] ? YELLOW : CHALK);
    if (g.bases[i]) { p.circle(b.x, b.y - 20, 8, [0.95, 0.85, 0.75]); p.rect(b.x - 7, b.y - 12, 14, 12, BB.bat(g).team.color); }
  });
  // The outfield wall, and the seven fielders around the mound and the plate.
  for (var wx = -1; wx <= 1; wx += 0.05) { var ang = wx * 0.78, rr = fh * 0.98; p.circle(cx + Math.sin(ang) * rr, home.y - Math.cos(ang) * rr * 0.93, 5, contrast ? [0.6, 0.6, 0] : [0.1, 0.3, 0.15]); }
  var fc = BB.fld(g).team.color, spots = [[0, 0.08], [b1.x - cx + 22, -(home.y - b1.y) - 14], [base * 0.2, -(home.y - b2.y) - 10], [-base * 0.22, -(home.y - b2.y) - 10], [b3.x - cx - 22, -(home.y - b3.y) - 14], [-fh * 0.55, -fh * 0.72], [0, -fh * 0.82], [fh * 0.55, -fh * 0.72]];
  spots.forEach(function (sp, i) { var x = cx + sp[0], y = i === 0 ? home.y + 14 : home.y + sp[1]; p.circle(x, y - 8, 6, [0.95, 0.85, 0.75]); p.rect(x - 5, y - 2, 10, 12, fc); });
  // The batter and the catcher.
  var lefty = BB.batter(g).bats === "L";
  p.circle(home.x + (lefty ? 24 : -24), home.y - 14, 8, [0.95, 0.85, 0.75]); p.rect(home.x + (lefty ? 18 : -30), home.y - 6, 12, 18, BB.bat(g).team.color);
  p.line(home.x + (lefty ? 28 : -28), home.y - 18, home.x + (lefty ? 44 : -44), home.y - 38, [0.75, 0.55, 0.3], 4);
  p.circle(mound.x, mound.y - 18, 7, [0.95, 0.85, 0.75]); p.rect(mound.x - 6, mound.y - 11, 12, 16, BB.fld(g).team.color);
  // The ball on its way.
  var f = g.flight;
  if (f && f.t > f.windup) {
    var k2 = Math.min(1, (f.t - f.windup) / (f.cross - f.windup));
    var bx = mound.x + f.x * 18 * k2, by = mound.y + (home.y - 14 - mound.y) * k2 - f.y * 10 * k2;
    p.circle(bx, by, 3 + 4 * k2, CHALK); p.ring(bx, by, 3 + 4 * k2, RED, 1);
  }
  scoreboard(p, g, w, contrast);
  if (g.phase === "waitchoice" || g.meter) aimBox(p, g, w, h);
}
function scoreboard(p, g, w, contrast) {
  p.rect(8, 8, w - 16, 76, contrast ? [0, 0, 0] : BOARD);
  var a = g.away, hm = g.home, col = contrast ? [1, 1, 0] : CHALK;
  if (g.cage) {
    var c = g.cage;
    p.text("BATTING CAGE", 20, 36, 18, col); p.text(String(c.points), w * 0.42, 36, 22, YELLOW, "center"); p.text("POINTS", w * 0.42, 70, 13, col, "center");
    p.text("PITCH " + c.pitches + (g.machine.total ? " OF " + g.machine.total : ""), w * 0.62, 36, 16, col, "center"); p.text(g.machine.speed + " MPH", w * 0.62, 70, 14, col, "center");
    p.text("HITS " + c.hits + "  HR " + c.hr, w * 0.84, 36, 14, col, "center"); p.text("LONGEST " + c.best + " FT", w * 0.84, 70, 13, col, "center");
    return;
  }
  p.text(a.team.name.toUpperCase(), 20, 36, 18, col); p.text(String(a.runs), w * 0.42, 36, 22, YELLOW, "center");
  p.text(hm.team.name.toUpperCase(), 20, 70, 18, col); p.text(String(hm.runs), w * 0.42, 70, 22, YELLOW, "center");
  p.text((g.top ? "TOP " : "BOT ") + g.inning, w * 0.6, 36, 18, col, "center");
  p.text("H " + a.hits + "  E " + a.errors, w * 0.6, 70, 13, col, "center");
  var dots = function (label, n, max, x, y, c) { p.text(label, x, y + 5, 14, col); for (var i = 0; i < max; i++) { if (i < n) p.circle(x + 22 + i * 16, y, 6, c); else p.ring(x + 22 + i * 16, y, 6, col, 1.5); } };
  dots("B", g.balls, 3, w * 0.74, 26, GREEN); dots("S", g.strikes, 2, w * 0.74, 48, RED); dots("O", g.outs, 2, w * 0.74, 70, RED);
}
// The strike zone, for pitching: 9 squares like a keypad, the chosen one lit, and the meter.
function aimBox(p, g, w, h) {
  var size = 34, x0 = w - size * 3 - 30, y0 = 104;
  p.rect(x0 - 8, y0 - 8, size * 3 + 16, size * 3 + 44, [0, 0, 0]);
  for (var z = 1; z <= 9; z++) {
    var c = (z - 1) % 3, r = Math.floor((z - 1) / 3), x = x0 + c * size, y = y0 + (2 - r) * size;
    p.rect(x + 1, y + 1, size - 2, size - 2, z === g.choice.zone ? (g.choice.outside ? [1, 0.55, 0.1] : YELLOW) : [0.25, 0.25, 0.3]);
  }
  if (g.meter) { var m = BB.meterPos(g); p.rect(x0, y0 + size * 3 + 10, size * 3, 14, [0.3, 0.3, 0.3]); p.rect(x0, y0 + size * 3 + 10, size * 3 * m, 14, m > 0.9 ? GREEN : YELLOW); }
  p.text(BB.PITCHES[g.choice.pitch].name, x0 + size * 1.5, y0 + size * 3 + 36, 12, CHALK, "center");
}
// A canvas pen for the web app.
function canvasPen(ctx) {
  var css = function (c) { return "rgb(" + Math.round(c[0] * 255) + "," + Math.round(c[1] * 255) + "," + Math.round(c[2] * 255) + ")"; };
  return {
    rect: function (x, y, w, h, c) { ctx.fillStyle = css(c); ctx.fillRect(x, y, w, h); },
    circle: function (x, y, r, c) { ctx.fillStyle = css(c); ctx.beginPath(); ctx.arc(x, y, Math.max(0.5, r), 0, 2 * Math.PI); ctx.fill(); },
    ring: function (x, y, r, c, w) { ctx.strokeStyle = css(c); ctx.lineWidth = w || 2; ctx.beginPath(); ctx.arc(x, y, Math.max(0.5, r), 0, 2 * Math.PI); ctx.stroke(); },
    line: function (x1, y1, x2, y2, c, w) { ctx.strokeStyle = css(c); ctx.lineWidth = w || 2; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); },
    poly: function (pts, c) { ctx.fillStyle = css(c); ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); ctx.fill(); },
    text: function (s, x, y, size, c, align) { ctx.fillStyle = css(c); ctx.font = "bold " + Math.max(8, size) + "px sans-serif"; ctx.textAlign = align === "center" ? "center" : "left"; ctx.fillText(s, x, y); }
  };
}
return { field: field, canvasPen: canvasPen };
})();
if (typeof module !== "undefined") module.exports = BPD;
