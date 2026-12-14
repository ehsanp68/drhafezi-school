/* Short, child-friendly game sounds generated locally with the Web Audio API. */
(() => {
  const root = typeof window !== "undefined" ? window : globalThis;
  let audioContext = null;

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

  root.playLessonGameFeedbackSound = (result) => {
    const notes = feedbackNotes[result];
    const AudioContextConstructor = root.AudioContext || root.webkitAudioContext;
    if (!notes || typeof AudioContextConstructor !== "function") return false;

    try {
      if (!audioContext || audioContext.state === "closed") audioContext = new AudioContextConstructor();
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
      return true;
    } catch (error) {
      return false;
    }
  };
})();
