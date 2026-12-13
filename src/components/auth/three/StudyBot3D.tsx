import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export type StudyBotMood = 'idle' | 'googleHover' | 'guestHover' | 'signInPulse';

interface StudyBot3DProps {
  isDark: boolean;
  mood: StudyBotMood;
  className?: string;
}

export function StudyBot3D({ isDark, mood, className = '' }: StudyBot3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;
  const moodRef = useRef<StudyBotMood>(mood);
  moodRef.current = mood;
  const clickSpinRef = useRef(0);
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

    const width = container.clientWidth || 240;
    const height = container.clientHeight || 160;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / Math.max(height, 1), 0.1, 40);
    camera.position.set(0, 0.45, 5.4);
    camera.lookAt(0, 0.1, 0);

    // Studio Lighting (key + warm/crimson rim + soft fill)
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x27272a, 1.35);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
    keyLight.position.set(3.2, 4.5, 4.5);
    scene.add(keyLight);

    const crimsonRimLight = new THREE.PointLight(0xf43f5e, 3.2, 12);
    crimsonRimLight.position.set(-2.6, 1.4, 2.2);
    scene.add(crimsonRimLight);

    const coolRimLight = new THREE.PointLight(0x38bdf8, 2.2, 10);
    coolRimLight.position.set(2.8, 0.8, 1.6);
    scene.add(coolRimLight);

    // Materials (adapted dynamically for dark vs light mode)
    const shellMaterial = new THREE.MeshStandardMaterial({
      color: isDarkRef.current ? 0x27272f : 0xf4f4f8,
      metalness: 0.35,
      roughness: 0.28,
    });
    const trimMaterial = new THREE.MeshStandardMaterial({
      color: isDarkRef.current ? 0x3f3f4c : 0xd4d4e0,
      metalness: 0.65,
      roughness: 0.22,
    });
    const visorMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x09090d,
      metalness: 0.15,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const eyeGlowMaterial = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
    });
    const accentGlowMaterial = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
    });
    const orbitRingMaterial = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.48,
    });
    const noteCardMaterial = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });

    // Root figure group
    const botRoot = new THREE.Group();
    scene.add(botRoot);

    // Sleek floating body torso
    const bodyGroup = new THREE.Group();
    botRoot.add(bodyGroup);

    const torsoGeo = new THREE.CapsuleGeometry(0.56, 0.38, 12, 24);
    const torsoMesh = new THREE.Mesh(torsoGeo, shellMaterial);
    torsoMesh.position.y = -0.52;
    bodyGroup.add(torsoMesh);

    const collarGeo = new THREE.TorusGeometry(0.46, 0.065, 12, 32);
    const collarMesh = new THREE.Mesh(collarGeo, trimMaterial);
    collarMesh.rotation.x = Math.PI / 2;
    collarMesh.position.y = -0.1;
    bodyGroup.add(collarMesh);

    // Chest Play badge (signature YouTube study emblem)
    const chestBadgeGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.08, 24);
    const chestBadge = new THREE.Mesh(chestBadgeGeo, trimMaterial);
    chestBadge.rotation.x = Math.PI / 2;
    chestBadge.position.set(0, -0.45, 0.54);
    bodyGroup.add(chestBadge);

    const playTriShape = new THREE.Shape();
    playTriShape.moveTo(-0.065, -0.075);
    playTriShape.lineTo(0.095, 0);
    playTriShape.lineTo(-0.065, 0.075);
    playTriShape.closePath();
    const playTriGeo = new THREE.ShapeGeometry(playTriShape);
    const playTriMesh = new THREE.Mesh(playTriGeo, accentGlowMaterial);
    playTriMesh.position.set(0.01, -0.45, 0.585);
    bodyGroup.add(playTriMesh);

    // Cute tiny arms gently poised
    const armGeo = new THREE.CapsuleGeometry(0.11, 0.28, 8, 14);
    const leftArm = new THREE.Mesh(armGeo, trimMaterial);
    leftArm.position.set(-0.74, -0.48, 0.06);
    leftArm.rotation.z = 0.28;
    bodyGroup.add(leftArm);

    const rightArm = new THREE.Mesh(armGeo, trimMaterial);
    rightArm.position.set(0.74, -0.48, 0.06);
    rightArm.rotation.z = -0.28;
    bodyGroup.add(rightArm);

    // Head group (smoothly tracks mouse cursor)
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.56, 0);
    botRoot.add(headGroup);

    const headGeo = new THREE.SphereGeometry(0.78, 32, 24);
    headGeo.scale(1.12, 0.9, 0.92);
    const headMesh = new THREE.Mesh(headGeo, shellMaterial);
    headGroup.add(headMesh);

    // Sleek glossy glass visor face
    const visorGeo = new THREE.SphereGeometry(0.68, 28, 20, -Math.PI * 0.36, Math.PI * 0.72, Math.PI * 0.26, Math.PI * 0.48);
    visorGeo.scale(1.12, 0.92, 0.94);
    const visorMesh = new THREE.Mesh(visorGeo, visorMaterial);
    visorMesh.rotation.y = Math.PI * 0.5;
    visorMesh.position.z = 0.14;
    headGroup.add(visorMesh);

    // Expressive eyes group inside visor
    const eyesGroup = new THREE.Group();
    eyesGroup.position.set(0, 0.03, 0.72);
    headGroup.add(eyesGroup);

    const eyeGeo = new THREE.CapsuleGeometry(0.072, 0.11, 8, 16);
    const leftEye = new THREE.Mesh(eyeGeo, eyeGlowMaterial);
    leftEye.position.set(-0.22, 0, 0);
    eyesGroup.add(leftEye);

    const rightEye = new THREE.Mesh(eyeGeo, eyeGlowMaterial);
    rightEye.position.set(0.22, 0, 0);
    eyesGroup.add(rightEye);

    // Side study headphone earcups
    const earGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.14, 24);
    const earRingGeo = new THREE.TorusGeometry(0.2, 0.028, 8, 24);

    const leftEar = new THREE.Mesh(earGeo, trimMaterial);
    leftEar.rotation.z = Math.PI / 2;
    leftEar.position.set(-0.88, 0.02, 0);
    headGroup.add(leftEar);

    const leftEarRing = new THREE.Mesh(earRingGeo, accentGlowMaterial);
    leftEarRing.rotation.y = Math.PI / 2;
    leftEarRing.position.set(-0.96, 0.02, 0);
    headGroup.add(leftEarRing);

    const rightEar = new THREE.Mesh(earGeo, trimMaterial);
    rightEar.rotation.z = Math.PI / 2;
    rightEar.position.set(0.88, 0.02, 0);
    headGroup.add(rightEar);

    const rightEarRing = new THREE.Mesh(earRingGeo, accentGlowMaterial);
    rightEarRing.rotation.y = Math.PI / 2;
    rightEarRing.position.set(0.96, 0.02, 0);
    headGroup.add(rightEarRing);

    // Top focus antenna + glowing beacon orb
    const stemGeo = new THREE.CylinderGeometry(0.032, 0.04, 0.34, 12);
    const stemMesh = new THREE.Mesh(stemGeo, trimMaterial);
    stemMesh.position.set(0, 0.82, 0);
    headGroup.add(stemMesh);

    const orbGeo = new THREE.SphereGeometry(0.105, 16, 16);
    const orbMesh = new THREE.Mesh(orbGeo, accentGlowMaterial);
    orbMesh.position.set(0, 1.02, 0);
    headGroup.add(orbMesh);

    // Orbiting focus ring & floating mini study notebook tablet
    const orbitGroup = new THREE.Group();
    orbitGroup.position.set(0, -0.2, 0);
    botRoot.add(orbitGroup);

    const orbitTorusGeo = new THREE.TorusGeometry(1.36, 0.022, 10, 64);
    const orbitTorus = new THREE.Mesh(orbitTorusGeo, orbitRingMaterial);
    orbitTorus.rotation.x = Math.PI * 0.42;
    orbitTorus.rotation.y = 0.25;
    orbitGroup.add(orbitTorus);

    const notebookGeo = new THREE.BoxGeometry(0.28, 0.22, 0.04);
    const notebookMesh = new THREE.Mesh(notebookGeo, noteCardMaterial);
    notebookMesh.position.set(1.25, 0.22, 0.38);
    notebookMesh.rotation.set(0.2, -0.5, 0.18);
    orbitGroup.add(notebookMesh);

    // Global pointer tracking relative to the bot's screen rect
    let targetLookX = 0;
    let targetLookY = 0;
    let currentLookX = 0;
    let currentLookY = 0;
    let bounceBoost = 0;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = (e.clientX - cx) / Math.max(window.innerWidth * 0.45, 220);
      const dy = (e.clientY - cy) / Math.max(window.innerHeight * 0.45, 220);
      targetLookX = THREE.MathUtils.clamp(dx, -1, 1);
      targetLookY = THREE.MathUtils.clamp(dy, -1, 1);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const handleResize = () => {
      const w = container.clientWidth || 240;
      const h = Math.max(container.clientHeight || 160, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    const startTime = performance.now();
    let nextBlinkTime = 2.8;
    let blinkProgress = 0;
    let rafId = 0;

    const baseEyeColor = new THREE.Color(0x38bdf8);
    const googleEyeColor = new THREE.Color(0x34d399);
    const guestEyeColor = new THREE.Color(0xfbbf24);
    const activeEyeColor = new THREE.Color(0x38bdf8);

    const renderFrame = (elapsed: number, dt: number) => {
      const dark = isDarkRef.current;
      shellMaterial.color.setHex(dark ? 0x262630 : 0xffffff);
      trimMaterial.color.setHex(dark ? 0x454556 : 0xd4d4e0);

      const currentMood = moodRef.current;
      const desiredEyeColor =
        currentMood === 'googleHover' || currentMood === 'signInPulse'
          ? googleEyeColor
          : currentMood === 'guestHover'
            ? guestEyeColor
            : baseEyeColor;
      activeEyeColor.lerp(desiredEyeColor, 0.14);
      eyeGlowMaterial.color.copy(activeEyeColor);

      const excitedTarget =
        currentMood === 'googleHover' || currentMood === 'signInPulse'
          ? 1
          : currentMood === 'guestHover'
            ? 0.5
            : 0;
      bounceBoost += (excitedTarget - bounceBoost) * 0.1;

      // Smooth cursor head + eye tracking
      currentLookX += (targetLookX - currentLookX) * 0.1;
      currentLookY += (targetLookY - currentLookY) * 0.1;

      const hoverBob = Math.sin(elapsed * (2.1 + bounceBoost * 2.2)) * (0.08 + bounceBoost * 0.05);
      const nodBias = currentMood === 'googleHover' ? Math.sin(elapsed * 7) * 0.07 : 0;

      // Handle cheerful 360 click spin decay
      let spinAngle = 0;
      if (clickSpinRef.current > 0.005) {
        spinAngle = clickSpinRef.current;
        clickSpinRef.current = Math.max(0, clickSpinRef.current - dt * 6.5);
      }

      botRoot.position.y = hoverBob + bounceBoost * 0.1 + (clickSpinRef.current > 0 ? 0.15 : 0);
      botRoot.rotation.y = currentLookX * 0.18 + spinAngle;

      headGroup.rotation.y = currentLookX * 0.48;
      headGroup.rotation.x = currentLookY * 0.28 + nodBias;
      headGroup.rotation.z = -currentLookX * 0.08;

      eyesGroup.position.x = currentLookX * 0.09;
      eyesGroup.position.y = 0.03 - currentLookY * 0.06;

      // Natural blinking cycle
      if (elapsed >= nextBlinkTime) {
        blinkProgress = 1;
        nextBlinkTime = elapsed + 3.4 + (elapsed % 1.9);
      }
      if (blinkProgress > 0) {
        blinkProgress = Math.max(0, blinkProgress - dt * 6.8);
        const blinkScaleY = 1 - Math.sin(blinkProgress * Math.PI) * 0.88;
        leftEye.scale.y = blinkScaleY;
        rightEye.scale.y = blinkScaleY;
      } else {
        const happySquint = currentMood === 'googleHover' ? 1.12 : 1;
        leftEye.scale.y = happySquint;
        rightEye.scale.y = happySquint;
      }

      // Orbiting notebook ring & glowing accents
      orbitGroup.rotation.y = elapsed * (0.65 + bounceBoost * 0.6);
      orbitGroup.rotation.z = Math.sin(elapsed * 1.1) * 0.12;
      notebookMesh.rotation.y = -elapsed * 0.9;
      leftArm.rotation.z = 0.28 + Math.sin(elapsed * 2.1) * 0.06 + bounceBoost * 0.22;
      rightArm.rotation.z = -0.28 - Math.sin(elapsed * 2.1) * 0.06 - bounceBoost * 0.22;

      const orbScale = 1 + Math.sin(elapsed * 4) * 0.1 + bounceBoost * 0.2;
      orbMesh.scale.setScalar(orbScale);

      renderer.render(scene, camera);
    };

    if (prefersReducedMotion) {
      renderFrame(0, 0.016);
    } else {
      let prev = performance.now();
      const animate = () => {
        const now = performance.now();
        const dt = Math.min((now - prev) * 0.001, 0.08);
        prev = now;
        if (!document.hidden) {
          renderFrame((now - startTime) * 0.001, dt);
        }
        rafId = window.requestAnimationFrame(animate);
      };
      rafId = window.requestAnimationFrame(animate);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      resizeObserver.disconnect();
      torsoGeo.dispose();
      collarGeo.dispose();
      chestBadgeGeo.dispose();
      playTriGeo.dispose();
      armGeo.dispose();
      headGeo.dispose();
      visorGeo.dispose();
      eyeGeo.dispose();
      earGeo.dispose();
      earRingGeo.dispose();
      stemGeo.dispose();
      orbGeo.dispose();
      orbitTorusGeo.dispose();
      notebookGeo.dispose();
      shellMaterial.dispose();
      trimMaterial.dispose();
      visorMaterial.dispose();
      eyeGlowMaterial.dispose();
      accentGlowMaterial.dispose();
      orbitRingMaterial.dispose();
      noteCardMaterial.dispose();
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
      role="button"
      tabIndex={0}
      data-testid="study-bot-3d"
      aria-label="Interactive 3D study companion"
      title="Your quiet study companion — click for a spin!"
      onClick={() => {
        clickSpinRef.current = Math.PI * 2;
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          clickSpinRef.current = Math.PI * 2;
        }
      }}
      className={`cursor-pointer select-none focus:outline-none ${className}`}
    />
  );
}
