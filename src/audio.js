// Tiny synthesized sound kit (no audio files needed).
export class Sound {
  constructor() { this.ctx = null; this.muted = false; }

  init() {
    this.unlockSession();
    if (this.ctx) { if (this.ctx.state !== 'running') { this.ctx.resume().catch(() => {}); this.kick(); } return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.kick();
    // Only make sound while this tab is showing: go quiet on another tab / app / locked screen, come back on return
    const onVis = () => (document.hidden ? this.sleep() : this.wake());
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', () => this.sleep());
    window.addEventListener('pageshow', onVis);
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.noise = this.makeNoise();
    this.samples = {};
    this.crowd();
    this.loadSamples();
    // warm up the speech voices list (some browsers load it lazily)
    if ('speechSynthesis' in window) { try { window.speechSynthesis.getVoices(); window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices(); } catch { /* ignore */ } }
  }

  sleep() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
    if (this.silentEl) { try { this.silentEl.pause(); } catch { /* ignore */ } }
    if ('speechSynthesis' in window) { try { window.speechSynthesis.pause(); } catch { /* ignore */ } }
  }

  wake() {
    if (document.hidden) return;
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    if (this.silentEl) { const p = this.silentEl.play(); if (p && p.catch) p.catch(() => {}); }
    if ('speechSynthesis' in window) { try { window.speechSynthesis.resume(); } catch { /* ignore */ } }
  }

  // Older iPads only start web sound once a sound is actually started inside a tap, so play one silent sample
  kick() {
    try {
      const b = this.ctx.createBuffer(1, 1, 22050);
      const src = this.ctx.createBufferSource(); src.buffer = b; src.connect(this.ctx.destination); src.start(0);
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    } catch { /* ignore */ }
  }

  // On iPhone/iPad, web sounds obey the Silent switch / Silent Mode, so the game was mute in Safari even with
  // Sound on in Settings. Asking for "playback" audio (like a video does) makes it play regardless.
  // Newer Safari has navigator.audioSession for this; older Safari switches over once a real <audio> element plays.
  unlockSession() {
    try {
      if (navigator.audioSession) { navigator.audioSession.type = 'playback'; return; }
    } catch { /* not supported */ }
    if (this.silentEl) return;
    try {
      const el = document.createElement('audio');
      el.src = silentWavUrl(); el.loop = true; el.setAttribute('playsinline', ''); el.preload = 'auto';
      const p = el.play();
      if (p && p.catch) p.catch(() => { this.silentEl = null; });
      this.silentEl = el;
    } catch { /* ignore */ }
  }

  // Optional recorded clips. Drop files with these names in assets/audio/ and they replace the built-in sounds.
  async loadSamples() {
    const names = ['ump-strike1', 'ump-strike2', 'ump-strike3', 'crowd-loop', 'crowd-cheer', 'mitt-pop'];
    await Promise.all(names.map(async (n) => {
      try {
        const res = await fetch(`assets/audio/${n}.mp3`);
        if (!res.ok) return;
        const buf = await this.ctx.decodeAudioData(await res.arrayBuffer());
        this.samples[n] = buf;
        if (n === 'crowd-loop') this.startCrowdLoop();
      } catch { /* clip not provided: keep the built-in sound */ }
    }));
  }

  play(name, vol = 1, delay = 0) {
    const buf = this.samples && this.samples[name];
    if (!buf || !this.ctx) return false;
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(g); g.connect(this.master); src.start(this.ctx.currentTime + delay);
    return true;
  }

  startCrowdLoop() {
    if (this.crowdLoop) return;
    const src = this.ctx.createBufferSource(); src.buffer = this.samples['crowd-loop']; src.loop = true;
    const g = this.ctx.createGain(); g.gain.value = 0.9;
    src.connect(g); g.connect(this.master); src.start();
    this.crowdLoop = src;
    if (this.crowdGain) this.crowdGain.gain.value = 0; // retire the synthesized murmur
  }

  // Strike-three call for out 1, 2 or 3: a recorded clip if present, else the device's voice
  umpCall(i, text, opts) {
    if (this.muted) return false;
    if (this.play(`ump-strike${i + 1}`, 1)) return true;
    return this.ump(text, opts);
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  makeNoise() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    return buf;
  }

  crowd() {
    const src = this.ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 520; lp.Q.value = 0.6;
    const g = this.ctx.createGain(); g.gain.value = 0.07;
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.13;
    const lfoG = this.ctx.createGain(); lfoG.gain.value = 0.025;
    lfo.connect(lfoG); lfoG.connect(g.gain);
    src.connect(lp); lp.connect(g); g.connect(this.master);
    src.start(); lfo.start();
    this.crowdGain = g;
  }

  // delay lets the umpire's call land before the crowd reacts
  swell(amount = 0.25, dur = 1.6, delay = 0) {
    if (!this.ctx) return;
    if (this.play('crowd-cheer', Math.min(0.6, amount * 1.4), delay)) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noise;
    const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(amount, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp); bp.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.1);
  }

  pop() {
    if (!this.ctx) return;
    if (this.play('mitt-pop', 0.9)) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noise;
    const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 1.2;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(1.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(bp); bp.connect(g); g.connect(this.master); src.start(t); src.stop(t + 0.12);
    const o = this.ctx.createOscillator(); o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.1);
    const og = this.ctx.createGain(); og.gain.setValueAtTime(0.7, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(og); og.connect(this.master); o.start(t); o.stop(t + 0.14);
  }

  tone(freqs, type = 'sine', dur = 0.14, vol = 0.18) {
    if (!this.ctx) return;
    let t = this.ctx.currentTime;
    for (const f of freqs) {
      const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f;
      const g = this.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
      t += dur * 0.7;
    }
  }

  // Umpire's voice using the device's built-in speech. Quietly does nothing if speech isn't available.
  ump(text, { rate = 0.95, pitch = 0.7 } = {}) {
    if (this.muted || !('speechSynthesis' in window)) return false;
    try {
      const synth = window.speechSynthesis;
      // note: no synth.cancel() here; on iPhone/iPad Safari, cancel() right before speak() drops the new line
      const u = new SpeechSynthesisUtterance(text);
      u.onerror = () => this.good();
      const voices = synth.getVoices();
      const pick = voices.find((v) => /en[-_]US/i.test(v.lang) && /(male|daniel|fred|alex|aaron|arthur|gordon|tom|reed|rocko)/i.test(v.name))
        || voices.find((v) => /en[-_]US/i.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang));
      if (pick) u.voice = pick;
      u.rate = rate; u.pitch = pitch; u.volume = 1;
      synth.speak(u);
      return true;
    } catch { return false; }
  }

  // iPhone/iPad only allow speech after it has been started once from a tap.
  // Called from the Play button so the umpire can speak later in the game.
  unlockVoice() {
    if (this.voiceReady || !('speechSynthesis' in window)) return;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      window.speechSynthesis.speak(u);
      this.voiceReady = true;
    } catch { /* speech not available */ }
  }

  good() { this.tone([660, 990], 'triangle', 0.12, 0.16); }
  bad() { this.tone([220, 165], 'sawtooth', 0.16, 0.07); }
  tick() { this.tone([1200], 'square', 0.03, 0.03); }
}

// A half-second of silence as a WAV file, built in memory (used only by unlockSession on older iPads)
let silentUrl = null;
function silentWavUrl() {
  if (silentUrl) return silentUrl;
  const rate = 8000, n = rate / 2, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
  const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  silentUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  return silentUrl;
}
