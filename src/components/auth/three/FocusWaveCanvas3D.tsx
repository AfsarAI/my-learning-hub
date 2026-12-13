import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface FocusWaveCanvas3DProps {
  isDark: boolean;
}

function createGlowSpriteTexture(): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.35, 'rgba(255, 255, 255, 0.72)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export function FocusWaveCanvas3D({ isDark }: FocusWaveCanvas3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || window.innerWidth) /
        Math.max(container.clientHeight || window.innerHeight, 1),
      0.1,
      160
    );
    // Angled elevated framing so the grid fills edge-to-edge all the way behind the navbar
    camera.position.set(0, 21.5, 13.5);
    camera.lookAt(0, -1.5, -5.0);

    // Finer architectural topographic focus wave grid spanning full viewport depth
    const cols = 74;
    const rows = 42;
    const spacingX = 1.2;
    const spacingZ = 1.2;
    const zCenterOffset = -11;
    const totalVertices = cols * rows;

    const baseX = new Float32Array(totalVertices);
    const baseZ = new Float32Array(totalVertices);
    const positions = new Float32Array(totalVertices * 3);
    const pointColors = new Float32Array(totalVertices * 3);

    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = (c - (cols - 1) / 2) * spacingX;
        const z = (r - (rows - 1) / 2) * spacingZ + zCenterOffset;
        baseX[idx] = x;
        baseZ[idx] = z;
        positions[idx * 3] = x;
        positions[idx * 3 + 1] = -1.5;
        positions[idx * 3 + 2] = z;
        idx++;
      }
    }

    const pointsGeometry = new THREE.BufferGeometry();
    const positionAttr = new THREE.BufferAttribute(positions, 3);
    const colorAttr = new THREE.BufferAttribute(pointColors, 3);
    pointsGeometry.setAttribute('position', positionAttr);
    pointsGeometry.setAttribute('color', colorAttr);

    const spriteTexture = createGlowSpriteTexture();
    const pointsMaterial = new THREE.PointsMaterial({
      size: 0.27,
      map: spriteTexture ?? undefined,
      vertexColors: true,
      transparent: true,
      opacity: isDarkRef.current ? 0.78 : 0.62,
      depthWrite: false,
      blending: isDarkRef.current ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const pointsMesh = new THREE.Points(pointsGeometry, pointsMaterial);
    scene.add(pointsMesh);

    // Lattice wireframe connecting neighbors in exact sync with wave vertices
    const edgeIndices: number[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const current = r * cols + c;
        if (c < cols - 1) {
          edgeIndices.push(current, current + 1);
        }
        if (r < rows - 1) {
          edgeIndices.push(current, current + cols);
        }
      }
    }

    const linePositions = new Float32Array(edgeIndices.length * 3);
    const lineGeometry = new THREE.BufferGeometry();
    const linePosAttr = new THREE.BufferAttribute(linePositions, 3);
    lineGeometry.setAttribute('position', linePosAttr);

    const lineMaterial = new THREE.LineBasicMaterial({
      color: isDarkRef.current ? 0xf43f5e : 0xe11d48,
      transparent: true,
      opacity: isDarkRef.current ? 0.105 : 0.08,
      depthWrite: false,
    });
    const latticeMesh = new THREE.LineSegments(lineGeometry, lineMaterial);
    scene.add(latticeMesh);

    // Pointer ray projection onto wave surface Y = -1.5 plane
    const raycaster = new THREE.Raycaster();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1.5);
    const ndcPointer = new THREE.Vector2(99, 99);
    const rayHit = new THREE.Vector3(0, -1.5, zCenterOffset);
    let pointerActive = false;
    let cursorWorldX = 0;
    let cursorWorldZ = zCenterOffset;
    let cursorIntensity = 0;

    const handlePointerMove = (e: PointerEvent) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      ndcPointer.x = (e.clientX / w) * 2 - 1;
      ndcPointer.y = -(e.clientY / h) * 2 + 1;
      pointerActive = true;
    };

    const handlePointerLeave = () => {
      pointerActive = false;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeave);

    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(container.clientHeight || window.innerHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.setSize(w, h);
    };

    window.addEventListener('resize', handleResize);

    // Color palette helpers updated dynamically with theme
    const darkBase = new THREE.Color('#34344a');
    const darkMid = new THREE.Color('#8b5cf6');
    const darkPeak = new THREE.Color('#f43f5e');

    const lightBase = new THREE.Color('#cbd5e1');
    const lightMid = new THREE.Color('#6366f1');
    const lightPeak = new THREE.Color('#e11d48');

    const workColor = new THREE.Color();
    const fadeTint = new THREE.Color('#18181b');
    const lightFadeTint = new THREE.Color('#f4f4f5');
    const clockStart = performance.now();
    let rafId = 0;

    const updateWaveFrame = (elapsedSec: number) => {
      const dark = isDarkRef.current;
      pointsMaterial.opacity = dark ? 0.78 : 0.62;
      pointsMaterial.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
      lineMaterial.color.setHex(dark ? 0xf43f5e : 0xe11d48);
      lineMaterial.opacity = dark ? 0.105 : 0.08;

      if (pointerActive) {
        raycaster.setFromCamera(ndcPointer, camera);
        const hit = raycaster.ray.intersectPlane(groundPlane, rayHit);
        if (hit) {
          cursorWorldX += (hit.x - cursorWorldX) * 0.034;
          cursorWorldZ += (hit.z - cursorWorldZ) * 0.034;
          cursorIntensity += (1 - cursorIntensity) * 0.035;
        }
      } else {
        cursorIntensity += (0 - cursorIntensity) * 0.024;
      }

      const cBase = dark ? darkBase : lightBase;
      const cMid = dark ? darkMid : lightMid;
      const cPeak = dark ? darkPeak : lightPeak;
      const cHorizonFade = dark ? fadeTint : lightFadeTint;

      for (let i = 0; i < totalVertices; i++) {
        const x = baseX[i];
        const z = baseZ[i];

        // Ultra-calm, slow oceanic breathing motion (~3.5x slower)
        const ambientWave =
          Math.sin(x * 0.24 + elapsedSec * 0.22) * 0.52 +
          Math.cos(z * 0.28 - elapsedSec * 0.17) * 0.42 +
          Math.sin((x + z) * 0.16 + elapsedSec * 0.12) * 0.24;

        // Silky, damped tactile swell around cursor
        const dx = x - cursorWorldX;
        const dz = z - cursorWorldZ;
        const distSq = dx * dx + dz * dz;
        const dist = Math.sqrt(distSq);
        const gaussian = Math.exp(-distSq / 32);
        const ripple = Math.sin(dist * 0.85 - elapsedSec * 1.4) * 0.26;
        const cursorLift = cursorIntensity * gaussian * (1.75 + ripple);

        const y = ambientWave + cursorLift - 1.5;
        positions[i * 3 + 1] = y;

        // Color energy mapping + gentle softening near the top edge for navbar/headline contrast
        const normalizedHeight = THREE.MathUtils.clamp((ambientWave + 1.2) / 2.4, 0, 1);
        const rippleGlow = THREE.MathUtils.clamp(cursorIntensity * gaussian * 0.95, 0, 1);

        workColor.copy(cBase).lerp(cMid, normalizedHeight * 0.58);
        if (rippleGlow > 0.01) {
          workColor.lerp(cPeak, rippleGlow);
        }

        if (z < -20) {
          const horizonAtten = THREE.MathUtils.clamp((-20 - z) / 16, 0, 0.42);
          workColor.lerp(cHorizonFade, horizonAtten);
        }

        pointColors[i * 3] = workColor.r;
        pointColors[i * 3 + 1] = workColor.g;
        pointColors[i * 3 + 2] = workColor.b;
      }

      for (let e = 0; e < edgeIndices.length; e++) {
        const vertIdx = edgeIndices[e] * 3;
        linePositions[e * 3] = positions[vertIdx];
        linePositions[e * 3 + 1] = positions[vertIdx + 1];
        linePositions[e * 3 + 2] = positions[vertIdx + 2];
      }

      positionAttr.needsUpdate = true;
      colorAttr.needsUpdate = true;
      linePosAttr.needsUpdate = true;
      renderer.render(scene, camera);
    };

    if (prefersReducedMotion) {
      updateWaveFrame(0);
    } else {
      const animate = () => {
        if (!document.hidden) {
          const elapsed = (performance.now() - clockStart) * 0.001;
          updateWaveFrame(elapsed);
        }
        rafId = window.requestAnimationFrame(animate);
      };
      rafId = window.requestAnimationFrame(animate);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      window.removeEventListener('resize', handleResize);
      pointsGeometry.dispose();
      pointsMaterial.dispose();
      lineGeometry.dispose();
      lineMaterial.dispose();
      spriteTexture?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglFailed) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      data-testid="auth-bg-wave-3d"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 opacity-85"
    />
  );
}
