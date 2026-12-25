let audioContext: AudioContext | null = null;

export async function unlockWicketSound(): Promise<boolean> {
  try {
    if (!audioContext || audioContext.state === "closed") {
      audioContext = new AudioContext();
    }

    if (audioContext.state === "suspended") {
      await audioContext.resume();
    }

    return audioContext.state === "running";
  } catch {
    return false;
  }
}

export function playWicketSound(): boolean {
  if (
    !audioContext ||
    audioContext.state !== "running"
  ) {
    return false;
  }

  try {
    const ctx = audioContext;
    const now = ctx.currentTime;

    function playTone(
      frequency: number,
      delay: number,
      duration: number,
      volume: number
    ) {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();

      oscillator.type = "sine";

      const start = now + delay;

      oscillator.frequency.setValueAtTime(
        frequency,
        start
      );

      gain.gain.setValueAtTime(0.001, start);

      gain.gain.exponentialRampToValueAtTime(
        volume,
        start + 0.015
      );

      gain.gain.exponentialRampToValueAtTime(
        0.001,
        start + duration
      );

      oscillator.connect(gain);
      gain.connect(ctx.destination);

      oscillator.start(start);
      oscillator.stop(start + duration);

      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
    }

    playTone(850, 0, 0.32, 0.17);
    playTone(1280, 0.17, 0.55, 0.14);

    return true;
  } catch {
    return false;
  }
}