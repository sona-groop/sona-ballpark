// SPDX-License-Identifier: AGPL-3.0-or-later
// Sona Ballpark for Windows: shows the game (www) in a window that NVDA, JAWS and
// Narrator can read, and runs the Piper AI voices for the announcers.
// It never loads the game from the internet; only the voices are downloaded, once.
// Copyright (C) 2026 Carol and Josh (jhdrummer3).
"use strict";
const { app, BrowserWindow, Menu, ipcMain, session } = require("electron");
const path = require("path"), fs = require("fs"), os = require("os"), { spawn } = require("child_process");
if (!app.requestSingleInstanceLock()) app.quit();
// Tests only (never set on a real computer): no sound at all, and a self-test.
const TEST = process.env.BP_TEST === "1";
if (TEST) { app.commandLine.appendSwitch("mute-audio"); app.commandLine.appendSwitch("disable-speech-api"); }
let win = null;
const VOICES_URL = "https://huggingface.co/rhasspy/piper-voices/resolve/main/";
const PIPER = process.env.BP_PIPER || path.join(process.resourcesPath || __dirname, "piper", process.platform === "win32" ? "piper.exe" : "piper");
const voiceDir = () => path.join(app.getPath("userData"), "voices");
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
ipcMain.on("reader", e => { e.returnValue = app.accessibilitySupportEnabled; });
ipcMain.on("test", e => { e.returnValue = TEST; });
function event(data) { if (win && !win.isDestroyed()) win.webContents.send("host-event", data); }
const downloading = {};
function voiceId(v) { if (!/^[a-z]{2}_[A-Z]{2}-[a-z_]+-(x_low|low|medium|high)$/.test(v || "")) throw new Error("bad voice"); return v; }
function voiceUrl(v) { const m = /^([a-z]{2})_([A-Z]{2})-(.+)-(x_low|low|medium|high)$/.exec(v); return VOICES_URL + m[1] + "/" + m[1] + "_" + m[2] + "/" + m[3] + "/" + m[4] + "/" + v + ".onnx"; }
async function download(url, file) {
  const r = await fetch(url, { redirect: "follow" }); if (!r.ok) throw new Error("HTTP " + r.status);
  const out = fs.createWriteStream(file + ".part");
  for await (const chunk of r.body) out.write(chunk);
  await new Promise((res, rej) => out.end(err => err ? rej(err) : res()));
  fs.renameSync(file + ".part", file);
}
async function voiceReady(v) {
  v = voiceId(v); const dir = voiceDir(), model = path.join(dir, v + ".onnx");
  if (fs.existsSync(model) && fs.existsSync(model + ".json")) return model;
  if (!downloading[v]) downloading[v] = (async () => {
    fs.mkdirSync(dir, { recursive: true });
    event({ type: "voice", text: "Downloading an announcer's voice, about 60 megabytes. This happens only once." });
    await download(voiceUrl(v) + ".json", model + ".json"); await download(voiceUrl(v), model);
    return model;
  })().finally(() => { delete downloading[v]; });
  return downloading[v];
}
// The Piper engine of 2023 (the one in the Windows download) refuses voice files that list
// two-letter sounds such as "aɪ", which newer voices do. It gets a copy without them.
const OLD_PIPER = ["piper_phonemize.dll", "libpiper_phonemize.so.1"].some(f => fs.existsSync(path.join(path.dirname(PIPER), f)));
function oldConfig(model) {
  const out = model + ".old.json";
  if (fs.existsSync(out)) return out;
  const c = JSON.parse(fs.readFileSync(model + ".json", "utf8")), m = c.phoneme_id_map || {};
  for (const k of Object.keys(m)) if ([...k].length !== 1) delete m[k];
  fs.writeFileSync(out + ".part", JSON.stringify(c)); fs.renameSync(out + ".part", out);
  return out;
}
// The voices that list two-letter sounds learned "aɪ", "eɪ" and "oʊ" as one sound each. The old engine splits them,
// and then "time" sounds like "Tim". So it is asked first how it would say the line (that takes only a moment), and
// then gets these sounds, with a sign of its own for each of the two-letter ones. It gets one sentence at a time,
// each for a file of its own: a long line in one piece would need gigabytes of memory.
function soundConfig(model) {
  const out = model + ".sounds.json", c = JSON.parse(fs.readFileSync(model + ".json", "utf8")), m = c.phoneme_id_map || {};
  const two = Object.keys(m).filter(k => [...k].length > 1); if (!two.length) return null;
  if (!fs.existsSync(out)) {
    two.forEach((k, i) => { m[String.fromCharCode(0xE000 + i)] = m[k]; delete m[k]; }); c.phoneme_type = "text";
    fs.writeFileSync(out + ".part", JSON.stringify(c)); fs.renameSync(out + ".part", out);
  }
  return { file: out, two };
}
function joinWavs(files, out) {
  const parts = files.map(f => fs.readFileSync(f)), data = Buffer.concat(parts.map(b => b.subarray(44))), head = Buffer.from(parts[0].subarray(0, 44));
  head.writeUInt32LE(36 + data.length, 4); head.writeUInt32LE(data.length, 40); fs.writeFileSync(out, Buffer.concat([head, data]));
}
function soundsOf(said, two) { const l = []; String(said || "").replace(/Converting \d+ phoneme\(s\) to ids: ([^\r\n]+)/g, (_, p) => { two.forEach((k, i) => { p = p.split(k).join(String.fromCharCode(0xE000 + i)); }); if (p.trim()) l.push(p.trim()); }); return l; }
async function runOldPiper(args, model, text) {
  const s = soundConfig(model), plain = ["--config", oldConfig(model)]; if (!s) return runPiper(args.concat(plain), text);
  const first = args.slice(), at = first.indexOf("--output_file") + 1, tmp = first[at] + ".first.wav"; first[at] = tmp; first[first.indexOf("--length_scale") + 1] = "0.05";
  const sounds = soundsOf(await runPiper(first.concat(plain, "--debug"), text).finally(() => fs.unlink(tmp, () => {})), s.two); if (!sounds.length) return runPiper(args.concat(plain), text);
  // The names have no folder in them, and the engine works in that folder: it would misread letters such as "é" in a folder's name.
  const out = args[at], dir = path.dirname(out), names = sounds.map((_, i) => path.basename(out) + "." + i + ".wav"), files = names.map(n => path.join(dir, n));
  try { await runPiper(args.concat("--config", s.file, "--json-input"), sounds.map((t, i) => JSON.stringify({ text: t, output_file: names[i] })).join("\n") + "\n", dir); joinWavs(files, out); } finally { files.forEach(f => fs.unlink(f, () => {})); }
}
// Each Piper takes about 100 megabytes, so at most two run at once and at most four lines wait. The
// newest line goes first; older ones are dropped, so lines skipped quickly never fill the memory.
const PIPER_MAX = 2, PIPER_WAIT = 4, piperJobs = [];
let piperRunning = 0;
function runPiper(args, text, cwd) { return new Promise((res, rej) => { piperJobs.push({ args, text, cwd, res, rej }); piperNext(); while (piperJobs.length > PIPER_WAIT) piperJobs.shift().rej(new Error("the line is not needed any more")); }); }
function piperNext() {
  while (piperRunning < PIPER_MAX && piperJobs.length) {
    const job = piperJobs.pop(); piperRunning++;
    let over = false; const said = [];
    const end = err => { if (over) return; over = true; clearTimeout(timer); piperRunning--; if (err) job.rej(err); else job.res(Buffer.concat(said).toString("utf8")); piperNext(); };
    const p = spawn(PIPER, job.args, { windowsHide: true, cwd: job.cwd || path.dirname(PIPER) });
    const timer = setTimeout(() => p.kill(), 60000);   // one that never finishes cannot hold its place forever
    p.on("error", end); p.stdout.resume(); p.stderr.on("data", d => said.push(d)); p.on("close", code => end(code === 0 ? null : new Error("piper " + code)));
    p.stdin.on("error", () => { /* it stopped early; its exit says so */ });
    p.stdin.end(job.text, "utf8");
  }
}
async function synth(a) {
  const model = await voiceReady(a.voice);
  const text = String(a.text || "").replace(/\s+/g, " ").slice(0, 2000);
  const out = path.join(os.tmpdir(), "sona-ballpark-" + process.pid + "-" + Math.random().toString(36).slice(2) + ".wav");
  const rate = Math.max(0.5, Math.min(2, Number(a.rate) || 1));
  const args = ["--model", model, "--output_file", out, "--length_scale", String(1 / rate), "--sentence_silence", "0.15"];
  if (OLD_PIPER) await runOldPiper(args, model, text + "\n"); else await runPiper(args, text + "\n");
  const wav = fs.readFileSync(out); fs.unlink(out, () => {});
  if (TEST) console.log("SELFTEST synth " + a.voice + " " + wav.length + " bytes");
  return { wav: wav.toString("base64") };
}
const methods = {
  synth,
  quit: () => { app.quit(); return true; },
  shot: async a => { if (!TEST || !process.env.BP_SHOTS || !/^[\w-]+$/.test(a.name || "")) return false; const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(process.env.BP_SHOTS, a.name + ".png"), img.toPNG()); return true; }
};
ipcMain.handle("host", (_e, method, args) => { const f = methods[method]; if (!f) throw new Error("unknown"); return f(args || {}); });
if (process.platform === "win32") app.setAppUserModelId("org.sona.Ballpark");
app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeRequest((d, done) => done({ cancel: !/^(file|blob|data|devtools):/.test(d.url) }));
  session.defaultSession.setPermissionRequestHandler((_w, _p, done) => done(false));
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "&File", submenu: [{ role: "quit", label: "E&xit" }] },
    { label: "&View", submenu: [{ role: "zoomIn" }, { role: "zoomOut" }, { role: "resetZoom" }, { role: "togglefullscreen" }] }
  ]));
  win = new BrowserWindow({ width: 1000, height: 860, title: "Sona Ballpark", icon: path.join(__dirname, "icon.ico"),
    webPreferences: { preload: path.join(__dirname, "preload.js"), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", e => e.preventDefault());
  win.loadFile(path.join(__dirname, "www", "index.html"));
  if (TEST && process.env.BP_SELFTEST) win.webContents.on("did-finish-load", () => {
    win.webContents.executeJavaScript("window.appSelfTest()").then(r => { console.log("SELFTEST " + r); app.quit(); }, e => { console.log("SELFTEST FAILED " + e); app.exit(1); });
  });
});
app.on("window-all-closed", () => app.quit());
