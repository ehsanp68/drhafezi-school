/* Keep short answer tones in Web Audio and use the supplied MP3 for game completion. */
(() => {
  const root = typeof window !== "undefined" ? window : globalThis;
  let audioContext = null;
  let completionAudio = null;
  const completionAudioPath = "assets/audio/game-complete-applause.mp3?v=game-complete-custom-1";

  const feedbackNotes = {
    correct: [
      { type: "sine", start: 659.25, end: 659.25, delay: 0, duration: 0.15, volume: 0.16 },
      { type: "sine", start: 987.77, end: 987.77, delay: 0.09, duration: 0.2, volume: 0.17 }
    ],
    incorrect: [
      { type: "triangle", start: 246.94, end: 196, delay: 0, duration: 0.17, volume: 0.12 },
      { type: "triangle", start: 185, end: 155.56, delay: 0.12, duration: 0.17, volume: 0.1 }
    ]
  };

  const getCompletionAudio = () => {
    if (completionAudio || typeof root.Audio !== "function") return completionAudio;

    try {
      completionAudio = new root.Audio(completionAudioPath);
      completionAudio.preload = "auto";
      completionAudio.volume = 0.85;
      if (typeof completionAudio.load === "function") completionAudio.load();
      return completionAudio;
    } catch (error) {
      completionAudio = null;
      return null;
    }
  };

  // Start fetching the small local sound before the learner wins, but do not play it yet.
  getCompletionAudio();

  const playCompletionAudio = () => {
    const audio = getCompletionAudio();
    if (!audio || typeof audio.play !== "function") return false;

    try {
      if (typeof audio.pause === "function") audio.pause();
      try {
        audio.currentTime = 0;
      } catch (error) {
        // currentTime may not be seekable until the MP3 metadata has loaded.
      }
      const playResult = audio.play();
      if (playResult && typeof playResult.catch === "function") playResult.catch(() => {});
      return true;
    } catch (error) {
      return false;
    }
  };

  root.playLessonGameFeedbackSound = (result) => {
    if (result === "celebration") return playCompletionAudio();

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
