let context: AudioContext | null = null;

export async function playPreviewTestTone(midiNote = 69, durationMs = 700): Promise<boolean> {
  try {
    const AudioContextConstructor = globalThis.AudioContext;
    if (!AudioContextConstructor) return false;
    context ??= new AudioContextConstructor();
    if (context.state === "suspended") await context.resume();

    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const startAt = context.currentTime + 0.015;
    const duration = Math.max(0.08, Math.min(durationMs / 1000, 3));
    oscillator.type = "triangle";
    oscillator.frequency.value = 440 * 2 ** ((midiNote - 69) / 12);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(0.18, startAt + 0.025);
    gain.gain.setValueAtTime(0.18, startAt + duration * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.02);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    return true;
  } catch {
    return false;
  }
}
