// SPDX-License-Identifier: AGPL-3.0-or-later
// Sona Ballpark for Linux: GTK 3, run with GJS. Copyright (C) 2026 Carol and Josh (jhdrummer3).
// A baseball season with AI announcers and concession stands, for blind and sighted players.
// The rules, sounds and pictures are shared with Windows and Android (in ../www).
imports.gi.versions.Gtk = "3.0";
imports.gi.versions.Gdk = "3.0";
imports.gi.versions.Atk = "1.0";
imports.gi.versions.Soup = "3.0";
const { Gtk, Gdk, GLib, Gio, Atk, Soup } = imports.gi;
const Cairo = imports.cairo;
const System = imports.system;
let Gst = null;
try { imports.gi.versions.Gst = "1.0"; Gst = imports.gi.Gst; Gst.init(null); } catch (e) { Gst = null; }

const APP_ID = "org.sona.Ballpark";
const HERE = GLib.path_get_dirname(System.programPath || System.programInvocationName);
const WWW = GLib.getenv("BP_WWW") || GLib.build_filenamev([HERE, "..", "www"]);
const SILENT = !!GLib.getenv("BP_SILENT");            // tests: no speech, no sound
const TEST_AUDIO = !!GLib.getenv("BP_TEST_AUDIO");    // tests: real announcer voices, but every sound goes to a silent output
function readText(path) { const [, bytes] = GLib.file_get_contents(path); return new TextDecoder().decode(bytes); }
const NS = (0, eval)(["baseball.js", "sounds.js", "draw.js"].map(f => readText(GLib.build_filenamev([WWW, f]))).join("\n;\n") + "\n;({ BB, SK, BPD })");
const { BB, SK, BPD } = NS;
const NAME = BB.NAME;

// ---- Files -------------------------------------------------------------------------------------------
const CONFIG_DIR = GLib.build_filenamev([GLib.get_user_config_dir(), "sona-ballpark"]);
const SAVE = GLib.build_filenamev([CONFIG_DIR, "save.json"]);
const DATA_DIR = GLib.build_filenamev([GLib.get_user_data_dir(), "sona-ballpark"]);
const VOICE_DIR = GLib.build_filenamev([DATA_DIR, "voices"]);
const CACHE_DIR = GLib.build_filenamev([GLib.get_user_cache_dir(), "sona-ballpark"]);
const SOUND_DIR = GLib.build_filenamev([CACHE_DIR, "sounds-" + BB.VERSION]);
const CALLS_DIR = GLib.build_filenamev([CACHE_DIR, "calls"]);
function loadSave() { try { return JSON.parse(readText(SAVE)); } catch (e) { return null; } }
function writeSave(v) { try { GLib.mkdir_with_parents(CONFIG_DIR, 0o700); GLib.file_set_contents(SAVE + ".new", JSON.stringify(v)); GLib.rename(SAVE + ".new", SAVE); } catch (e) { /* not saved */ } }
function screenReaderRunning() { try { const [, out] = GLib.spawn_command_line_sync("pgrep -f -i -c /linda-|orca"); return parseInt(new TextDecoder().decode(out), 10) > 0; } catch (e) { return false; } }

const ROLES = [
  { id: "pbp", name: "Play-by-play announcer", voice: "en_US-ryan-high", rate: 1.05 },
  { id: "color", name: "Color commentator", voice: "en_US-joe-medium", rate: 1 },
  { id: "pa", name: "Stadium announcer", voice: "en_US-hfc_male-medium", rate: 0.9 },
  { id: "ump", name: "Umpire", voice: "en_US-joe-medium", rate: 1.15 },
  { id: "vendor", name: "Vendors", voice: "en_US-kristin-medium", rate: 1.1 },
  { id: "coach", name: "Hitting coach (tutorial)", voice: "en_US-kristin-medium", rate: 1 }
];
const PIPER_VOICES = [["en_US-ryan-high", "Ryan, United States"], ["en_US-joe-medium", "Joe, United States"], ["en_US-hfc_male-medium", "Hal, United States"], ["en_US-kristin-medium", "Kristin, United States"],
  ["en_US-lessac-medium", "Lessac, United States"], ["en_US-amy-medium", "Amy, United States"], ["en_US-hfc_female-medium", "Faith, United States"], ["en_GB-alan-medium", "Alan, England"],
  ["en_GB-northern_english_male-medium", "Northern English man"], ["en_GB-cori-high", "Cori, England"]];
const DEFAULTS = { mode: "play", difficulty: "Normal", pace: "normal", speech: true, speakMenus: null, announcers: true, piper: true, voiceKind: "", cage: { type: "FB", speed: 70, total: 25, batter: "" }, voices: {}, callRate: 1, rate: 1,
  sounds: true, volume: 85, crowd: true, crowdVolume: 45, music: true, pictures: true, large: false, contrast: false };
function fill(s) {
  s = s && typeof s === "object" ? s : {};
  for (const k in DEFAULTS) if (!(k in s) || (typeof s[k] !== typeof DEFAULTS[k] && DEFAULTS[k] !== null)) s[k] = JSON.parse(JSON.stringify(DEFAULTS[k]));
  for (const r of ROLES) if (!s.voices[r.id]) s.voices[r.id] = r.voice;
  if (["piper", "reader", "system"].indexOf(s.voiceKind) < 0) s.voiceKind = s.piper === false ? "system" : "piper";
  if (s.speakMenus === null) s.speakMenus = !screenReaderRunning();
  return s;
}

// ---- The app voice (help and menus) -----------------------------------------------------------------------
class Speaker {
  constructor() {
    this.pipe = null; this.proc = null; this.waiting = {}; this.next = 1;
    if (SILENT || TEST_AUDIO) return;
    try {
      this.proc = Gio.Subprocess.new(["python3", GLib.build_filenamev([HERE, "speak_helper.py"])], Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE);
      this.pipe = this.proc.get_stdin_pipe(); this.out = new Gio.DataInputStream({ base_stream: this.proc.get_stdout_pipe() }); this.listen();
    } catch (e) { this.proc = null; }
  }
  listen() {
    this.out.read_line_async(GLib.PRIORITY_DEFAULT, null, (s, r) => {
      let line = null; try { [line] = s.read_line_finish_utf8(r); } catch (e) { line = null; }
      if (line === null) { for (const k in this.waiting) this.waiting[k](); this.waiting = {}; return; }
      const m = /^DONE (\d+)$/.exec(line); if (m && this.waiting[m[1]]) { const f = this.waiting[m[1]]; delete this.waiting[m[1]]; f(); }
      this.listen();
    });
  }
  send(line) { if (!this.pipe) return; try { this.pipe.write_all(new TextEncoder().encode(line + "\n"), null); } catch (e) { this.pipe = null; } }
  say(text, urgent, rate) { this.send("SAY " + Math.round(175 * (rate || 1)) + " " + (urgent ? 1 : 0) + " " + String(text).replace(/\s+/g, " ")); }
  // The screen reader says it (on Sona, Linda takes it from the agent speech socket). The helper falls back to the computer voice.
  reader(text, rate) {
    return new Promise(res => {
      if (!this.pipe) { GLib.timeout_add(GLib.PRIORITY_DEFAULT, SILENT ? 10 : 400, () => { res(); return false; }); return; }
      const id = String(this.next++); this.waiting[id] = res;
      this.send("READER " + id + " " + Math.round(175 * (rate || 1)) + " " + String(text).replace(/\s+/g, " "));
    });
  }
  read(text, rate) {
    return new Promise(res => {
      if (!this.pipe) { GLib.timeout_add(GLib.PRIORITY_DEFAULT, SILENT ? 10 : 400, () => { res(); return false; }); return; }
      const id = String(this.next++); this.waiting[id] = res;
      this.send("READ " + id + " " + Math.round(175 * (rate || 1)) + " " + String(text).replace(/\s+/g, " "));
    });
  }
  stop() { this.send("STOP"); }
  close() { this.stop(); if (this.proc) this.proc.force_exit(); }
}

// ---- Sounds: uncompressed WAV files, played with GStreamer ----------------------------------------------------
class Sounds {
  constructor(win) {
    this.win = win; this.playing = new Set(); this.crowdBin = null; this.crowdLevel = 0; this.n = 0;
    this.ok = Gst !== null && Gst.ElementFactory.find("playbin") !== null && !SILENT;
    if (this.ok) { try { this.maker = Gio.Subprocess.new(["gjs", GLib.build_filenamev([HERE, "makesounds.js"]), SOUND_DIR, WWW], Gio.SubprocessFlags.NONE); } catch (e) { this.maker = null; } }
  }
  path(name) { return GLib.build_filenamev([SOUND_DIR, name + ".wav"]); }
  has(name) { return GLib.file_test(this.path(name), GLib.FileTest.EXISTS); }
  bin(path, vol) {
    const pb = Gst.ElementFactory.make("playbin", null); if (!pb) return null;
    pb.set_property("uri", GLib.filename_to_uri(path, null)); pb.set_property("volume", Math.max(0, Math.min(1.5, vol)));
    if (TEST_AUDIO) { const sink = Gst.ElementFactory.make("fakesink", null); sink.set_property("sync", true); pb.set_property("audio-sink", sink); }
    return pb;
  }
  // Players are kept and used again. A new GStreamer player for every sound keeps its files open
  // until JavaScript frees it, and a long game ran out of open files: then sounds and announcers
  // stopped, and the game waited for them forever.
  player() {
    const idle = this.idle || (this.idle = []);
    if (idle.length) return idle.pop();
    const pb = Gst.ElementFactory.make("playbin", null); if (!pb) return null;
    if (TEST_AUDIO) { const sink = Gst.ElementFactory.make("fakesink", null); sink.set_property("sync", true); pb.set_property("audio-sink", sink); }
    const ent = { pb, done: null };
    const bus = pb.get_bus(); bus.add_signal_watch();
    bus.connect("message", (_b, msg) => { if (msg.type === Gst.MessageType.EOS || msg.type === Gst.MessageType.ERROR) this.halt(pb); });
    pb._ent = ent; return ent;
  }
  // Stops a sound, says it is done, and puts its player back.
  halt(pb) {
    if (!pb || !pb._ent || !this.playing.has(pb)) return;
    const ent = pb._ent, done = ent.done; ent.done = null;
    pb.set_state(Gst.State.NULL); this.playing.delete(pb);
    if (pb === this.pitchBin) this.pitchBin = null;
    if (this.idle.length < 24) this.idle.push(ent);
    if (done) done();
  }
  start(path, vol, done) {
    // At most 20 sounds at once: the oldest stops for a new one, so there are never more players than that.
    if (this.playing.size >= 20) this.halt(this.playing.values().next().value);
    const ent = this.player(); if (!ent) { if (done) done(); return null; }
    const pb = ent.pb; ent.done = done || null;
    pb.set_property("uri", GLib.filename_to_uri(path, null)); pb.set_property("volume", Math.max(0, Math.min(1.5, vol)));
    this.playing.add(pb);
    if (pb.set_state(Gst.State.PLAYING) === Gst.StateChangeReturn.FAILURE) { this.halt(pb); return null; }
    return pb;
  }
  play(name, vol) {
    const S = this.win.S; if (!this.ok || !S.sounds || this.playing.size > 14 || !this.has(name)) return;
    this.start(this.path(name), (vol === undefined ? 1 : vol) * S.volume / 100);
  }
  music(name) { if (this.win.S.music) this.play(name, 0.9); }
  // A pitch on its way: made fresh for each pitch, so its place and height are right.
  pitch(p) {
    this.pitchBin = null; this.pitchT0 = GLib.get_monotonic_time();
    if (!this.ok || !this.win.S.sounds) return;
    GLib.mkdir_with_parents(CACHE_DIR, 0o700);
    const path = GLib.build_filenamev([CACHE_DIR, "pitch-" + (this.n++ % 3) + ".wav"]);
    GLib.file_set_contents(path, SK.wavBytes(SK.pitchSound(p.pan, p.height, p.dur, p.start)));
    this.pitchBin = this.start(path, this.win.S.volume / 100);
  }
  // Seconds since the pitch sound began, from the sound itself, so a swing is judged by what you heard.
  pitchClock() {
    const pb = this.pitchBin;
    if (pb) { try { const [ok, pos] = pb.query_position(Gst.Format.TIME); if (ok && pos > 0) return pos / 1e9; } catch (e) { /* fall back */ } }
    return (GLib.get_monotonic_time() - (this.pitchT0 || 0)) / 1e6;
  }
  meter(pos) {
    if (!this.ok || !this.win.S.sounds) return;
    const band = Math.round(pos * 8), path = GLib.build_filenamev([CACHE_DIR, "meter-" + band + ".wav"]);
    if (!GLib.file_test(path, GLib.FileTest.EXISTS)) { GLib.mkdir_with_parents(CACHE_DIR, 0o700); GLib.file_set_contents(path, SK.wavBytes(SK.meterTone(band / 8))); }
    this.start(path, this.win.S.volume / 100);
  }
  crowd(level) {
    this.crowdLevel = level; if (!this.ok) return;
    const vol = this.win.S.crowd && level > 0 ? level * this.win.S.crowdVolume / 40 : 0;
    if (!this.crowdBin) {
      if (vol <= 0) return;
      if (!this.has("crowd")) { GLib.timeout_add(GLib.PRIORITY_DEFAULT, 800, () => { this.crowd(this.crowdLevel); return false; }); return; }
      const pb = this.bin(this.path("crowd"), vol); if (!pb) return;
      const bus = pb.get_bus(); bus.add_signal_watch();
      bus.connect("message", (_b, msg) => { if (msg.type === Gst.MessageType.EOS) pb.seek_simple(Gst.Format.TIME, Gst.SeekFlags.FLUSH, 0); });
      this.crowdBin = pb; this.crowdBus = bus; pb.set_state(Gst.State.PLAYING);
    }
    this.crowdBin.set_property("volume", vol);
  }
  stopCrowd() { if (this.crowdBin) { this.crowdBin.set_state(Gst.State.NULL); this.crowdBus.remove_signal_watch(); this.crowdBin = null; } }
  stopAll() { for (const pb of [...this.playing]) this.halt(pb); this.stopCrowd(); if (this.maker) this.maker.force_exit(); }
}

// ---- The announcers: Piper AI voices, one for each job in the booth ---------------------------------------------------------
const session = new Soup.Session({ timeout: 60, user_agent: "SonaBallpark/" + BB.VERSION });
function download(url, path) {
  return new Promise((resolve, reject) => {
    const msg = Soup.Message.new("GET", url); if (!msg) { reject(new Error("bad address")); return; }
    session.send_async(msg, GLib.PRIORITY_DEFAULT, null, (s, r) => {
      let input; try { input = s.send_finish(r); } catch (e) { reject(e); return; }
      if (msg.get_status() !== 200) { reject(new Error("HTTP " + msg.get_status())); return; }
      const file = Gio.File.new_for_path(path + ".part"); let out;
      try { out = file.replace(null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null); } catch (e) { reject(e); return; }
      const step = () => input.read_bytes_async(262144, GLib.PRIORITY_DEFAULT, null, (i, rr) => {
        let b; try { b = i.read_bytes_finish(rr); } catch (e) { reject(e); return; }
        if (b.get_size() === 0) { try { out.close(null); input.close(null); file.move(Gio.File.new_for_path(path), Gio.FileCopyFlags.OVERWRITE, null, null); resolve(path); } catch (e) { reject(e); } return; }
        try { out.write_bytes(b, null); } catch (e) { reject(e); return; }
        step();
      });
      step();
    });
  });
}
function isPiper(path) { try { const [ok, out, err] = GLib.spawn_sync(null, [path, "--help"], null, GLib.SpawnFlags.SEARCH_PATH, null); const t = new TextDecoder().decode(out) + new TextDecoder().decode(err); return ok && /--model/.test(t) && /output[-_]file/.test(t); } catch (e) { return false; } }
function findPiper() {
  const env = GLib.getenv("BP_PIPER"); if (env && GLib.file_test(env, GLib.FileTest.IS_EXECUTABLE)) return env;
  for (const own of [GLib.build_filenamev([DATA_DIR, "piper", "piper"]), GLib.build_filenamev([GLib.get_user_data_dir(), "talking-news", "piper", "piper"])]) if (GLib.file_test(own, GLib.FileTest.IS_EXECUTABLE) && isPiper(own)) return own;
  const onPath = GLib.find_program_in_path("piper"); if (onPath && isPiper(onPath)) return onPath;
  return null;
}
// The Piper engine of 2023 (the one downloaded for Arch, Debian, Ubuntu and Fedora) refuses voice
// files that list two-letter sounds such as "aɪ", which newer voices (Joe, Hal) do. It gets a copy without them.
function isOldPiper(path) { const dir = GLib.path_get_dirname(path); return ["libpiper_phonemize.so.1", "piper_phonemize.dll"].some(f => GLib.file_test(GLib.build_filenamev([dir, f]), GLib.FileTest.EXISTS)); }
function oldConfig(model) {
  const out = GLib.build_filenamev([VOICE_DIR, GLib.path_get_basename(model) + ".old.json"]);
  if (GLib.file_test(out, GLib.FileTest.EXISTS)) return out;
  const c = JSON.parse(readText(model + ".json")), m = c.phoneme_id_map || {};
  for (const k of Object.keys(m)) if ([...k].length !== 1) delete m[k];
  GLib.mkdir_with_parents(VOICE_DIR, 0o755); GLib.file_set_contents(out + ".part", JSON.stringify(c)); GLib.rename(out + ".part", out);
  return out;
}
function voiceUrl(id) { const m = /^([a-z]{2})_([A-Z]{2})-(.+)-(x_low|low|medium|high)$/.exec(id || ""); return m ? "https://huggingface.co/rhasspy/piper-voices/resolve/main/" + m[1] + "/" + m[1] + "_" + m[2] + "/" + m[3] + "/" + m[4] + "/" + id + ".onnx" : null; }
// The voices that list two-letter sounds learned "aɪ", "eɪ" and "oʊ" as one sound each. The old engine splits them,
// and then "time" sounds like "Tim". So it is asked first how it would say the line (that takes only a moment), and
// then gets these sounds, with a sign of its own for each of the two-letter ones. It gets one sentence at a time,
// each for a file of its own: a long line in one piece would need gigabytes of memory.
function soundConfig(model) {
  const out = GLib.build_filenamev([VOICE_DIR, GLib.path_get_basename(model) + ".sounds.json"]), c = JSON.parse(readText(model + ".json")), m = c.phoneme_id_map || {};
  const two = Object.keys(m).filter(k => [...k].length > 1); if (!two.length) return null;
  if (!GLib.file_test(out, GLib.FileTest.EXISTS)) {
    two.forEach((k, i) => { m[String.fromCharCode(0xE000 + i)] = m[k]; delete m[k]; }); c.phoneme_type = "text";
    GLib.mkdir_with_parents(VOICE_DIR, 0o755); GLib.file_set_contents(out + ".part", JSON.stringify(c)); GLib.rename(out + ".part", out);
  }
  return { file: out, two };
}
function joinWavs(files, out) {
  const parts = files.map(f => GLib.file_get_contents(f)[1]), n = parts.reduce((t, b) => t + b.length - 44, 0), all = new Uint8Array(44 + n), v = new DataView(all.buffer); let at = 44;
  all.set(parts[0].subarray(0, 44)); v.setUint32(4, 36 + n, true); v.setUint32(40, n, true); for (const b of parts) { all.set(b.subarray(44), at); at += b.length - 44; }
  GLib.file_set_contents(out, all);
}
function soundsOf(said, two) { const l = []; String(said || "").replace(/Converting \d+ phoneme\(s\) to ids: ([^\r\n]+)/g, (_, p) => { two.forEach((k, i) => { p = p.split(k).join(String.fromCharCode(0xE000 + i)); }); if (p.trim()) l.push(p.trim()); }); return l; }
async function runOldPiper(args, model, text) {
  const s = soundConfig(model), plain = ["--config", oldConfig(model)]; if (!s) return runPiper(args.concat(plain), text);
  const first = args.slice(), at = first.indexOf("--output_file") + 1, tmp = first[at] + ".first.wav"; first[at] = tmp; first[first.indexOf("--length_scale") + 1] = "0.05";
  const sounds = soundsOf(await runPiper(first.concat(plain, "--debug"), text).finally(() => GLib.unlink(tmp)), s.two); if (!sounds.length) return runPiper(args.concat(plain), text);
  const out = args[at], files = sounds.map((_, i) => out + "." + i + ".wav");
  try { await runPiper(args.concat("--config", s.file, "--json-input"), sounds.map((t, i) => JSON.stringify({ text: t, output_file: files[i] })).join("\n") + "\n"); joinWavs(files, out); } finally { files.forEach(f => GLib.unlink(f)); }
}
// Each Piper takes about 100 megabytes, so at most two run at once and at most four lines wait. The
// newest line goes first; older ones are dropped. Without this, lines skipped quickly piled up until
// the computer ran out of memory and the screen reader lost its speech.
const PIPER_MAX = 2, PIPER_WAIT = 4, piperJobs = [];
let piperRunning = 0;
function runPiper(args, text) { return new Promise((res, rej) => { piperJobs.push({ args, text, res, rej }); piperNext(); while (piperJobs.length > PIPER_WAIT) piperJobs.shift().rej(new Error("the line is not needed any more")); }); }
function piperNext() {
  while (piperRunning < PIPER_MAX && piperJobs.length) {
    const job = piperJobs.pop(); let proc;
    try { proc = Gio.Subprocess.new(job.args, Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_PIPE); } catch (e) { job.rej(e); continue; }
    piperRunning++;
    // One that never finishes is stopped after a minute, so it cannot hold its place forever.
    let timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 60, () => { timer = 0; proc.force_exit(); return false; });
    proc.communicate_utf8_async(job.text, null, (pr, r) => {
      if (timer) GLib.source_remove(timer);
      piperRunning--;
      try { const said = pr.communicate_utf8_finish(r)[2]; if (pr.get_successful()) job.res(said); else job.rej(new Error("piper failed")); } catch (e) { job.rej(e); }
      piperNext();
    });
  }
}
class Booth {
  constructor(win) { this.win = win; this.piper = SILENT ? null : findPiper(); this.queue = []; this.playing = false; this.token = 0; this.cur = null; this.getting = {}; this.made = new Map(); this.spoken = 0; }
  role(id) { return ROLES.find(r => r.id === id) || ROLES[0]; }
  usePiper() { return this.voiceKind() === "piper"; }
  model(voice) {
    const m = GLib.build_filenamev([VOICE_DIR, voice + ".onnx"]);
    if (GLib.file_test(m, GLib.FileTest.EXISTS) && GLib.file_test(m + ".json", GLib.FileTest.EXISTS)) return Promise.resolve(m);
    if (this.getting[voice]) return this.getting[voice];
    const url = voiceUrl(voice); if (!url) return Promise.reject(new Error("bad voice"));
    GLib.mkdir_with_parents(VOICE_DIR, 0o755);
    this.win.status("Downloading an announcer's voice, about 60 megabytes. This happens only once.");
    this.getting[voice] = download(url + ".json", m + ".json").then(() => download(url, m)).then(() => { delete this.getting[voice]; return m; }, e => { delete this.getting[voice]; throw e; });
    return this.getting[voice];
  }
  // Each line is kept as a WAV file, so calls like "Strike!" are said at once the next time.
  synth(text, who) {
    const voice = this.win.S.voices[who] || this.role(who).voice, rate = this.win.S.callRate * this.role(who).rate;
    const key = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, voice + "|" + rate + "|" + text + (isOldPiper(this.piper) ? "|2" : ""), -1);
    const out = GLib.build_filenamev([CALLS_DIR, key + ".wav"]);
    if (GLib.file_test(out, GLib.FileTest.EXISTS)) return Promise.resolve(out);
    if (this.made.has(key)) return this.made.get(key);
    const p = this.model(voice).then(model => new Promise((res, rej) => {
      GLib.mkdir_with_parents(CALLS_DIR, 0o700);
      try {
        const args = [this.piper, "--model", model, "--output_file", out + ".part.wav", "--length_scale", String(Math.round(1000 / rate) / 1000), "--sentence_silence", "0.15"];
        const line = String(text).replace(/\s+/g, " ") + "\n";
        (isOldPiper(this.piper) ? runOldPiper(args, model, line) : runPiper(args, line)).then(() => {
          GLib.rename(out + ".part.wav", out);
          const keep = GLib.getenv("BP_KEEP_WAV"); if (keep) { try { Gio.File.new_for_path(out).copy(Gio.File.new_for_path(GLib.build_filenamev([keep, who + "-" + Date.now() + ".wav"])), Gio.FileCopyFlags.OVERWRITE, null, null); } catch (e) { /* tests only */ } }
          res(out);
        }).catch(rej);
      } catch (e) { rej(e); }
    })).finally(() => this.made.delete(key));
    this.made.set(key, p);
    return p;
  }
  add(text, who) { if (!this.win.S.announcers) { this.win.status(text); return; } this.queue.push({ text, who }); this.pump(); }
  busy() { return this.playing || this.queue.length > 0; }
  // How long a line may take to say, at most. Nothing ever waits longer than this, so a sound that
  // never says it finished cannot stop the game.
  limit(text, rate) { return Math.round((2 + String(text).split(/\s+/).length * 0.5 / (rate || 1)) * 1000); }
  wait(p, ms) { return new Promise(res => { let fin = false; const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => { if (!fin) { fin = true; res("late"); } return false; }); p.then(v => { if (!fin) { fin = true; GLib.source_remove(id); res(v); } }, () => { if (!fin) { fin = true; GLib.source_remove(id); res("failed"); } }); }); }
  async pump() {
    if (this.playing) return; this.playing = true; const my = this.token;
    while (this.queue.length && my === this.token) {
      const item = this.queue.shift(); this.win.status(item.text);
      const rate = this.win.S.callRate * this.role(item.who).rate, kind = this.voiceKind();
      let said = false;
      try {
        if (kind === "piper") {
          if (this.queue[0]) this.synth(this.queue[0].text, this.queue[0].who).catch(() => {});
          // A line not made yet (the first time, or while a voice downloads) is said by the computer voice instead of keeping the game waiting.
          const path = await this.wait(this.synth(item.text, item.who), 6000);
          if (my !== this.token) break;
          if (typeof path === "string" && path !== "late" && path !== "failed") {
            await this.wait(new Promise(res => { if (!this.win.sounds.ok) { res(); return; } this.cur = this.win.sounds.start(path, Math.min(1.2, this.win.S.volume / 75), res); if (!this.cur) res(); }), this.limit(item.text, rate) + 4000);
            said = true;
          } else if (TEST_AUDIO) log("announcer fell back: " + path);
        } else if (kind === "reader") { await this.wait(this.win.speaker.reader(item.text, rate), this.limit(item.text, rate) + 4000); said = true; }
        if (!said && my === this.token) await this.wait(this.win.speaker.read(item.text, rate), this.limit(item.text, rate) + 4000);
      } catch (e) { log("announcer: " + e); }
      if (this.cur) { const c = this.cur; this.cur = null; this.win.sounds.halt(c); }
      this.spoken++;
    }
    this.cur = null; this.playing = false;
  }
  // "piper": the AI voices. "reader": your screen reader says the calls. "system": the computer's voice.
  voiceKind() { const k = this.win.S.voiceKind; if (SILENT) return "system"; return k === "reader" ? "reader" : k === "system" || !this.piper ? "system" : "piper"; }
  stop() { this.token++; this.queue.length = 0; if (this.cur) { const c = this.cur; this.cur = null; this.win.sounds.halt(c); } this.playing = false; this.win.speaker.stop(); }
}

// Cairo pen for the field picture.
function cairoPen(cr) {
  const set = c => cr.setSourceRGB(c[0], c[1], c[2]);
  return {
    rect(x, y, w, h, c) { set(c); cr.rectangle(x, y, w, h); cr.fill(); },
    circle(x, y, r, c) { set(c); cr.newSubPath(); cr.arc(x, y, Math.max(0.5, r), 0, 2 * Math.PI); cr.fill(); },
    ring(x, y, r, c, w) { set(c); cr.setLineWidth(w || 2); cr.newSubPath(); cr.arc(x, y, Math.max(0.5, r), 0, 2 * Math.PI); cr.stroke(); },
    line(x1, y1, x2, y2, c, w) { set(c); cr.setLineWidth(w || 2); cr.setLineCap(Cairo.LineCap.ROUND); cr.moveTo(x1, y1); cr.lineTo(x2, y2); cr.stroke(); },
    poly(pts, c) { set(c); cr.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) cr.lineTo(p[0], p[1]); cr.closePath(); cr.fill(); },
    text(s, x, y, size, c, align) { set(c); cr.selectFontFace("Sans", Cairo.FontSlant.NORMAL, Cairo.FontWeight.BOLD); cr.setFontSize(Math.max(8, size)); const ext = cr.textExtents(s); cr.moveTo(align === "center" ? x - ext.width / 2 : x, y); cr.showText(s); }
  };
}

// ---- The window ---------------------------------------------------------------------------------------------------
class Win {
  constructor(app) {
    this.app = app;
    const saved = loadSave(); this.firstRun = !saved;
    this.S = fill(saved && saved.settings); this.season = BB.fixSeason(saved && saved.season);
    this.speaker = new Speaker(); this.sounds = new Sounds(this); this.booth = new Booth(this);
    this.game = null; this.timer = 0; this.seasonLength = 20;
    this.win = new Gtk.ApplicationWindow({ application: app, title: NAME, default_width: 980, default_height: 860 });
    this.css = new Gtk.CssProvider();
    Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(), this.css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
    const outer = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL });
    this.stack = new Gtk.Stack({ vexpand: true });
    this.statusLabel = new Gtk.Label({ label: "", wrap: true, xalign: 0, margin: 8, selectable: true, lines: 3, ellipsize: 3 });
    this.statusLabel.get_style_context().add_class("status");
    outer.pack_start(this.stack, true, true, 0); outer.pack_start(this.statusLabel, false, false, 0);
    this.win.add(outer);
    this.win.connect("key-press-event", (_w, ev) => this.onKey(ev));
    this.win.connect("set-focus", (_w, widget) => this.onFocus(widget));
    this.win.connect("delete-event", () => { this.quit(); return false; });
    this.applyStyle();
    this.homePage();
    this.win.show_all();
  }
  persist() { writeSave({ settings: this.S, season: this.season }); }
  status(t) { this.statusLabel.set_text(t); }
  say(text, urgent) { if (!text) return; this.status(text); if (this.S.speech) this.speaker.say(text, urgent, this.S.rate); }
  name(w, name, desc) { const acc = w.get_accessible(); if (acc) { if (name) Atk.Object.prototype.set_name.call(acc, name); if (desc) Atk.Object.prototype.set_description.call(acc, desc); } if (desc) w.set_tooltip_text(desc); return w; }
  button(label, fn, desc) {
    const b = Gtk.Button.new_with_mnemonic(label); b.get_child().set_line_wrap(true);
    b.connect("clicked", () => { this.sounds.play("click", 0.4); fn(); });
    return this.name(b, label.replace(/_(?!_)/g, "").replace(/__/g, "_"), desc);
  }
  label(text, cls, focusable) { const l = new Gtk.Label({ label: text, wrap: true, xalign: 0, selectable: !!focusable, can_focus: !!focusable }); if (cls) l.get_style_context().add_class(cls); if (focusable) this.name(l, text); return l; }
  page(id, title, widgets, focus, back) {
    const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 8, margin: 16 });
    box.pack_start(this.label(title, "title"), false, false, 0);
    for (const w of widgets) if (w) box.pack_start(w, false, false, 0);
    const scroll = new Gtk.ScrolledWindow({ hscrollbar_policy: Gtk.PolicyType.NEVER }); scroll.add(box);
    const old = this.stack.get_children();
    this.stack.add_named(scroll, id + Date.now()); scroll.show_all(); this.stack.set_visible_child(scroll);
    for (const c of old) this.stack.remove(c);
    this.pageId = id; this.back = back || null; this.win.set_title(title + " - " + NAME);
    if (focus) { this.quiet = true; focus.grab_focus(); this.quiet = false; }
  }
  onFocus(w) {
    if (!w || this.quiet || !this.S.speech || !this.S.speakMenus || (this.booth && this.booth.busy())) return;
    const acc = w.get_accessible(); let t = acc ? Atk.Object.prototype.get_name.call(acc) || "" : "";
    if (w instanceof Gtk.CheckButton) t += w.get_active() ? ", on" : ", off";
    if (w instanceof Gtk.ComboBoxText) t += ", " + (w.get_active_text() || "");
    if (t) this.speaker.say(t, true, this.S.rate);
  }
  applyStyle() {
    const size = this.S.large ? 24 : 17;
    const colors = this.S.contrast
      ? "window, scrolledwindow, viewport, box, label { background: #000; color: #fff; } button, combobox button { background: #000; color: #ffde00; border: 3px solid #ffde00; } button:focus { background: #ffde00; color: #000; } button label { background: transparent; color: inherit; }"
      : "window, viewport { background: #f2f6f1; color: #13261a; } button { background: #fff; border: 2px solid #1f5f35; border-radius: 12px; } button:focus { background: #e6f4e9; outline: 4px solid #c2410c; } .status { background: #dcebdf; } .main { background: #1f5f35; } .main label { color: #fff; }";
    this.css.load_from_data(`* { font-size: ${size}px; } .title { font-size: ${size + 10}px; font-weight: bold; } .money { font-size: ${size + 3}px; font-weight: bold; } button { padding: 8px; } ${colors}`);
  }
  check(label, on, fn) { const c = Gtk.CheckButton.new_with_mnemonic(label); c.set_active(!!on); this.name(c, label.replace(/_/g, "")); c.connect("toggled", () => { fn(c.get_active()); this.persist(); }); return c; }
  choose(label, options, value, fn) {
    const box = new Gtk.Box({ spacing: 8 }), combo = new Gtk.ComboBoxText(), l = Gtk.Label.new_with_mnemonic(label);
    for (const [id, text] of options) combo.append(String(id), text);
    if (!combo.set_active_id(String(value))) combo.set_active(0);
    l.set_mnemonic_widget(combo); this.name(combo, label.replace(/_/g, "").replace(/:$/, ""));
    combo.connect("changed", () => { fn(combo.get_active_id()); this.persist(); });
    box.pack_start(l, false, false, 0); box.pack_start(combo, false, false, 0); return box;
  }
  // ---- Choosing a team
  teamPage() {
    const btns = BB.TEAMS.map(t => this.button(t.city + " " + t.name + ", home park " + t.park, () => {
      this.season = BB.newSeason(t.id, this.seasonLength, (Date.now() & 0x7fffffff) || 1); this.persist(); this.sounds.play("organ_short");
      this.homePage("Welcome to the " + t.city + " " + t.name + "! Your season starts now.");
    }));
    this.teamButtons = btns;
    this.page("team", "Choose your team", [this.label("Welcome to Sona Ballpark! Pick the team you want to play for. All eight teams and their players are made up."),
      this.choose("_Games in the season:", [[10, "10 games"], [20, "20 games"], [40, "40 games"], [81, "81 games, half a big-league season"]], this.seasonLength, v => { this.seasonLength = +v; })]
      .concat(btns, [this.season ? this.button("_Back", () => this.homePage()) : null]), btns[0], this.season ? () => this.homePage() : null);
    this.say("Welcome to Sona Ballpark! First, choose the team you want to play for. Use Tab to move and Enter to choose.", true);
  }
  // ---- Home
  homePage(note) {
    this.stopGame();
    if (!this.season) { this.teamPage(); return; }
    const s = this.season, me = s.teams[s.myTeam], rec = s.standings[s.myTeam], m = BB.todaysGame(s), over = BB.seasonOver(s);
    const opp = m ? s.teams[m.home === s.myTeam ? m.away : m.home] : null;
    const next = over ? "The season is over. Start a new season whenever you like." : "Game " + (s.played + 1) + " of " + s.schedule.length + ": " + (m.home === s.myTeam ? "the " + opp.city + " " + opp.name + " visit " + me.park + "." : "at the " + opp.city + " " + opp.name + ", " + opp.park + ".");
    const play = over ? null : this.button("_1. Play ball: you bat and pitch", () => this.beforeGame(() => this.startGame("play")), "Key 1");
    if (play) play.get_style_context().add_class("main");
    const items = [this.label(rec.w + " wins and " + rec.l + " losses. " + BB.dollars(s.money) + " for snacks.", "money", true), this.label(next, "", true), play,
      over ? null : this.button("_2. Manage this game: you run the team, the announcers call it", () => this.beforeGame(() => this.startGame("manage")), "Key 2"),
      over ? null : this.button("_8. Just bat: you bat, the computer pitches for your team", () => this.beforeGame(() => this.startGame("bat")), "Key 8"),
      over ? null : this.button("_9. Just pitch: you pitch, the computer bats for your team", () => this.beforeGame(() => this.startGame("pitch")), "Key 9"),
      this.button("_0. Batting cages: hit against a pitching machine, as long as you like", () => this.cagePage(), "Key 0"),
      this.button("_3. Standings", () => this.listPage("Standings", BB.standings(s).concat(["", BB.snackText(s)])), "Key 3"),
      this.button("_4. My team's stats", () => this.listPage("My team's stats", BB.teamStats(s, s.myTeam)), "Key 4"),
      this.button("_5. League leaders", () => this.listPage("League leaders", BB.leaders(s)), "Key 5"),
      this.button("_6. Settings", () => this.settingsPage(), "Key 6"),
      this.button("_7. Tutorial: learn to play in the batting cage, with your coach" + (s.tutorial ? "" : " (start here!)"), () => this.startTutorial(() => this.homePage()), "Key 7"),
      this.button("_Help", () => this.helpPage(), "F1"),
      this.button("Start a _new season", () => this.teamPage()), this.button("_Quit", () => this.quit())];
    this.page("home", BB.teamName(me), items, play || items[3], null);
    this.say((note ? note + " " : "") + BB.teamName(me) + ". " + rec.w + " wins, " + rec.l + " losses. " + next + (over ? "" : " Press 1 to play ball, or 2 to manage."), true);
  }
  listPage(title, lines, back) {
    const b = this.button("_Back", back || (() => this.homePage()));
    this.page("list", title, lines.map(l => this.label(l || " ", "", !!l)).concat([b]), b, back || (() => this.homePage()));
    this.say(title + ". " + lines.slice(0, 2).join(" ") + " Press Shift Tab to read on.", true);
  }
  // ---- The game
  startGame(mode) {
    this.speaker.stop(); this.booth.stop();
    this.game = BB.newGame(this.season, { mode, difficulty: this.S.difficulty, pace: this.S.pace, seed: (Date.now() & 0x7fffffff) || 1, machine: this.S.cage });
    this.gamePage();
    this.run(BB.gameStart(this.game));
    this.last = GLib.get_monotonic_time();
    if (!this.timer) this.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => this.tick());
  }
  gamePage() {
    const g = this.game;
    const da = new Gtk.DrawingArea({ height_request: 520, hexpand: true, can_focus: true });
    this.name(da, "The ballpark: the field, the bases and the scoreboard. Everything on it is also spoken. Space is the main action.");
    da.connect("draw", (_w, cr) => { if (this.game === g && this.S.pictures) BPD.field(cairoPen(cr), g, da.get_allocated_width(), da.get_allocated_height(), this.S.contrast); cr.$dispose(); return false; });
    const flow = new Gtk.FlowBox({ selection_mode: Gtk.SelectionMode.NONE, max_children_per_line: 6, min_children_per_line: 3, homogeneous: true });
    this.gameButtons = BB.gameButtons(g).map((def, i) => { const b = new Gtk.Button({ label: def.label }); b.get_child().set_line_wrap(true); b.connect("clicked", () => this.act(i)); this.name(b, def.label); flow.add(b); return b; });
    const row = new Gtk.Box({ spacing: 8, homogeneous: true });
    if (g.mode !== "cage") {
      row.pack_start(this.button("_Concession stand (C)", () => this.standPage(), "Key C"), true, true, 0);
      row.pack_start(this.button("Bo_x score (X)", () => this.listPage("Box score", BB.boxScore(this.game), () => this.backToGame()), "Key X"), true, true, 0);
    }
    row.pack_start(this.button(g.mode === "cage" ? "_Leave the cage (Escape)" : "_Leave the game (Escape)", () => this.leaveGame(), "Key Escape"), true, true, 0);
    this.page("game", g.mode === "cage" ? "The batting cages" : BB.teamName(g.away.team) + " at " + BB.teamName(g.home.team), [this.S.pictures ? da : null, flow, row], this.gameButtons[0], () => this.leaveGame());
    this.area = da; this.btnLabels = [];
  }
  backToGame() { this.gamePage(); this.last = GLib.get_monotonic_time(); if (!this.timer) this.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => this.tick()); this.say("Back to the game.", true); }
  act(i) { const def = BB.gameButtons(this.game)[i]; if (def) this.key(def.action); }
  key(action) {
    const cur = this.game || this.tut; if (!cur) return;
    let at;
    if (cur.flight && (action === "swing" || action === "power")) at = cur.t - cur.flight.t + this.sounds.pitchClock();
    this.run(this.game ? BB.gameKey(cur, action, at) : BB.tutorialKey(cur, action, at));
  }
  tick() {
    const g = this.game, x = this.tut; if (!g && !x) { this.timer = 0; return false; }
    const now = GLib.get_monotonic_time(), dt = Math.min(0.2, (now - this.last) / 1e6); this.last = now;
    // An error must never stop the game's clock: it is written to the log, and the game goes on.
    try { this.run(g ? BB.gameTick(g, dt * (this.fastForward || 1), this.booth.busy()) : BB.tutorialTick(x, dt, this.booth.busy())); }
    catch (e) { this.errors = (this.errors || 0) + 1; logError(e, "game tick"); if (this.errors > 50) { this.timer = 0; this.say("Sorry, something went wrong in the game. Your season is saved.", true); return false; } }
    return true;
  }
  // ---- The tutorial, offered before the first game
  beforeGame(go) {
    const s = this.season; if (s.tutorial || s.skippedTutorial) { go(); return; }
    const take = this.button("_Take the tutorial in the batting cage (about five minutes)", () => this.startTutorial(go)); take.get_style_context().add_class("main");
    this.page("offer", "Before your first game", [this.label("Your hitting coach can teach you every sound and key in the batting cage before you head into the stadium. You can take it again any time from the home screen.", "", true),
      take, this.button("_Skip it and go to the stadium", () => { s.skippedTutorial = true; this.persist(); go(); }), this.button("_Back", () => this.homePage())], take, () => this.homePage());
    this.say("Before your first game: would you like the tutorial in the batting cage? It teaches every sound and key. Take the tutorial, or skip it and go to the stadium.", true);
  }
  startTutorial(after) {
    this.speaker.stop(); this.booth.stop(); this.game = null;
    const x = BB.newTutorial(this.season); x.after = after; this.tut = x;
    const flow = new Gtk.FlowBox({ selection_mode: Gtk.SelectionMode.NONE, max_children_per_line: 4, min_children_per_line: 2, homogeneous: true });
    this.tutButtons = BB.tutorialButtons(x).map((def, i) => { const b = new Gtk.Button({ label: def.label }); b.get_child().set_line_wrap(true); b.connect("clicked", () => { const d = BB.tutorialButtons(x)[i]; if (d) this.key(d.action === "swing" && this.tutMain() ? this.tutMain() : d.action); }); this.name(b, def.label); flow.add(b); return b; });
    const leave = () => { this.stopGame(); this.tut = null; this.homePage(); };
    this.page("tutorial", "Tutorial in the batting cage", [this.label("Listen to your coach and press the key they ask for. R repeats. Escape leaves the tutorial.", "", true), flow, this.button("_Leave the tutorial (Escape)", leave)], this.tutButtons[0], leave);
    this.run(BB.tutorialStart(x));
    this.last = GLib.get_monotonic_time();
    if (!this.timer) this.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => this.tick());
  }
  // In the tutorial, Space means "swing", "go on", or "the meter", whichever the step needs.
  tutMain() { const x = this.tut, st = x && BB.TUTORIAL[x.step]; if (!st) return null; if (st.type === "pitch" && st.want === "meter") return "space"; if (st.type === "say" || st.type === "demo") return x.flight ? "swing" : "space"; return null; }
  run(evs) {
    this.evCount = (this.evCount || 0) + (evs ? evs.length : 0);
    for (const e of evs) {
      if (e.sound) this.sounds.play(e.sound, e.vol);
      if (e.pitch) this.sounds.pitch(e.pitch);
      if (e.meter !== undefined) this.sounds.meter(e.meter);
      if (e.crowd !== undefined) this.sounds.crowd(e.crowd);
      if (e.music) this.sounds.music(e.music);
      if (e.say) { if (e.who === "help") this.say(e.say, e.urgent); else this.booth.add(e.say, e.who); }
    }
    const x = this.tut;
    if (x && x.over && !x.shown) { x.shown = true; this.persist(); const wait = () => { if (this.tut !== x) return false; if (this.booth.busy()) return true; this.stopGame(); this.tut = null; x.after(); return false; }; GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, wait); }
    if (x && this.pageId === "tutorial") { BB.tutorialButtons(x).forEach((def, i) => { const b = this.tutButtons[i]; if (b && b.get_label() !== def.label) { b.set_label(def.label); this.name(b, def.label); } }); return; }
    const g = this.game; if (!g || this.pageId !== "game") return;
    BB.gameButtons(g).forEach((def, i) => { const b = this.gameButtons[i]; if (b && b.get_label() !== def.label) { b.set_label(def.label); this.name(b, def.label); } });
    if (this.area) this.area.queue_draw();
    if (g.over && !g.shown) { g.shown = true; this.persist(); GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => { if (this.game === g) { if (g.mode === "cage") this.cageFinal(); else this.finalPage(); } return false; }); }
  }
  stopGame() { if (this.timer) GLib.source_remove(this.timer); this.timer = 0; this.booth.stop(); this.sounds.crowd(0); }
  leaveGame() {
    const g = this.game;
    if (g && g.mode === "cage") { if (!g.over) this.run(BB.gameKey(g, "stop")); this.persist(); this.stopGame(); this.game = null; this.cagePage("You step out of the cage. " + (g.cageSummary ? g.cageSummary[0] : "")); return; }
    this.stopGame(); this.game = null; this.homePage(g && !g.over ? "You left the game. It will be played again next time." : undefined);
  }
  // ---- The batting cages: a pitching machine, and nothing counts
  cagePage(note) {
    this.stopGame(); this.game = null;
    const s = this.season, C = this.S.cage, team = s.teams[s.myTeam], rec = s.cage;
    const hitters = team.order.map(id => BB.findPlayer(team, id)).filter(Boolean);
    const go = this.button("_Step into the cage", () => this.startGame("cage")); go.get_style_context().add_class("main");
    this.cageGo = go;
    this.page("cages", "The batting cages", [this.label("A pitching machine throws to you. Nothing counts in your season, so swing away. Points: a home run 50, a line drive 25, a fly ball 10, a ground ball 5, a foul 2, and laying off a ball 5.", "", true),
      rec ? this.label("Your records: best round " + rec.bestPoints + " points, longest hit about " + rec.bestDistance + " feet, " + rec.homeRuns + " home runs in " + rec.sessions + (rec.sessions === 1 ? " round." : " rounds."), "money", true) : null,
      this.choose("_Pitches:", [["FB", "Fastballs only"], ["mix", "Every kind: fastballs, sliders, curveballs and changeups"]], C.type, v => { C.type = v; }),
      this.choose("Machine _speed:", [[55, "Slow: 55 miles an hour"], [70, "Medium: 70"], [85, "Fast: 85"], [95, "Big-league: 95"]], C.speed, v => { C.speed = +v; }),
      this.choose("_Round:", [[10, "10 pitches"], [25, "25 pitches"], [50, "50 pitches"], [0, "Until I step out"]], C.total, v => { C.total = +v; }),
      this.choose("_Batter:", [["", "Your best hitter at the top of the order"]].concat(hitters.map(p => [p.id, p.name + ", " + BB.POS_NAME[p.pos]])), C.batter, v => { C.batter = v; }),
      go, this.button("_Back", () => this.homePage())], go, () => this.homePage());
    this.say((note ? note + " " : "") + "The batting cages. Choose the pitches, the speed and how many, then step into the cage.", true);
  }
  cageFinal() {
    const g = this.game; if (this.timer) { GLib.source_remove(this.timer); this.timer = 0; }
    const again = this.button("_Another round", () => this.startGame("cage")); again.get_style_context().add_class("main");
    this.page("final", "The end of the round", (g.cageSummary || []).map(l => this.label(l, "", true)).concat([again, this.button("_Change the machine", () => this.cagePage()), this.button("_Home", () => this.homePage())]), again, () => this.cagePage());
  }
  finalPage() {
    const g = this.game, s = this.season;
    if (this.timer) { GLib.source_remove(this.timer); this.timer = 0; }
    const next = BB.seasonOver(s) ? null : this.button("_Next game: play ball", () => this.startGame("play"));
    if (next) next.get_style_context().add_class("main");
    this.page("final", "Final: " + BB.scoreText(g), [this.label(BB.dollars(s.money) + " for snacks.", "money", true), next, this.button("Next game: _manage it", () => this.startGame("manage")),
      BB.seasonOver(s) ? null : this.button("Next game: just _bat", () => this.startGame("bat")), BB.seasonOver(s) ? null : this.button("Next game: just _pitch", () => this.startGame("pitch")), this.button("_Home", () => this.homePage()),
      this.label("Box score", "title")].concat(BB.boxScore(g).map(l => this.label(l || " ", "", !!l))), next, () => this.homePage());
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 4000, () => { this.sounds.crowd(0); return false; });
  }
  // ---- The concession stand
  standPage(note) {
    if (this.timer) { GLib.source_remove(this.timer); this.timer = 0; }
    const s = this.season;
    const items = BB.STAND.map(it => this.button(it.short + ", " + BB.dollars(it.price), () => {
      const r = BB.buySnack(s, this.game, it.id); this.persist();
      if (r.ok) { this.sounds.play(r.sound); this.sounds.play("register", 0.5); }
      this.standPage(r.say);
    }));
    this.standButtons = items;
    const back = this.button("_Back to the game (Escape)", () => { if (this.game && !this.game.over) this.backToGame(); else this.homePage(); });
    this.page("stand", "Concession stand", [this.label("You have " + BB.dollars(s.money) + ".", "money", true)].concat(items, [back]), items[0], () => back.clicked());
    this.say((note ? note + " " : "Welcome to the concession stand! ") + "You have " + BB.dollars(s.money) + ". Hot dogs are 6 dollars, peanuts 4, soda 4. The game waits for you.", true);
  }
  // ---- Settings and help
  settingsPage() {
    const S = this.S;
    const first = this.choose("_How hard:", [["Easy", "Easy: a slower ball and a wider swing"], ["Normal", "Normal"], ["Pro", "Pro: close to real big-league speed"]], S.difficulty, v => { S.difficulty = v; });
    const piperNote = this.booth.piper ? null : this.label("The natural AI voices (Piper) are not installed, so your computer's voice calls the game. Run the Linux installer again to add them.", "", true);
    this.page("settings", "Settings", [first,
      this.choose("_Pace when you manage:", [["normal", "Every pitch called"], ["fast", "Faster: short calls"]], S.pace, v => { S.pace = v; }),
      this.check("_Announcers call the game", S.announcers, v => { S.announcers = v; }), piperNote,
      this.choose("Announcers' _voice:", [["piper", "AI voices (Piper), a different voice for each announcer"], ["reader", "Your screen reader's voice"], ["system", "The computer's voice"]], S.voiceKind, v => { S.voiceKind = v; S.piper = v === "piper"; this.booth.stop(); this.booth.add(v === "reader" ? "Your screen reader now calls the game." : v === "system" ? "The computer's voice now calls the game." : "The AI voices now call the game.", "pbp"); })]
      .concat(ROLES.map(r => this.choose(r.name + "'s voice:", PIPER_VOICES, S.voices[r.id], v => { S.voices[r.id] = v; this.booth.add("This is the " + r.name.toLowerCase() + ".", r.id); })),
        [this.choose("Announcers' _speed:", [[0.85, "Slow"], [1, "Normal"], [1.15, "Fast"], [1.3, "Very fast"]], S.callRate, v => { S.callRate = +v; }),
          this.check("Sound _effects", S.sounds, v => { S.sounds = v; }), this.choose("Sound v_olume:", [[50, "Quiet"], [70, "Medium"], [85, "Loud"], [100, "Loudest"]], S.volume, v => { S.volume = +v; this.sounds.play("glove"); }),
          this.check("_Crowd noise", S.crowd, v => { S.crowd = v; }), this.choose("Crowd vol_ume:", [[25, "Quiet"], [45, "Medium"], [65, "Loud"]], S.crowdVolume, v => { S.crowdVolume = +v; }),
          this.check("Ballpark _organ", S.music, v => { S.music = v; }),
          this.check("App voice reads _help and menus (turn off if your screen reader does)", S.speech, v => { S.speech = v; if (!v) this.speaker.stop(); }),
          this.check("Read _buttons aloud as I move", S.speakMenus, v => { S.speakMenus = v; }),
          this.check("Show the field _picture", S.pictures, v => { S.pictures = v; }), this.check("_Large text", S.large, v => { S.large = v; this.applyStyle(); }), this.check("High con_trast", S.contrast, v => { S.contrast = v; this.applyStyle(); }),
          this.button("_Back", () => this.homePage())]), first, () => this.homePage());
    this.say("Settings. Changes are saved by themselves.", true);
  }
  helpPage() {
    const back = this.game && !this.game.over ? () => this.backToGame() : () => this.homePage();
    const b = this.button("_Back", back);
    this.page("help", "Help", BB.HELP_TEXT.split("\n\n").map(t => this.label(t, "", true)).concat([this.label("Sounds: " + Object.keys(SK.GUIDE).map(k => SK.GUIDE[k]).join("; ") + ".", "", true), b]), b, back);
    this.say("Help. Press Shift Tab to read it, or Escape to go back.", true);
  }
  // ---- Keys
  onKey(ev) {
    const name = Gdk.keyval_name(ev.get_keyval()[1]) || "", S = this.S, shift = !!(ev.get_state()[1] & Gdk.ModifierType.SHIFT_MASK);
    if (name === "F1") { this.helpPage(); return true; }
    if (name === "F2") { S.speech = !S.speech; this.persist(); this.speaker.say(S.speech ? "App voice on." : "App voice off.", true, S.rate); return true; }
    if (name === "F3") { S.sounds = !S.sounds; this.persist(); this.say(S.sounds ? "Sounds on." : "Sounds off.", true); return true; }
    if (name === "F4") { S.crowd = !S.crowd; this.persist(); this.sounds.crowd(S.crowd ? 0.55 : 0); this.say(S.crowd ? "Crowd on." : "Crowd off.", true); return true; }
    if (name === "Escape") { if (this.back) this.back(); return true; }
    if (ev.get_state()[1] & (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.MOD1_MASK)) return false;
    const k = name.length === 1 ? name.toLowerCase() : name;
    const s = this.season;
    if (this.pageId === "home" && s) {
      const map = { "7": () => this.startTutorial(() => this.homePage()), "1": () => BB.todaysGame(s) && this.beforeGame(() => this.startGame("play")), "2": () => BB.todaysGame(s) && this.beforeGame(() => this.startGame("manage")), "3": () => this.listPage("Standings", BB.standings(s).concat(["", BB.snackText(s)])),
        "4": () => this.listPage("My team's stats", BB.teamStats(s, s.myTeam)), "5": () => this.listPage("League leaders", BB.leaders(s)), "6": () => this.settingsPage(),
        "8": () => BB.todaysGame(s) && this.beforeGame(() => this.startGame("bat")), "9": () => BB.todaysGame(s) && this.beforeGame(() => this.startGame("pitch")), "0": () => this.cagePage() };
      if (map[k]) { map[k](); return true; } return false;
    }
    if (this.pageId === "tutorial" && this.tut) {
      let t = null;
      if (k === "space" || k === "Return" || k === "KP_Enter") t = shift ? "power" : (this.tutMain() || "swing");
      else if (k === "Shift_L" || k === "Shift_R") t = "power";
      else if (/^[1-4]$/.test(k)) t = "pitch" + k;
      else if (/^(Up|Down|Left|Right)$/.test(k)) t = k.toLowerCase();
      else t = { t: "steal", b: "bunt", k: "take", w: "walk", p: "change", s: "situation", o: "count", c: "stand", x: "box", r: "repeat" }[k] || null;
      if (t) { this.key(t); return true; }
      return false;
    }
    const g = this.game; if (this.pageId !== "game" || !g) return false;
    const batting = BB.userBats(g), pitching = BB.userPitches(g);
    if (g.mode === "cage" && { f: 1, l: 1, q: 1 }[k]) { this.key({ f: "faster", l: "slower", q: "stop" }[k]); return true; }
    let a = null;
    if (k === "space" || k === "Return" || k === "KP_Enter") a = batting ? (shift ? "power" : "swing") : pitching ? "space" : "go";
    else if ((k === "Shift_L" || k === "Shift_R") && batting) a = "power";
    else if (pitching && /^[1-4]$/.test(k)) a = "pitch" + k;
    else if (pitching && /^KP_[1-9]$/.test(k)) a = "zone" + k.slice(3);
    else if (pitching && /^KP_(Up|Down|Left|Right|Home|End|Page_Up|Page_Down|Begin)$/.test(k)) a = "zone" + { KP_End: 1, KP_Down: 2, KP_Page_Down: 3, KP_Left: 4, KP_Begin: 5, KP_Right: 6, KP_Home: 7, KP_Up: 8, KP_Page_Up: 9 }[k];
    else if (pitching && /^(Up|Down|Left|Right)$/.test(k)) a = k.toLowerCase();
    else if (k === "c" && g.mode !== "cage") { this.standPage(); return true; }
    else if (k === "x" && g.mode !== "cage") { this.listPage("Box score", BB.boxScore(g), () => this.backToGame()); return true; }
    else a = { t: "steal", b: "bunt", k: "take", w: "walk", p: "change", s: "situation", o: "count", n: "pitchinfo" }[k] || null;
    if (a) { this.key(a); return true; }
    return false;
  }
  quit() { this.stopGame(); this.sounds.stopAll(); this.speaker.close(); this.persist(); this.win.destroy(); }
}

// A check for tests: a team, a game managed to the end, the stand, and every page.
async function selfTest(w) {
  const must = (ok, what) => { if (!ok) throw new Error(what); };
  const pause = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => { r(); return false; }));
  const shots = GLib.getenv("BP_SHOTS");
  const shot = async name => { if (!shots) return; await pause(300); while (Gtk.events_pending()) Gtk.main_iteration(); const gw = w.win.get_window(), pb = Gdk.pixbuf_get_from_window(gw, 0, 0, gw.get_width(), gw.get_height()); if (pb) pb.savev(GLib.build_filenamev([shots, name + ".png"]), "png", [], []); };
  w.teamPage(); w.teamButtons[0].clicked(); must(w.season && w.season.myTeam === "otters", "team");
  w.beforeGame(() => {}); must(w.pageId === "offer", "the tutorial is offered first");
  w.startTutorial(() => w.homePage());
  for (let i = 0; i < 20000 && w.tut && !w.tut.over; i++) {
    const x = w.tut, st = BB.TUTORIAL[x.step];
    if (x.flight && !x.flight.swung && (st.type === "bat" || st.type === "power") && x.flight.t >= x.flight.cross - 0.01) w.run(BB.tutorialKey(x, st.type === "power" ? "power" : "swing", x.t));
    if (x.phase === "wait") { if (st.type === "say" || st.type === "demo") w.key("space"); else if (st.type === "pitch" && st.want === "meter") { if (!x.meter) w.key("space"); } else if (st.type === "pitch" || st.type === "key") w.key(st.want); }
    if (x.meter && BB.meterPos(x) > 0.97) w.key("space");
    w.booth.stop(); w.run(BB.tutorialTick(x, 0.01, false)); if (i % 50 === 0) await pause(1);
  }
  must(w.season.tutorial === true, "tutorial finished"); for (let i = 0; i < 300 && w.pageId !== "home"; i++) { w.booth.stop(); await pause(100); } must(w.pageId === "home", "home after the tutorial " + w.pageId);
  await shot("l1-home");
  w.S.pace = "fast";
  const calls = parseInt(GLib.getenv("BP_SELFTEST_CALLS") || "0", 10);
  w.startGame("manage"); await pause(800); await shot("l2-game");
  w.standPage(); w.standButtons[0].clicked(); must(w.season.money === 34 && w.season.snacks.hotdog === 1, "hot dog bought");
  w.backToGame();
  if (calls) {
    // Real announcers: wait until this many lines were spoken, then move on.
    for (let i = 0; i < 2400 && w.booth.spoken < calls; i++) await pause(50);
    w.fastForward = 1;
  }
  w.booth.stop();
  const g = w.game; let n = 0;
  while (!g.over && n++ < 60000) w.run(BB.gameTick(g, 0.5, false));
  must(g.over, "the game ended"); await pause(1800); must(w.pageId === "final", "final page " + w.pageId); await shot("l3-final");
  // The batting cages, through the window's own buttons, and a game where you only bat.
  w.S.cage.total = 10; w.cagePage(); await shot("l4-cages"); w.cageGo.clicked(); must(w.game && w.game.mode === "cage", "in the cage");
  const cg = w.game;
  for (let i = 0; i < 30000 && !cg.over; i++) { if (cg.flight && !cg.flight.swung && cg.flight.inZone && cg.flight.t >= cg.flight.cross - 0.02) w.key("swing"); w.booth.stop(); w.run(BB.gameTick(cg, 0.02, false)); if (i % 200 === 0) await pause(1); }
  must(cg.over && cg.cage.pitches === 10, "a round of ten"); await pause(1800); must(w.pageId === "final", "the round's results: " + w.pageId); await shot("l5-cage-final");
  must(w.season.cage && w.season.cage.sessions === 1, "cage records saved");
  w.startGame("bat"); const bg = w.game; let asked = 0;
  for (let i = 0; i < 200000 && !bg.over; i++) { if (BB.userPitches(bg)) asked++; if (bg.flight && BB.userBats(bg) && !bg.flight.swung && bg.flight.inZone && bg.flight.t >= bg.flight.cross - 0.02) w.key("swing"); w.booth.stop(); w.run(BB.gameTick(bg, 0.05, false)); if (i % 500 === 0) await pause(1); }
  must(bg.over && asked === 0, "just bat: a whole game, and you never pitched");
  await pause(1800);
  w.S.voiceKind = "reader"; w.settingsPage(); w.listPage("Standings", BB.standings(w.season)); w.settingsPage(); w.helpPage(); w.homePage();
  must(GLib.file_test(SAVE, GLib.FileTest.EXISTS), "saved");
  for (let i = 0; i < 100 && !GLib.file_test(GLib.build_filenamev([SOUND_DIR, "register.wav"]), GLib.FileTest.EXISTS) && !SILENT; i++) await pause(100);
  print("SELFTEST OK played " + w.season.played + ", " + BB.standings(w.season)[0]);
  w.quit();
}
// A long test (BP_SOAK=seconds): a real game at normal speed with the real announcers, watching
// for the game stopping (nothing happening for 30 seconds) and for open files piling up.
async function soakTest(w, seconds) {
  const pause = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => { r(); return false; }));
  const fds = () => { try { const d = Gio.File.new_for_path("/proc/self/fd").enumerate_children("standard::name", 0, null); let n = 0; while (d.next_file(null)) n++; return n; } catch (e) { return -1; } };
  if (!w.season) w.season = BB.newSeason("otters", 20, 7); w.season.tutorial = true; w.S.pace = "normal"; w.startGame("manage");
  let lastEv = -1, still = 0, maxFd = 0, stalls = 0;
  for (let t = 0; t < seconds && w.game && !w.game.over; t += 5) {
    await pause(5000);
    const g = w.game; if (!g) break;
    const f = fds(); maxFd = Math.max(maxFd, f);
    if (w.evCount === lastEv) { still += 5; if (still === 30) { stalls++; print("SOAK STALL at " + t + " s: phase " + g.phase + ", announcers busy " + w.booth.busy() + ", timer " + (w.timer ? "on" : "off") + ", open files " + f); } } else still = 0;
    lastEv = w.evCount;
    if (t % 60 === 0) print("SOAK " + t + " s: inning " + g.inning + (g.top ? " top" : " bottom") + ", open files " + f + ", lines spoken " + w.booth.spoken);
  }
  print("SOAK DONE: most open files " + maxFd + ", stalls " + stalls + (w.game && w.game.over ? ", the game finished" : ""));
  w.quit();
}
const app = new Gtk.Application({ application_id: APP_ID, flags: Gio.ApplicationFlags.FLAGS_NONE });
let main = null;
app.connect("activate", () => {
  if (main) { main.win.present(); return; }
  main = new Win(app);
  if (GLib.getenv("BP_SOAK")) GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => { soakTest(main, parseInt(GLib.getenv("BP_SOAK"), 10)).catch(e => { print("SOAK FAILED " + e + "\n" + e.stack); main.quit(); }); return false; });
  if (GLib.getenv("BP_SELFTEST")) GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => { selfTest(main).catch(e => { print("SELFTEST FAILED " + e + "\n" + e.stack); main.quit(); }); return false; });
});
app.run([System.programInvocationName].concat(ARGV));
