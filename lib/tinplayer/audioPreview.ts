export async function playPreviewTestTone(frequency = 440, durationMs = 350): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const AudioContextConstructor = window.AudioContext;
  if (!AudioContextConstructor) return false;
  let context: AudioContext;
  try {
    context = new AudioContextConstructor();
    if (context.state === "suspended") await context.resume();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = Math.max(55, Math.min(1760, frequency));
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.15, context.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + durationMs / 1000);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + durationMs / 1000 + 0.03);
    oscillator.onended = () => { void context.close(); };
    return true;
  } catch {
    return false;
  }
}
