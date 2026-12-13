import { useEffect, useRef, useState } from 'react';

interface MiniCursorBotProps {
  isDark: boolean;
}

/**
 * Tiny desktop-only sidekick modeled after StudyBot3D that trails slightly
 * bottom-right of the mouse pointer without ever blocking clicks or reading.
 */
export function MiniCursorBot({ isDark }: MiniCursorBotProps) {
  const followerRef = useRef<HTMLDivElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);
  const [interactiveHover, setInteractiveHover] = useState(false);
  const visibleRef = useRef(false);
  const hoverRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const finePointer = window.matchMedia('(pointer: fine)');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const evaluateEligibility = () => {
      setEnabled(finePointer.matches && !reducedMotion.matches);
    };

    evaluateEligibility();
    finePointer.addEventListener('change', evaluateEligibility);
    reducedMotion.addEventListener('change', evaluateEligibility);
    return () => {
      finePointer.removeEventListener('change', evaluateEligibility);
      reducedMotion.removeEventListener('change', evaluateEligibility);
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;

    let targetX = -100;
    let targetY = -100;
    let currentX = -100;
    let currentY = -100;
    let currentTilt = 0;
    let initialized = false;
    let rafId = 0;
    const startTime = performance.now();

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;

      const maxX = Math.max(window.innerWidth - 34, 0);
      const maxY = Math.max(window.innerHeight - 36, 0);
      targetX = Math.min(e.clientX + 16, maxX);
      targetY = Math.min(e.clientY + 16, maxY);

      if (!initialized) {
        currentX = targetX;
        currentY = targetY;
        initialized = true;
      }

      if (!visibleRef.current) {
        visibleRef.current = true;
        setVisible(true);
      }

      const targetEl = e.target instanceof Element ? e.target : null;
      const isInteractive = Boolean(targetEl?.closest('button, a, [role="button"]'));
      if (isInteractive !== hoverRef.current) {
        hoverRef.current = isInteractive;
        setInteractiveHover(isInteractive);
      }
    };

    const handleHide = () => {
      if (visibleRef.current) {
        visibleRef.current = false;
        setVisible(false);
      }
      if (hoverRef.current) {
        hoverRef.current = false;
        setInteractiveHover(false);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handleHide);
    window.addEventListener('blur', handleHide);

    const animate = () => {
      const el = followerRef.current;
      if (el && initialized) {
        const dx = targetX - currentX;
        const dy = targetY - currentY;
        currentX += dx * 0.14;
        currentY += dy * 0.14;

        const targetTilt = Math.max(-14, Math.min(14, dx * 0.55));
        currentTilt += (targetTilt - currentTilt) * 0.18;

        const elapsed = (performance.now() - startTime) * 0.001;
        const idleStrength = Math.max(0, 1 - Math.min(Math.hypot(dx, dy) / 14, 1));
        const bobY = Math.sin(elapsed * 2.8) * 2.2 * idleStrength;

        el.style.transform = `translate3d(${currentX.toFixed(1)}px, ${(currentY + bobY).toFixed(1)}px, 0) rotate(${currentTilt.toFixed(1)}deg)`;
      }
      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handleHide);
      window.removeEventListener('blur', handleHide);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div
      ref={followerRef}
      data-testid="mini-cursor-bot"
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-50 select-none transition-opacity duration-200 will-change-transform"
      style={{
        opacity: visible ? 1 : 0,
      }}
    >
      <div
        className={`relative flex h-7 w-7 items-center justify-center transition-transform duration-200 ${
          interactiveHover ? 'scale-115' : 'scale-100'
        }`}
      >
        {/* Soft aura under mini-bot */}
        <span
          className="absolute inset-0.5 rounded-full blur-[5px] transition-colors duration-200"
          style={{
            backgroundColor: interactiveHover
              ? 'rgba(52, 211, 153, 0.5)'
              : isDark
                ? 'rgba(56, 189, 248, 0.34)'
                : 'rgba(244, 63, 94, 0.24)',
          }}
        />
        <svg viewBox="0 0 32 34" className="relative h-7 w-7 drop-shadow-md">
          {/* Tiny antenna + glowing crimson beacon */}
          <line x1="16" y1="6.5" x2="16" y2="3.5" stroke={isDark ? '#71717a' : '#94a3b8'} strokeWidth="1.6" strokeLinecap="round" />
          <circle
            cx="16"
            cy="2.6"
            r="2"
            fill={interactiveHover ? '#34d399' : '#f43f5e'}
          />
          {/* Ear accent rings */}
          <circle cx="4.5" cy="15.5" r="2.2" fill="#f43f5e" opacity="0.85" />
          <circle cx="27.5" cy="15.5" r="2.2" fill="#f43f5e" opacity="0.85" />
          {/* Rounded obsidian/ceramic mini head-body shell */}
          <rect
            x="5.5"
            y="6.5"
            width="21"
            height="17.5"
            rx="8.5"
            fill={isDark ? '#262630' : '#ffffff'}
            stroke={isDark ? '#3f3f4c' : '#cbd5e1'}
            strokeWidth="1.2"
          />
          {/* Glossy dark visor */}
          <rect x="8.2" y="10" width="15.6" height="9.2" rx="4.6" fill="#09090d" />
          {/* Visor eyes */}
          <rect
            x="11"
            y={interactiveHover ? '12.5' : '12.8'}
            width="3.2"
            height={interactiveHover ? '4.1' : '3.6'}
            rx="1.6"
            fill={interactiveHover ? '#34d399' : '#38bdf8'}
          />
          <rect
            x="17.8"
            y={interactiveHover ? '12.5' : '12.8'}
            width="3.2"
            height={interactiveHover ? '4.1' : '3.6'}
            rx="1.6"
            fill={interactiveHover ? '#34d399' : '#38bdf8'}
          />
          {/* Subtle floating hover shadow beneath */}
          <ellipse
            cx="16"
            cy="29.5"
            rx="7"
            ry="2"
            fill={isDark ? 'rgba(0,0,0,0.45)' : 'rgba(15,23,42,0.16)'}
          />
        </svg>
      </div>
    </div>
  );
}
