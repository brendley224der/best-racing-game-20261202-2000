// Small WebAudio sounds, all synthesized — no audio files. Everything is guarded: the
// context starts only after a user gesture, and silence is fine when it cannot start.
export function createAudio() {
  let ctx = null;
  let engine = null;
  let engineGain = null;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engine = ctx.createOscillator();
      engine.type = 'sawtooth';
      engine.frequency.value = 55;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 620;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engine.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engine.start();
      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  function beep(freq, seconds, when = 0, volume = 0.16) {
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = ctx.currentTime + when;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(volume, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + seconds + 0.05);
    } catch {
      // Sound is garnish; a failure never breaks the race.
    }
  }

  return {
    /** Call from any user gesture so the engine can start. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    engine(speedRatio) {
      if (!ctx || !engine) return;
      try {
        engine.frequency.value = 55 + speedRatio * 165;
        engineGain.gain.value = 0.028 + speedRatio * 0.03;
      } catch {
        // Ignore.
      }
    },
    engineOff() {
      if (engineGain) engineGain.gain.value = 0;
    },
    countBeep() {
      beep(880, 0.12);
    },
    goBeep() {
      beep(1318, 0.3, 0, 0.2);
    },
    lapChime() {
      beep(1046, 0.12);
      beep(1318, 0.18, 0.1);
    },
    finishFanfare() {
      [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.22, i * 0.13, 0.18));
    },
  };
}
