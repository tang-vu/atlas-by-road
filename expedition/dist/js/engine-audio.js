// Harmonic number and relative amplitude for one four-stroke cycle (two turns).
// The V8 has eight firing events per cycle. The aircraft and marine engines
// use four, with different exhaust harmonics and moving-air or spray layers.
const exhaust = {
  car: [[1, .08], [2, .18], [4, .52], [6, .19], [8, 1], [12, .36], [16, .66], [20, .20], [24, .31], [32, .16], [40, .09]],
  boat: [[1, .23], [2, .31], [3, .15], [4, 1], [6, .17], [8, .31], [12, .21], [16, .08]],
  plane: [[1, .27], [2, .47], [3, .14], [4, 1], [6, .39], [8, .57], [12, .30], [16, .22], [20, .11]],
};

function buildVoices(context, mode) {
  const car = mode === "car", plane = mode === "plane";
  const master = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);

  const motor = context.createOscillator();
  const real = new Float32Array(41), imag = new Float32Array(41);
  for (const [harmonic, amplitude] of exhaust[mode]) imag[harmonic] = amplitude;
  motor.setPeriodicWave(context.createPeriodicWave(real, imag));
  const exhaustFilter = context.createBiquadFilter(), motorLevel = context.createGain();
  exhaustFilter.type = "lowpass";
  exhaustFilter.Q.value = 0.68;
  motor.connect(exhaustFilter).connect(motorLevel).connect(master);

  // A separate tone supplies the gearbox whine, submerged prop or propeller beat.
  const rotor = context.createOscillator(), rotorLevel = context.createGain();
  rotor.type = plane ? "triangle" : "sine";
  rotor.connect(rotorLevel).connect(master);

  const noise = context.createBufferSource();
  const buffer = context.createBuffer(1, 48000, 24000), samples = buffer.getChannelData(0);
  let random = 8317;
  for (let i = 0; i < samples.length; i++) {
    random = (Math.imul(1664525, random) + 1013904223) >>> 0;
    samples[i] = random / 2147483648 - 1;
  }
  noise.buffer = buffer;
  noise.loop = true;
  const noiseFilter = context.createBiquadFilter(), airLevel = context.createGain();
  noiseFilter.type = "bandpass";
  noiseFilter.Q.value = car ? 0.52 : plane ? 0.42 : 0.67;
  noise.connect(noiseFilter).connect(airLevel).connect(master);

  // Propeller blade passage modulates the air rush. Slow irregular water crests
  // modulate the spray heard behind the stern.
  const pulse = context.createOscillator(), pulseDepth = context.createGain();
  pulse.type = "sine";
  pulse.connect(pulseDepth).connect(airLevel.gain);
  let previousGear = 0, shiftUntil = 0, nextUpdate = 0;
  function update(speed, maxSpeed, throttle, cockpit, force = false) {
    const now = context.currentTime;
    if (!force && now < nextUpdate) return;
    nextUpdate = now + 1 / 30;
    const ratio = Math.min(1, Math.max(0, speed / maxSpeed));
    const set = (param, value, lag = 0.08) => param.setTargetAtTime(value, now, lag);
    let rpm, rotorHz, volume, cutoff, noiseHz, noiseGain, pulseHz, depth;
    if (car) {
      // Use the speed and automatic-shift schedule shown by the dashboard.
      const kmh = Math.round(speed * 3.6);
      const gear = Math.min(7, 1 + Math.floor(kmh / 35));
      if (previousGear && gear > previousGear) shiftUntil = now + 0.14;
      previousGear = gear;
      rpm = Math.min(9000, 900 + (kmh / gear) * 144);
      rotorHz = rpm / 60 * 3;
      volume = (0.25 + 0.47 * throttle + 0.1 * ratio) * (now < shiftUntil ? 0.42 : 1);
      cutoff = (440 + 1220 * ratio + 1980 * throttle) * (cockpit ? 0.55 : 1);
      noiseHz = (460 + ratio * 870) * (cockpit ? 0.65 : 1);
      noiseGain = ratio * (cockpit ? 0.075 : 0.13);
      pulseHz = 1.8;
      depth = 0.015;
    } else if (plane) {
      rpm = 650 + ratio * 1950;
      rotorHz = rpm / 30; // Two blades per turn.
      volume = 0.36 + 0.23 * ratio + 0.17 * throttle;
      cutoff = (760 + 640 * ratio + 730 * throttle) * (cockpit ? 0.62 : 1);
      noiseHz = (460 + 1070 * ratio) * (cockpit ? 0.68 : 1);
      noiseGain = (0.11 + 0.46 * ratio) * (cockpit ? 0.63 : 1);
      pulseHz = rotorHz;
      depth = 0.56;
    } else {
      rpm = 720 + 4680 * Math.sqrt(ratio);
      rotorHz = rpm / 60 * 1.5; // Three blades after an approximately 2:1 reduction.
      volume = 0.23 + 0.20 * ratio + 0.35 * throttle;
      cutoff = 410 + ratio * 390 + throttle * 1150;
      noiseHz = 1050 + 1810 * ratio;
      noiseGain = Math.sqrt(ratio) * (0.29 + 0.23 * throttle);
      pulseHz = 0.8 + 1.5 * ratio;
      depth = 0.37;
    }
    set(motor.frequency, rpm / 120);
    set(motorLevel.gain, volume, 0.04);
    set(exhaustFilter.frequency, cutoff);
    set(rotor.frequency, rotorHz);
    set(rotorLevel.gain, plane ? 0.20 + 0.10 * throttle : 0.025 + 0.08 * ratio);
    set(noiseFilter.frequency, noiseHz);
    set(airLevel.gain, noiseGain);
    set(pulse.frequency, pulseHz);
    set(pulseDepth.gain, noiseGain * depth);
  }
  // Start with settled parameters at silent gain, before the player's first frame.
  motorLevel.gain.value = rotorLevel.gain.value = airLevel.gain.value = pulseDepth.gain.value = 0;
  update(0, 1, 0, false, true);
  const sources = [motor, rotor, pulse, noise];
  for (const source of sources) source.start();
  return {
    master,
    update,
    stop() {
      for (const source of sources) {
        source.stop();
        source.disconnect();
      }
      master.disconnect();
    },
  };
}

export function engineAudio(mode) {
  let context, voices, suspendTimer, disposed = false, audible = false;
  return {
    async enable(on) {
      if (disposed) return;
      clearTimeout(suspendTimer);
      audible = Boolean(on);
      if (!audible) {
        if (context?.state === "running") {
          voices.master.gain.setTargetAtTime(0, context.currentTime, 0.009);
          suspendTimer = setTimeout(() => {
            if (!audible && !disposed) context.suspend().catch(() => {});
          }, 80);
        }
        return;
      }
      if (!context) {
        const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Audio) return;
        context = new Audio();
        voices = buildVoices(context, mode);
      }
      await context.resume();
      if (disposed) return;
      if (audible) voices.master.gain.setTargetAtTime(0.16, context.currentTime, 0.022);
      else await context.suspend();
    },
    tick(speed, maxSpeed, throttle, cockpit) {
      if (audible && context?.state === "running") voices.update(speed, maxSpeed, throttle, cockpit);
    },
    stop() {
      if (disposed) return;
      disposed = true;
      clearTimeout(suspendTimer);
      voices?.stop();
      if (context && context.state !== "closed") context.close().catch(() => {});
      voices = null;
      context = null;
    },
  };
}
