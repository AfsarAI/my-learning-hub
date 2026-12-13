import { motion, useReducedMotion } from 'framer-motion';
import { useId, useState } from 'react';

export type MascotMood =
  | 'waving'
  | 'happy'
  | 'celebrating'
  | 'encouraging'
  | 'sad'
  | 'crying';

interface StudyBotMascotProps {
  mood?: MascotMood;
  size?: 'sm' | 'md' | 'lg';
  interactive?: boolean;
  className?: string;
  label?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'h-12 w-12',
  md: 'h-16 w-16',
  lg: 'h-20 w-20',
};

/**
 * Lightweight SVG + framer-motion companion visually matching StudyBot3D,
 * with zero Three.js/WebGL overhead for logged-in workspace screens.
 */
export function StudyBotMascot({
  mood = 'waving',
  size = 'md',
  interactive = true,
  className = '',
  label,
}: StudyBotMascotProps) {
  const uid = useId().replace(/:/g, '');
  const reducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const [waveBurst, setWaveBurst] = useState(0);

  const isSad = mood === 'sad' || mood === 'crying';
  const isCrying = mood === 'crying';
  const isCelebrating = mood === 'celebrating';
  const isHappy = mood === 'happy' || isCelebrating;
  const isWaving = mood === 'waving' || (interactive && hovered && !isSad);
  const isEncouraging = mood === 'encouraging';

  const auraStyle = isSad
    ? 'bg-sky-500/20 dark:bg-sky-400/22'
    : isHappy
      ? 'bg-emerald-500/22 dark:bg-emerald-400/25'
      : isEncouraging
        ? 'bg-amber-500/22 dark:bg-amber-400/24'
        : 'bg-rose-500/18 dark:bg-rose-500/22';

  const beaconColor = isSad
    ? '#60a5fa'
    : isHappy
      ? '#34d399'
      : isEncouraging
        ? '#fbbf24'
        : '#f43f5e';

  const bodyAnimate = reducedMotion
    ? {}
    : isSad
      ? { y: [1, 3.2, 1], rotate: [-1.5, 1.5, -1.5] }
      : isCelebrating
        ? { y: [0, -4.5, 0], rotate: [0, -2.5, 2.5, 0] }
        : isHappy
          ? { y: [0, -3.5, 0] }
          : isEncouraging
            ? { y: [0, -2.5, 0], rotate: [-2.5, 2.5, -2.5] }
            : { y: [0, -2.8, 0] };

  const bodyTransition = isSad
    ? { duration: 3.4, repeat: Infinity, ease: 'easeInOut' as const }
    : isCelebrating
      ? { duration: 1.9, repeat: Infinity, ease: 'easeInOut' as const }
      : { duration: 2.8, repeat: Infinity, ease: 'easeInOut' as const };

  return (
    <motion.div
      data-testid={`study-bot-mascot-${mood}`}
      role={interactive ? 'img' : undefined}
      aria-label={label ?? `Study Bot (${mood})`}
      aria-hidden={label ? undefined : true}
      onMouseEnter={() => {
        if (!interactive) return;
        setHovered(true);
        setWaveBurst((n) => n + 1);
      }}
      onMouseLeave={() => {
        if (!interactive) return;
        setHovered(false);
      }}
      whileHover={interactive && !reducedMotion ? { scale: 1.07 } : undefined}
      whileTap={interactive && !reducedMotion ? { scale: 0.96 } : undefined}
      className={`relative inline-flex shrink-0 items-center justify-center select-none ${SIZE_CLASSES[size]} ${interactive ? 'cursor-pointer' : ''} ${className}`}
    >
      {/* Subtle theme-aware ambient glow */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-1 rounded-full blur-md transition-colors duration-300 ${auraStyle}`}
      />

      {/* Celebratory sparkles */}
      {isHappy && !reducedMotion && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <motion.span
            className="absolute left-0.5 top-1 h-1.5 w-1.5 rounded-full bg-emerald-400"
            animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1.35, 0.8], y: [0, -2, 0] }}
            transition={{ duration: 1.8, repeat: Infinity, delay: 0 }}
          />
          <motion.span
            className="absolute right-0.5 top-2 h-1.5 w-1.5 rounded-full bg-amber-400"
            animate={{ opacity: [0.25, 1, 0.25], scale: [0.75, 1.3, 0.75], y: [0, -2.5, 0] }}
            transition={{ duration: 2.1, repeat: Infinity, delay: 0.45 }}
          />
          {isCelebrating && (
            <motion.span
              className="absolute right-1.5 bottom-3 h-1.5 w-1.5 rounded-full bg-rose-400"
              animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1.35, 0.8] }}
              transition={{ duration: 1.6, repeat: Infinity, delay: 0.25 }}
            />
          )}
        </div>
      )}

      <motion.svg
        key={waveBurst > 0 && mood === 'waving' ? `wave-${waveBurst}` : mood}
        viewBox="0 0 88 92"
        className="relative h-full w-full overflow-visible drop-shadow-sm"
        animate={bodyAnimate}
        transition={bodyTransition}
      >
        <defs>
          <linearGradient id={`shell-light-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#e4e4ed" />
          </linearGradient>
          <linearGradient id={`shell-dark-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#32323f" />
            <stop offset="100%" stopColor="#1d1d26" />
          </linearGradient>
          <linearGradient id={`visor-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#14141c" />
            <stop offset="100%" stopColor="#050508" />
          </linearGradient>
        </defs>

        {/* Ground floating shadow */}
        <ellipse
          cx="44"
          cy="86"
          rx="18"
          ry="3.6"
          className="fill-zinc-900/15 dark:fill-black/45"
        />

        {/* Rounded Torso */}
        <rect
          x="26"
          y="48"
          width="36"
          height="28"
          rx="14"
          fill={`url(#shell-light-${uid})`}
          className="dark:hidden stroke-zinc-300"
          strokeWidth="1.4"
        />
        <rect
          x="26"
          y="48"
          width="36"
          height="28"
          rx="14"
          fill={`url(#shell-dark-${uid})`}
          className="hidden dark:block stroke-zinc-700/80"
          strokeWidth="1.4"
        />

        {/* Collar trim */}
        <rect
          x="32"
          y="47.5"
          width="24"
          height="4.5"
          rx="2.2"
          className="fill-[#d4d4e0] dark:fill-[#454556]"
        />

        {/* Left Arm anchored cleanly at shoulder joint (20, 57) */}
        <g transform="translate(20, 57)">
          <motion.g
            style={{ transformOrigin: '0px 0px' }}
            animate={
              reducedMotion
                ? undefined
                : isHappy
                  ? { rotate: [20, 42, 20] }
                  : isSad
                    ? { rotate: [-8, -3, -8] }
                    : { rotate: [0, 6, 0] }
            }
            transition={{ duration: isHappy ? 1.4 : 2.8, repeat: Infinity, ease: 'easeInOut' }}
          >
            <rect
              x="-4"
              y="-3"
              width="8"
              height="16.5"
              rx="4"
              className="fill-[#d4d4e0] dark:fill-[#454556] stroke-zinc-400/50 dark:stroke-zinc-600/60"
              strokeWidth="1"
            />
          </motion.g>
        </g>

        {/* Right Arm anchored at shoulder joint (68, 57) for outward hello wave */}
        <g transform="translate(68, 57)">
          <motion.g
            style={{ transformOrigin: '0px 0px' }}
            animate={
              reducedMotion
                ? undefined
                : isWaving
                  ? { rotate: [-85, -122, -82, -122, -85] }
                  : isHappy
                    ? { rotate: [-22, -44, -22] }
                    : isSad
                      ? { rotate: [8, 3, 8] }
                      : { rotate: [0, -6, 0] }
            }
            transition={
              isWaving
                ? { duration: 1.45, repeat: Infinity, ease: 'easeInOut' }
                : { duration: isHappy ? 1.4 : 2.8, repeat: Infinity, ease: 'easeInOut' }
            }
          >
            <rect
              x="-4"
              y="-3"
              width="8"
              height="17"
              rx="4"
              className="fill-[#d4d4e0] dark:fill-[#454556] stroke-zinc-400/50 dark:stroke-zinc-600/60"
              strokeWidth="1"
            />
          </motion.g>
        </g>

        {/* Chest YouTube Study Play emblem */}
        <circle
          cx="44"
          cy="63"
          r="6.2"
          className="fill-zinc-200 dark:fill-zinc-800 stroke-zinc-300 dark:stroke-zinc-600"
          strokeWidth="1"
        />
        <path
          d="M42.4 59.8 L47.2 63 L42.4 66.2 Z"
          fill={isSad ? '#60a5fa' : '#f43f5e'}
        />

        {/* Head & Earcups Group */}
        <g transform={isSad ? 'translate(0, 2)' : undefined}>
          {/* Focus Antenna Stem + Beacon */}
          <line
            x1="44"
            y1="14"
            x2="44"
            y2="7"
            className="stroke-zinc-400 dark:stroke-zinc-500"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <motion.circle
            cx="44"
            cy="5.5"
            r="3.6"
            fill={beaconColor}
            animate={
              reducedMotion
                ? undefined
                : { opacity: [0.75, 1, 0.75], scale: isCelebrating ? [1, 1.25, 1] : [1, 1.12, 1] }
            }
            transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
          />

          {/* Side Study Earcups */}
          <rect
            x="14"
            y="24"
            width="6"
            height="16"
            rx="3"
            className="fill-[#d4d4e0] dark:fill-[#454556]"
          />
          <rect x="13" y="27" width="2.2" height="10" rx="1.1" fill={beaconColor} />

          <rect
            x="68"
            y="24"
            width="6"
            height="16"
            rx="3"
            className="fill-[#d4d4e0] dark:fill-[#454556]"
          />
          <rect x="72.8" y="27" width="2.2" height="10" rx="1.1" fill={beaconColor} />

          {/* Matte Head Shell */}
          <rect
            x="18.5"
            y="13.5"
            width="51"
            height="37"
            rx="18.5"
            fill={`url(#shell-light-${uid})`}
            className="dark:hidden stroke-zinc-300"
            strokeWidth="1.4"
          />
          <rect
            x="18.5"
            y="13.5"
            width="51"
            height="37"
            rx="18.5"
            fill={`url(#shell-dark-${uid})`}
            className="hidden dark:block stroke-zinc-700/80"
            strokeWidth="1.4"
          />

          {/* Glossy Black Visor */}
          <rect
            x="24.5"
            y="20.5"
            width="39"
            height="23"
            rx="11.5"
            fill={`url(#visor-${uid})`}
          />
          {/* Subtle glass reflection arc */}
          <path
            d="M31 23.2 Q44 20.8 57 23.2"
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />

          {/* Mood-Reactive Expressive Visor Eyes */}
          {isSad ? (
            <g>
              {/* Worried slanted brows */}
              <path
                d="M31 29 L36.5 27.5"
                stroke="#60a5fa"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d="M57 29 L51.5 27.5"
                stroke="#60a5fa"
                strokeWidth="2"
                strokeLinecap="round"
              />
              {/* Soft droopy sad eyes */}
              <path
                d="M31.5 34.5 Q35 31.8 38.5 34.5"
                fill="none"
                stroke="#60a5fa"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <path
                d="M49.5 34.5 Q53 31.8 56.5 34.5"
                fill="none"
                stroke="#60a5fa"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              {/* Animated cute falling teardrops for crying/broken streak */}
              {isCrying && !reducedMotion && (
                <>
                  <motion.path
                    d="M33.5 35.5 C31.8 38 31.8 40.5 33.5 40.5 C35.2 40.5 35.2 38 33.5 35.5 Z"
                    fill="#38bdf8"
                    animate={{ y: [0, 7, 10], opacity: [0, 0.95, 0] }}
                    transition={{ duration: 1.8, repeat: Infinity, ease: 'easeIn' }}
                  />
                  <motion.path
                    d="M54.5 35.5 C52.8 38 52.8 40.5 54.5 40.5 C56.2 40.5 56.2 38 54.5 35.5 Z"
                    fill="#38bdf8"
                    animate={{ y: [0, 7, 10], opacity: [0, 0.95, 0] }}
                    transition={{ duration: 1.8, repeat: Infinity, delay: 0.85, ease: 'easeIn' }}
                  />
                </>
              )}
              {isCrying && reducedMotion && (
                <>
                  <circle cx="33.5" cy="39" r="1.8" fill="#38bdf8" />
                  <circle cx="54.5" cy="39" r="1.8" fill="#38bdf8" />
                </>
              )}
            </g>
          ) : isHappy || isWaving ? (
            <g>
              {/* Happy curved bright eyes */}
              <path
                d="M31 33.5 Q35 28.5 39 33.5"
                fill="none"
                stroke={isHappy ? '#34d399' : '#38bdf8'}
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <path
                d="M49 33.5 Q53 28.5 57 33.5"
                fill="none"
                stroke={isHappy ? '#34d399' : '#38bdf8'}
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              {/* Tiny friendly smile dot curve */}
              <path
                d="M41.5 36.8 Q44 38.6 46.5 36.8"
                fill="none"
                stroke={isHappy ? '#34d399' : '#38bdf8'}
                strokeWidth="1.6"
                strokeLinecap="round"
                opacity="0.85"
              />
            </g>
          ) : (
            <g>
              {/* Attentive glowing visor pill eyes (encouraging) */}
              <motion.rect
                x="31.5"
                y="29.5"
                width="6"
                height="8.2"
                rx="3"
                fill={isEncouraging ? '#fbbf24' : '#38bdf8'}
                animate={
                  reducedMotion ? undefined : { scaleY: [1, 1, 0.15, 1, 1] }
                }
                transition={{ duration: 4.2, repeat: Infinity, times: [0, 0.45, 0.48, 0.52, 1] }}
              />
              <motion.rect
                x="50.5"
                y="29.5"
                width="6"
                height="8.2"
                rx="3"
                fill={isEncouraging ? '#fbbf24' : '#38bdf8'}
                animate={
                  reducedMotion ? undefined : { scaleY: [1, 1, 0.15, 1, 1] }
                }
                transition={{ duration: 4.2, repeat: Infinity, times: [0, 0.45, 0.48, 0.52, 1] }}
              />
            </g>
          )}
        </g>
      </motion.svg>
    </motion.div>
  );
}
