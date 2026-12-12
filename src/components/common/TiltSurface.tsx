import { useReducedMotion } from 'framer-motion';
import { useRef, type MouseEvent, type ReactNode } from 'react';

interface TiltSurfaceProps {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
  sheenOpacity?: number;
}

/**
 * Tasteful, GPU-accelerated 3D perspective hover surface with subtle cursor-tracking specular sheen.
 * Mutates DOM transform & sheen directly via refs for zero-rerender 60fps performance and stable hitboxes.
 * Automatically disables 3D tilt when `prefers-reduced-motion: reduce` is active.
 */
export function TiltSurface({
  children,
  className = '',
  maxTilt = 2.2,
  sheenOpacity = 0.055,
}: TiltSurfaceProps) {
  const prefersReducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const sheenRef = useRef<HTMLDivElement>(null);

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    if (prefersReducedMotion) return;
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const normX = (event.clientX - rect.left) / rect.width;
    const normY = (event.clientY - rect.top) / rect.height;

    const ry = (normX - 0.5) * maxTilt * 2;
    const rx = (0.5 - normY) * maxTilt * 2;

    el.style.transition = 'transform 80ms ease-out';
    el.style.transform = `perspective(1000px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;

    if (sheenRef.current) {
      sheenRef.current.style.opacity = '1';
      sheenRef.current.style.background = `radial-gradient(400px circle at ${Math.round(normX * 100)}% ${Math.round(normY * 100)}%, rgba(255,255,255,${sheenOpacity}), transparent 55%)`;
    }
  };

  const handleMouseLeave = () => {
    if (prefersReducedMotion) return;
    const el = containerRef.current;
    if (el) {
      el.style.transition = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg)';
    }
    if (sheenRef.current) {
      sheenRef.current.style.opacity = '0';
    }
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`relative ${className}`}
      style={prefersReducedMotion ? undefined : { willChange: 'transform' }}
    >
      {children}
      {!prefersReducedMotion && (
        <div
          ref={sheenRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-200"
        />
      )}
    </div>
  );
}
