import { useCallback, useRef } from "react";
import { countdownBeeps } from "../screen-state";

/**
 * 倒计时音效（T-237）：WebAudio 短鸣。一体机浏览器可能拦截未交互音频，
 * 全部 try/catch 静默降级——无声不阻塞大屏，管理员手动点一次页面后恢复。
 */
export function useCountdownSound(soundOn: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);
  const beep = useCallback(
    (command: string) => {
      if (!soundOn) return;
      const offsets = countdownBeeps(command);
      if (offsets.length === 0) return;
      try {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!Ctor) return;
        ctxRef.current ??= new Ctor();
        const ctx = ctxRef.current;
        if (ctx.state === "suspended") void ctx.resume();
        for (const offset of offsets) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.value = 880;
          osc.type = "sine";
          const start = ctx.currentTime + offset / 1000;
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
          osc.connect(gain).connect(ctx.destination);
          osc.start(start);
          osc.stop(start + 0.25);
        }
      } catch {
        // 无声降级：倒计时提示以视觉状态为准。
      }
    },
    [soundOn],
  );
  return beep;
}
