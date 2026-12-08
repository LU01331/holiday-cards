/**
 * Web Audio Polyphonic Music Box ("Silent Night 平安夜") + Crystalline Interactive SFX
 * Supports optional custom MP3 override via CARD_CONFIG.audio.customBgmUrl with automatic fallback.
 */
(function () {
  'use strict';

  const NOTE_FREQ = {
    G2: 98.0,
    A2: 110.0,
    B2: 123.47,
    C3: 130.81,
    D3: 146.83,
    E3: 164.81,
    F3: 174.61,
    G3: 196.0,
    A3: 220.0,
    B3: 246.94,
    C4: 261.63,
    D4: 293.66,
    E4: 329.63,
    F4: 349.23,
    G4: 392.0,
    A4: 440.0,
    B4: 493.88,
    C5: 523.25,
    D5: 587.33,
    E5: 659.25,
    F5: 698.46,
    G5: 783.99,
    A5: 880.0,
    B5: 987.77,
    C6: 1046.5,
    D6: 1174.66,
    E6: 1318.51,
    G6: 1567.98,
  };

  // Full 24-bar Silent Night (C Major, 3/4 time = 72 beats)
  // Melody events: [startBeat, note, durationBeats, velocity]
  const MELODY_EVENTS = [
    // Bars 1-2: Silent night (G4. A4 G4 | E4---)
    [0.0, 'G4', 1.5, 0.85],
    [1.5, 'A4', 0.5, 0.72],
    [2.0, 'G4', 1.0, 0.78],
    [3.0, 'E4', 3.0, 0.82],
    // Bars 3-4: Holy night (G4. A4 G4 | E4---)
    [6.0, 'G4', 1.5, 0.86],
    [7.5, 'A4', 0.5, 0.74],
    [8.0, 'G4', 1.0, 0.78],
    [9.0, 'E4', 3.0, 0.82],
    // Bars 5-6: All is calm (D5-- D5 | B4---)
    [12.0, 'D5', 2.0, 0.90],
    [14.0, 'D5', 1.0, 0.80],
    [15.0, 'B4', 3.0, 0.86],
    // Bars 7-8: All is bright (C5-- C5 | G4---)
    [18.0, 'C5', 2.0, 0.88],
    [20.0, 'C5', 1.0, 0.78],
    [21.0, 'G4', 3.0, 0.82],
    // Bars 9-10: Round yon virgin (A4-- A4 | C5. B4 A4)
    [24.0, 'A4', 2.0, 0.86],
    [26.0, 'A4', 1.0, 0.76],
    [27.0, 'C5', 1.5, 0.88],
    [28.5, 'B4', 0.5, 0.74],
    [29.0, 'A4', 1.0, 0.80],
    // Bars 11-12: Mother and child (G4. A4 G4 | E4---)
    [30.0, 'G4', 1.5, 0.84],
    [31.5, 'A4', 0.5, 0.72],
    [32.0, 'G4', 1.0, 0.78],
    [33.0, 'E4', 3.0, 0.82],
    // Bars 13-14: Holy infant (A4-- A4 | C5. B4 A4)
    [36.0, 'A4', 2.0, 0.88],
    [38.0, 'A4', 1.0, 0.78],
    [39.0, 'C5', 1.5, 0.90],
    [40.5, 'B4', 0.5, 0.75],
    [41.0, 'A4', 1.0, 0.80],
    // Bars 15-16: So tender and mild (G4. A4 G4 | E4---)
    [42.0, 'G4', 1.5, 0.84],
    [43.5, 'A4', 0.5, 0.72],
    [44.0, 'G4', 1.0, 0.78],
    [45.0, 'E4', 3.0, 0.82],
    // Bars 17-18: Sleep in heavenly peace (D5-- D5 | F5. D5 B4)
    [48.0, 'D5', 2.0, 0.92],
    [50.0, 'D5', 1.0, 0.82],
    [51.0, 'F5', 1.5, 0.95],
    [52.5, 'D5', 0.5, 0.80],
    [53.0, 'B4', 1.0, 0.84],
    // Bars 19-20: Peace (C5--- | E5---)
    [54.0, 'C5', 3.0, 0.90],
    [57.0, 'E5', 3.0, 0.92],
    // Bars 21-22: Sleep in heavenly (C5 G4 E4 | G4. F4 D4)
    [60.0, 'C5', 1.0, 0.84],
    [61.0, 'G4', 1.0, 0.78],
    [62.0, 'E4', 1.0, 0.76],
    [63.0, 'G4', 1.5, 0.84],
    [64.5, 'F4', 0.5, 0.72],
    [65.0, 'D4', 1.0, 0.78],
    // Bars 23-24: Peace (C4--- | gentle shimmer turn-around)
    [66.0, 'C4', 4.5, 0.84],
    [69.0, 'G4', 1.0, 0.42],
    [70.0, 'C5', 1.0, 0.45],
    [71.0, 'E5', 1.0, 0.40],
  ];

  // 24 bars of gentle 3/4 waltz harmony & bass arpeggio (per bar: [barIndex, bass, mid, top, padNotes])
  const BAR_HARMONIES = [
    ['C3', 'G3', 'E4', ['C3', 'G3', 'E4']],
    ['C3', 'G3', 'C4', null],
    ['C3', 'G3', 'E4', ['C3', 'G3', 'E4']],
    ['C3', 'G3', 'C4', null],
    ['G2', 'D3', 'B3', ['G2', 'D3', 'B3']],
    ['G2', 'F3', 'B3', null],
    ['C3', 'G3', 'E4', ['C3', 'G3', 'E4']],
    ['C3', 'G3', 'C4', null],
    ['F2', 'C3', 'A3', ['F3', 'A3', 'C4']],
    ['F2', 'C3', 'A3', null],
    ['C3', 'G3', 'E4', ['C3', 'G3', 'E4']],
    ['C3', 'G3', 'C4', null],
    ['F2', 'C3', 'A3', ['F3', 'A3', 'C4']],
    ['F2', 'C3', 'A3', null],
    ['C3', 'G3', 'E4', ['C3', 'G3', 'E4']],
    ['C3', 'G3', 'C4', null],
    ['G2', 'D3', 'B3', ['G2', 'D3', 'F3']],
    ['G2', 'F3', 'B3', null],
    ['C3', 'G3', 'E4', ['C3', 'G3', 'E4']],
    ['A2', 'E3', 'C4', ['A2', 'E3', 'C4']],
    ['C3', 'G3', 'E4', ['C3', 'G3', 'E4']],
    ['G2', 'D3', 'B3', ['G2', 'D3', 'F3']],
    ['C3', 'G3', 'E4', ['C3', 'G3', 'E4']],
    ['C3', 'G3', 'D4', null],
  ];

  // Build unified sorted event list for the 72-beat loop
  function buildLoopEvents() {
    const events = [];
    for (const [beat, note, dur, vel] of MELODY_EVENTS) {
      events.push({ beat, type: 'melody', note, dur, vel });
    }
    for (let bar = 0; bar < BAR_HARMONIES.length; bar++) {
      const [n1, n2, n3, pad] = BAR_HARMONIES[bar];
      const baseBeat = bar * 3;
      events.push({ beat: baseBeat, type: 'arp', note: n1, dur: 2.2, vel: 0.42 });
      events.push({ beat: baseBeat + 1, type: 'arp', note: n2, dur: 1.8, vel: 0.34 });
      events.push({ beat: baseBeat + 2, type: 'arp', note: n3, dur: 1.8, vel: 0.32 });
      if (pad) {
        events.push({ beat: baseBeat, type: 'pad', notes: pad, dur: 5.8, vel: 0.16 });
      }
    }
    events.sort((a, b) => a.beat - b.beat);
    return events;
  }

  class CardAudio {
    constructor(audioConfig) {
      this.config = Object.assign(
        { enabledByDefault: true, customBgmUrl: '', volume: 0.55 },
        audioConfig || {}
      );
      this.ctx = null;
      this.masterGain = null;
      this.sfxGain = null;
      this.bgmGain = null;
      this.delaySend = null;

      this.muted = !this.config.enabledByDefault;
      this.started = false;
      this.usingCustomMp3 = false;
      this.htmlAudio = null;

      this.bpm = 82;
      this.secPerBeat = 60 / this.bpm;
      this.loopBeats = 72;
      this.events = buildLoopEvents();
      this.eventCursor = 0;
      this.loopOriginTime = 0;
      this.schedulerId = null;

      this._onVisibilityChange = this._handleVisibilityChange.bind(this);
      document.addEventListener('visibilitychange', this._onVisibilityChange);
    }

    _ensureContext() {
      if (this.ctx) return true;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0.0001 : this.config.volume;
      this.masterGain.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.85;
      this.bgmGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.95;
      this.sfxGain.connect(this.masterGain);

      // Warm stereo-like feedback delay for music box shimmer
      const delayL = this.ctx.createDelay(1.0);
      delayL.delayTime.value = 0.34;
      const delayR = this.ctx.createDelay(1.0);
      delayR.delayTime.value = 0.49;

      const fbL = this.ctx.createGain();
      fbL.gain.value = 0.28;
      const fbR = this.ctx.createGain();
      fbR.gain.value = 0.25;

      const wetFilter = this.ctx.createBiquadFilter();
      wetFilter.type = 'lowpass';
      wetFilter.frequency.value = 2600;

      const wetGain = this.ctx.createGain();
      wetGain.gain.value = 0.32;

      this.delaySend = this.ctx.createGain();
      this.delaySend.gain.value = 0.55;

      this.delaySend.connect(delayL);
      this.delaySend.connect(delayR);
      delayL.connect(fbL);
      fbL.connect(delayR);
      delayR.connect(fbR);
      fbR.connect(delayL);

      delayL.connect(wetFilter);
      delayR.connect(wetFilter);
      wetFilter.connect(wetGain);
      wetGain.connect(this.masterGain);

      return true;
    }

    unlockAndStart() {
      if (!this._ensureContext()) return;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.started) return;
      this.started = true;

      const customUrl = (this.config.customBgmUrl || '').trim();
      if (customUrl) {
        this._startCustomMp3(customUrl);
      } else {
        this._startMusicBox();
      }
    }

    _startCustomMp3(url) {
      try {
        const audio = new Audio();
        audio.src = url;
        audio.loop = true;
        audio.volume = this.muted ? 0 : this.config.volume;
        this.htmlAudio = audio;
        this.usingCustomMp3 = true;

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            this.usingCustomMp3 = false;
            this.htmlAudio = null;
            this._startMusicBox();
          });
        }
        audio.addEventListener(
          'error',
          () => {
            if (this.usingCustomMp3) {
              this.usingCustomMp3 = false;
              this.htmlAudio = null;
              this._startMusicBox();
            }
          },
          { once: true }
        );
      } catch (_err) {
        this.usingCustomMp3 = false;
        this._startMusicBox();
      }
    }

    _startMusicBox() {
      if (!this.ctx || this.schedulerId) return;
      this.loopOriginTime = this.ctx.currentTime + 0.65;
      this.eventCursor = 0;

      const lookAheadSec = 0.22;
      this.schedulerId = window.setInterval(() => {
        if (!this.ctx || this.ctx.state !== 'running' || this.muted || this.usingCustomMp3) {
          return;
        }
        const now = this.ctx.currentTime;
        const horizon = now + lookAheadSec;

        while (true) {
          const ev = this.events[this.eventCursor];
          const scheduledTime = this.loopOriginTime + ev.beat * this.secPerBeat;
          if (scheduledTime > horizon) break;

          if (scheduledTime >= now - 0.08) {
            if (ev.type === 'melody') {
              this._triggerMusicBoxNote(NOTE_FREQ[ev.note], scheduledTime, ev.dur * this.secPerBeat, ev.vel * 0.22, true);
            } else if (ev.type === 'arp') {
              this._triggerMusicBoxNote(NOTE_FREQ[ev.note], scheduledTime, ev.dur * this.secPerBeat, ev.vel * 0.16, false);
            } else if (ev.type === 'pad') {
              this._triggerWarmPad(ev.notes, scheduledTime, ev.dur * this.secPerBeat, ev.vel * 0.13);
            }
          }

          this.eventCursor += 1;
          if (this.eventCursor >= this.events.length) {
            this.eventCursor = 0;
            this.loopOriginTime += this.loopBeats * this.secPerBeat;
          }
        }
      }, 80);
    }

    _triggerMusicBoxNote(freq, startTime, duration, peakGain, isMelody) {
      if (!freq || !this.ctx) return;
      const ctx = this.ctx;
      const noteGain = ctx.createGain();
      const tail = Math.min(Math.max(duration * 1.15, 1.1), 3.0);

      noteGain.gain.setValueAtTime(0.0001, startTime);
      noteGain.gain.linearRampToValueAtTime(peakGain, startTime + 0.012);
      noteGain.gain.exponentialRampToValueAtTime(peakGain * 0.28, startTime + 0.35);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, startTime + tail);

      // Fundamental warm celesta sine
      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, startTime);

      // Gentle 2nd harmonic
      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq * 2, startTime);
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(isMelody ? 0.16 : 0.08, startTime);
      g2.gain.exponentialRampToValueAtTime(0.001, startTime + 0.45);

      // Delicate mechanical music-box tine click (short high overtone)
      const osc3 = ctx.createOscillator();
      osc3.type = 'sine';
      osc3.frequency.setValueAtTime(freq * 5.4, startTime);
      const g3 = ctx.createGain();
      g3.gain.setValueAtTime(isMelody ? 0.075 : 0.03, startTime);
      g3.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.055);

      osc1.connect(noteGain);
      osc2.connect(g2);
      g2.connect(noteGain);
      osc3.connect(g3);
      g3.connect(noteGain);

      noteGain.connect(this.bgmGain);
      noteGain.connect(this.delaySend);

      osc1.start(startTime);
      osc2.start(startTime);
      osc3.start(startTime);
      osc1.stop(startTime + tail + 0.04);
      osc2.stop(startTime + 0.5);
      osc3.stop(startTime + 0.08);
    }

    _triggerWarmPad(noteNames, startTime, duration, peakGain) {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 620;

      const padGain = ctx.createGain();
      padGain.gain.setValueAtTime(0.0001, startTime);
      padGain.gain.linearRampToValueAtTime(peakGain, startTime + 0.9);
      padGain.gain.setValueAtTime(peakGain * 0.85, startTime + Math.max(1.0, duration - 1.2));
      padGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + 0.3);

      filter.connect(padGain);
      padGain.connect(this.bgmGain);

      for (const name of noteNames) {
        const freq = NOTE_FREQ[name];
        if (!freq) continue;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startTime);
        osc.connect(filter);
        osc.start(startTime);
        osc.stop(startTime + duration + 0.35);
      }
    }

    _playChimeBell(freq, startTime, decay, gainVal) {
      if (!this.ctx || this.muted || !freq) return;
      const ctx = this.ctx;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, startTime);
      g.gain.linearRampToValueAtTime(gainVal, startTime + 0.009);
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + decay);

      const o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq, startTime);

      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq * 2.98, startTime);
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.22, startTime);
      g2.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(0.28, decay * 0.4));

      o1.connect(g);
      o2.connect(g2);
      g2.connect(g);
      g.connect(this.sfxGain);
      g.connect(this.delaySend);

      o1.start(startTime);
      o2.start(startTime);
      o1.stop(startTime + decay + 0.04);
      o2.stop(startTime + 0.35);
    }

    playConverge() {
      if (!this._ensureContext() || this.muted) return;
      const t = this.ctx.currentTime + 0.05;
      const notes = ['C5', 'E5', 'G5', 'B5', 'C6', 'E6', 'G6'];
      notes.forEach((n, idx) => {
        this._playChimeBell(NOTE_FREQ[n], t + idx * 0.14, 1.8, 0.12 + idx * 0.01);
      });
    }

    playOrnament(index) {
      if (!this._ensureContext() || this.muted) return;
      const t = this.ctx.currentTime + 0.01;
      const triads = [
        ['C5', 'G5', 'E6'],
        ['D5', 'A5', 'E6'],
        ['E5', 'B5', 'G6'],
        ['F5', 'C6', 'G6'],
        ['G5', 'D6', 'G6'],
      ];
      const chord = triads[index % triads.length];
      chord.forEach((n, i) => {
        this._playChimeBell(NOTE_FREQ[n], t + i * 0.085, 1.65, 0.14 - i * 0.015);
      });
    }

    playAllLit() {
      if (!this._ensureContext() || this.muted) return;
      const t = this.ctx.currentTime + 0.04;
      const cascade = ['C5', 'E5', 'G5', 'B5', 'D6', 'E6', 'G6', 'C6'];
      cascade.forEach((n, i) => {
        this._playChimeBell(NOTE_FREQ[n], t + i * 0.095, 2.5, 0.16);
      });
    }

    playFirework() {
      if (!this._ensureContext() || this.muted) return;
      const ctx = this.ctx;
      const t = ctx.currentTime + 0.01;
      // Soft filtered shimmer burst
      const bufSize = Math.floor(ctx.sampleRate * 0.35);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.09));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2200, t);
      filter.frequency.exponentialRampToValueAtTime(5200, t + 0.25);
      filter.Q.value = 1.6;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.06, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);

      noise.connect(filter);
      filter.connect(ng);
      ng.connect(this.sfxGain);
      noise.start(t);

      // Twinkling sparkle bells
      const sparks = ['G5', 'C6', 'E6', 'G6'];
      sparks.forEach((n, i) => {
        this._playChimeBell(NOTE_FREQ[n], t + 0.06 + i * 0.055, 1.1, 0.085);
      });
    }

    playLetterOpen() {
      if (!this._ensureContext() || this.muted) return;
      const t = this.ctx.currentTime + 0.01;
      ['C5', 'E5', 'G5', 'C6'].forEach((n, i) => {
        this._playChimeBell(NOTE_FREQ[n], t + i * 0.07, 1.5, 0.10);
      });
    }

    toggleMute() {
      this._ensureContext();
      this.muted = !this.muted;
      const targetVol = this.muted ? 0.0001 : this.config.volume;

      if (this.masterGain && this.ctx) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(targetVol, now, 0.08);
      }

      if (this.htmlAudio) {
        this.htmlAudio.volume = this.muted ? 0 : this.config.volume;
        if (!this.muted && this.htmlAudio.paused) {
          this.htmlAudio.play().catch(() => {});
        }
      }

      if (!this.muted && this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        // Resync scheduler origin cleanly so no burst of missed notes plays
        if (!this.usingCustomMp3) {
          this.loopOriginTime = this.ctx.currentTime + 0.15 - this.events[this.eventCursor].beat * this.secPerBeat;
        }
      }

      return this.muted;
    }

    isMuted() {
      return this.muted;
    }

    _handleVisibilityChange() {
      if (!this.started) return;
      if (document.hidden) {
        if (this.ctx && this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
        if (this.htmlAudio && !this.htmlAudio.paused) {
          this.htmlAudio.pause();
        }
      } else if (!this.muted) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
          if (!this.usingCustomMp3) {
            this.loopOriginTime = this.ctx.currentTime + 0.15 - this.events[this.eventCursor].beat * this.secPerBeat;
          }
        }
        if (this.htmlAudio && this.htmlAudio.paused) {
          this.htmlAudio.play().catch(() => {});
        }
      }
    }
  }

  window.CardAudio = CardAudio;
})();
