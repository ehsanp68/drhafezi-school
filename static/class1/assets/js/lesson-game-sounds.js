/* Child-friendly game feedback, with locally generated applause for a completed game. */
(() => {
  const root = typeof window !== "undefined" ? window : globalThis;
  let audioContext = null;
  let applauseNoiseBuffer = null;

  const feedbackNotes = {
    correct: [
      { type: "sine", start: 659.25, end: 659.25, delay: 0, duration: 0.15, volume: 0.16 },
      { type: "sine", start: 987.77, end: 987.77, delay: 0.09, duration: 0.2, volume: 0.17 }
    ],
    celebration: [
      { type: "sine", start: 523.25, end: 523.25, delay: 0, duration: 0.18, volume: 0.13 },
      { type: "sine", start: 659.25, end: 659.25, delay: 0.09, duration: 0.2, volume: 0.14 },
      { type: "sine", start: 783.99, end: 783.99, delay: 0.18, duration: 0.22, volume: 0.15 },
      { type: "sine", start: 1046.5, end: 1046.5, delay: 0.27, duration: 0.34, volume: 0.17 }
    ],
    incorrect: [
      { type: "triangle", start: 246.94, end: 196, delay: 0, duration: 0.17, volume: 0.12 },
      { type: "triangle", start: 185, end: 155.56, delay: 0.12, duration: 0.17, volume: 0.1 }
    ]
  };

  const applauseDuration = 1.95;
  const applauseLayers = [
    { first: 0.02, interval: 0.18, jitter: 0.05, pan: -0.78, volume: 0.082 },
    { first: 0.08, interval: 0.22, jitter: 0.06, pan: 0.58, volume: 0.071 },
    { first: 0.17, interval: 0.29, jitter: 0.08, pan: -0.08, volume: 0.067 },
    { first: 0.1, interval: 0.155, jitter: 0.045, pan: 0.91, volume: 0.052 }
  ];

  const getApplauseNoiseBuffer = () => {
    if (applauseNoiseBuffer) return applauseNoiseBuffer;
    if (!audioContext || typeof audioContext.createBuffer !== "function") return null;

    const sampleRate = audioContext.sampleRate || 44100;
    const frameCount = Math.ceil(sampleRate * 0.18);
    const buffer = audioContext.createBuffer(1, frameCount, sampleRate);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index += 1) {
      samples[index] = Math.random() * 2 - 1;
    }
    applauseNoiseBuffer = buffer;
    return applauseNoiseBuffer;
  };

  const scheduleApplauseClap = (noiseBuffer, startTime, layer) => {
    const source = audioContext.createBufferSource();
    const envelope = audioContext.createGain();
    const filter = typeof audioContext.createBiquadFilter === "function"
      ? audioContext.createBiquadFilter()
      : null;
    const panner = typeof audioContext.createStereoPanner === "function"
      ? audioContext.createStereoPanner()
      : null;
    const duration = 0.045 + Math.random() * 0.025;
    const endTime = startTime + duration;

    source.buffer = noiseBuffer;
    if (filter) {
      filter.type = "bandpass";
      filter.frequency.value = 1450 + Math.random() * 1750;
      filter.Q.value = 0.7 + Math.random() * 0.65;
      source.connect(filter);
      filter.connect(envelope);
    } else {
      source.connect(envelope);
    }

    envelope.gain.setValueAtTime(0.0001, startTime);
    envelope.gain.exponentialRampToValueAtTime(layer.volume * (0.78 + Math.random() * 0.44), startTime + 0.004);
    envelope.gain.exponentialRampToValueAtTime(0.0001, endTime);
    if (panner) {
      panner.pan.value = Math.max(-1, Math.min(1, layer.pan + (Math.random() - 0.5) * 0.18));
      envelope.connect(panner);
      panner.connect(audioContext.destination);
    } else {
      envelope.connect(audioContext.destination);
    }

    source.start(startTime, Math.random() * 0.07, duration);
    if (typeof source.stop === "function") source.stop(endTime + 0.01);
  };

  const playApplause = (startTime) => {
    if (!audioContext || typeof audioContext.createBufferSource !== "function") return;

    try {
      const noiseBuffer = getApplauseNoiseBuffer();
      if (!noiseBuffer) return;

      for (const layer of applauseLayers) {
        let offset = layer.first;
        while (offset < applauseDuration) {
          const variation = (Math.random() - 0.5) * layer.jitter;
          scheduleApplauseClap(noiseBuffer, Math.max(startTime, startTime + offset + variation), layer);
          offset += layer.interval + (Math.random() - 0.5) * layer.jitter * 0.6;
        }
      }
    } catch (error) {
      // The melody below remains a safe fallback if a browser lacks noise-buffer support.
    }
  };

  root.playLessonGameFeedbackSound = (result) => {
    const notes = feedbackNotes[result];
    const AudioContextConstructor = root.AudioContext || root.webkitAudioContext;
    if (!notes || typeof AudioContextConstructor !== "function") return false;

    try {
      if (!audioContext || audioContext.state === "closed") {
        audioContext = new AudioContextConstructor();
        applauseNoiseBuffer = null;
      }
      if (audioContext.state === "suspended" && typeof audioContext.resume === "function") {
        const resumeResult = audioContext.resume();
        if (resumeResult && typeof resumeResult.catch === "function") resumeResult.catch(() => {});
      }

      const now = audioContext.currentTime;
      for (const note of notes) {
        const oscillator = audioContext.createOscillator();
        const envelope = audioContext.createGain();
        const startTime = now + note.delay;
        const endTime = startTime + note.duration;

        oscillator.type = note.type;
        oscillator.frequency.setValueAtTime(note.start, startTime);
        if (note.end !== note.start) oscillator.frequency.exponentialRampToValueAtTime(note.end, endTime);
        envelope.gain.setValueAtTime(0.0001, startTime);
        envelope.gain.exponentialRampToValueAtTime(note.volume, startTime + 0.01);
        envelope.gain.exponentialRampToValueAtTime(0.0001, endTime);
        oscillator.connect(envelope);
        envelope.connect(audioContext.destination);
        oscillator.start(startTime);
        oscillator.stop(endTime + 0.015);
      }

      if (result === "celebration") playApplause(now + 0.04);
      return true;
    } catch (error) {
      return false;
    }
  };
})();
