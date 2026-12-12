import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { toast } from 'sonner';

export type FocusPreset = 25 | 50 | 5;

interface FocusTimerContextValue {
  presetMinutes: FocusPreset;
  secondsLeft: number;
  running: boolean;
  formattedTime: string;
  toggleRunning: () => void;
  resetTimer: () => void;
  selectPreset: (minutes: FocusPreset) => void;
}

const FocusTimerContext = createContext<FocusTimerContextValue | null>(null);

function playSoftChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    playTone(523.25, now, 0.35); // C5
    playTone(659.25, now + 0.16, 0.45); // E5
    window.setTimeout(() => void ctx.close(), 900);
  } catch {
    // Audio playback optional if blocked by browser autoplay policy
  }
}

export function FocusTimerProvider({ children }: { children: ReactNode }) {
  const [presetMinutes, setPresetMinutes] = useState<FocusPreset>(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setRunning(false);
          playSoftChime();
          toast.success(
            presetMinutes === 5
              ? 'Break finished — ready for your next study sprint!'
              : `${presetMinutes}-minute focus sprint complete! Take a short break.`
          );
          return presetMinutes * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, presetMinutes]);

  const toggleRunning = useCallback(() => {
    setRunning((prev) => !prev);
  }, []);

  const resetTimer = useCallback(() => {
    setRunning(false);
    setSecondsLeft(presetMinutes * 60);
  }, [presetMinutes]);

  const selectPreset = useCallback((minutes: FocusPreset) => {
    setRunning(false);
    setPresetMinutes(minutes);
    setSecondsLeft(minutes * 60);
  }, []);

  const formattedTime = useMemo(() => {
    const mins = Math.floor(secondsLeft / 60);
    const secs = secondsLeft % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [secondsLeft]);

  const value = useMemo<FocusTimerContextValue>(
    () => ({
      presetMinutes,
      secondsLeft,
      running,
      formattedTime,
      toggleRunning,
      resetTimer,
      selectPreset,
    }),
    [presetMinutes, secondsLeft, running, formattedTime, toggleRunning, resetTimer, selectPreset]
  );

  return <FocusTimerContext.Provider value={value}>{children}</FocusTimerContext.Provider>;
}

export function useFocusTimer(): FocusTimerContextValue {
  const ctx = useContext(FocusTimerContext);
  if (!ctx) {
    throw new Error('useFocusTimer must be used within a FocusTimerProvider');
  }
  return ctx;
}
