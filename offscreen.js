// Plays a short three-note chime with Web Audio (no audio files needed).
let ctx;
chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.target !== 'offscreen' || msg.type !== 'chime') return;
  ctx = ctx || new AudioContext();
  const notes = [880, 1108.73, 1318.51];
  notes.forEach((freq, i) => {
    for (let rep = 0; rep < 2; rep++) {
      const start = ctx.currentTime + rep * 0.9 + i * 0.16;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.35, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.55);
    }
  });
});
