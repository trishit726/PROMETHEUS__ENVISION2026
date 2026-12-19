import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Edges, Environment, Lightformer, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import {
  ORBIT_RING_COMPACT,
  SATELLITE_SCALE_BOOST,
  SATELLITE_SPECULAR_BOOST,
  SOLAR_SHEEN_ENABLED,
  TRANSPARENT_SATELLITE_FRAME,
} from '../config';
import { SatelliteSvgFallback } from './SatelliteSvgFallback';

const TILT_X = (18 * Math.PI) / 180; // ~18 deg
const TILT_Z = (-25 * Math.PI) / 180; // ~25 deg

class CanvasErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return <SatelliteSvgFallback label="WEBGL UNAVAILABLE // SVG" />;
    }
    return this.props.children;
  }
}

/** Deterministic PRNG for procedural textures & starfield */
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * 512x512 MLI foil bumpMap + matching roughnessMap with directional crinkle
 * ridges and soft multi-scale noise so studio highlights break up realistically.
 */
function createMliFoilTextures() {
  const size = 512;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  if (bCtx && rCtx) {
    const rng = makeRng(704182);
    bCtx.fillStyle = '#6B6B6B';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#6B6B6B';
    rCtx.fillRect(0, 0, size, size);

    // Directional layered crinkle folds (primary axis + secondary cross creases)
    for (let i = 0; i < 240; i++) {
      const horiz = rng() > 0.35;
      const x0 = rng() * size;
      const y0 = rng() * size;
      const len = 40 + rng() * 140;
      const ang = horiz ? (rng() - 0.5) * 0.65 : Math.PI / 2 + (rng() - 0.5) * 0.7;
      const cx = x0 + Math.cos(ang) * (len * 0.5) + (rng() - 0.5) * 18;
      const cy = y0 + Math.sin(ang) * (len * 0.5) + (rng() - 0.5) * 18;
      const x1 = x0 + Math.cos(ang) * len;
      const y1 = y0 + Math.sin(ang) * len;

      const bright = rng() > 0.45;
      bCtx.strokeStyle = bright ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.26)';
      bCtx.lineWidth = 1.2 + rng() * 3.8;
      bCtx.beginPath();
      bCtx.moveTo(x0, y0);
      bCtx.quadraticCurveTo(cx, cy, x1, y1);
      bCtx.stroke();

      // Match ridges with tighter gloss (darker roughness) and valleys rougher
      rCtx.strokeStyle = bright ? 'rgba(26,26,26,0.34)' : 'rgba(212,212,212,0.26)';
      rCtx.lineWidth = 2 + rng() * 5;
      rCtx.beginPath();
      rCtx.moveTo(x0, y0);
      rCtx.quadraticCurveTo(cx, cy, x1, y1);
      rCtx.stroke();
    }

    // Broad quilted blanket puffs
    for (let i = 0; i < 42; i++) {
      const px = rng() * size;
      const py = rng() * size;
      const rad = 28 + rng() * 64;
      const g = bCtx.createRadialGradient(px, py, 2, px, py, rad);
      if (rng() > 0.5) {
        g.addColorStop(0, 'rgba(255,255,255,0.12)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
      } else {
        g.addColorStop(0, 'rgba(0,0,0,0.14)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
      }
      bCtx.fillStyle = g;
      bCtx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }

    // Subtle pixel micro-grain on bump map
    const bImg = bCtx.getImageData(0, 0, size, size);
    const rImg = rCtx.getImageData(0, 0, size, size);
    for (let i = 0; i < bImg.data.length; i += 4) {
      const n = (rng() - 0.5) * 20;
      const bv = Math.max(0, Math.min(255, bImg.data[i] + n));
      bImg.data[i] = bv;
      bImg.data[i + 1] = bv;
      bImg.data[i + 2] = bv;

      // Clamp roughness smoothly in [56, 178] (~0.22 - 0.70)
      const rv = Math.max(56, Math.min(178, rImg.data[i] - n * 0.6));
      rImg.data[i] = rv;
      rImg.data[i + 1] = rv;
      rImg.data[i + 2] = rv;
    }
    bCtx.putImageData(bImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1.5, 1.5);
  bumpMap.anisotropy = 4;
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(1.5, 1.5);
  roughnessMap.anisotropy = 4;
  roughnessMap.needsUpdate = true;

  return { bumpMap, roughnessMap };
}

/** Darker technical side panel with recessed seams & corner bolt dots (512x512) */
function createPanelTexture(isLight) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = isLight ? '#2A2A2A' : '#1A1A1A';
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = isLight ? '#111111' : '#0A0A0A';
    ctx.fillRect(28, 28, size - 56, size - 56);

    // Subtle crisp panel seam crosshairs
    ctx.strokeStyle = isLight ? '#6B6B6B' : '#2A2A2A';
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 28, size - 56, size - 56);
    ctx.beginPath();
    ctx.moveTo(28, 256);
    ctx.lineTo(484, 256);
    ctx.moveTo(256, 28);
    ctx.lineTo(256, 484);
    ctx.stroke();

    // Inner service hatch outline
    ctx.strokeStyle = isLight ? '#A3A3A3' : '#2A2A2A';
    ctx.lineWidth = 2;
    ctx.strokeRect(72, 300, 140, 128);

    // Corner bolt dots
    ctx.fillStyle = isLight ? '#D4D4D4' : '#A3A3A3';
    const pts = [
      [50, 50], [462, 50], [50, 462], [462, 462],
      [232, 50], [280, 50], [232, 462], [280, 462],
      [50, 232], [50, 280], [462, 232], [462, 280],
    ];
    for (const [bx, by] of pts) {
      ctx.beginPath();
      ctx.arc(bx, by, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** 256x256 solar cell-grid texture with deterministic per-cell brightness variation */
function createSolarCellTexture(isLight) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const rng = makeRng(isLight ? 9921 : 4182);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    const cols = 4;
    const rows = 8;
    const cw = size / cols;
    const ch = size / rows;

    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        // Subtle monochrome cell-to-cell tone variation
        const v = isLight ? Math.floor(14 + rng() * 24) : Math.floor(10 + rng() * 26);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);

        // Micro finger lines
        ctx.strokeStyle = isLight ? '#6B6B6B' : '#2A2A2A';
        ctx.lineWidth = 0.85;
        for (let k = 1; k < 4; k++) {
          const y = r * ch + (ch / 4) * k;
          ctx.beginPath();
          ctx.moveTo(c * cw + 3, y);
          ctx.lineTo((c + 1) * cw - 3, y);
          ctx.stroke();
        }
      }
    }

    // Main busbars
    ctx.strokeStyle = isLight ? '#A3A3A3' : '#6B6B6B';
    ctx.lineWidth = 1.6;
    for (let c = 0; c <= cols; c++) {
      ctx.beginPath();
      ctx.moveTo(c * cw, 0);
      ctx.lineTo(c * cw, size);
      ctx.stroke();
    }

    // Crisp outer rim
    ctx.strokeStyle = isLight ? '#000000' : '#D4D4D4';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, size - 4, size - 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** ~150 tiny monochrome stars with gentle twinkle */
function TwinklingStars({ isLight, reducedMotion }) {
  const count = 150;

  const { positions, baseColors, phases } = useMemo(() => {
    const rng = makeRng(418207);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const ph = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rng() - 0.5) * 14;
      pos[i * 3 + 1] = (rng() - 0.5) * 11;
      pos[i * 3 + 2] = -2.5 - rng() * 6;
      const b = isLight ? 0.14 + rng() * 0.22 : 0.45 + rng() * 0.55;
      col[i * 3] = b;
      col[i * 3 + 1] = b;
      col[i * 3 + 2] = b;
      ph[i] = rng() * Math.PI * 2;
    }
    return { positions: pos, baseColors: col, phases: ph };
  }, [isLight]);

  const geomRef = useRef(null);
  const colorArr = useMemo(() => new Float32Array(baseColors), [baseColors]);

  useFrame((state) => {
    if (reducedMotion || !geomRef.current) return;
    const attr = geomRef.current.getAttribute('color');
    if (!attr) return;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < count; i++) {
      const tw = 0.65 + 0.35 * Math.sin(t * 1.15 + phases[i]);
      attr.array[i * 3] = baseColors[i * 3] * tw;
      attr.array[i * 3 + 1] = baseColors[i * 3 + 1] * tw;
      attr.array[i * 3 + 2] = baseColors[i * 3 + 2] * tw;
    }
    attr.needsUpdate = true;
  });

  return (
    <points>
      <bufferGeometry ref={geomRef}>
        <bufferAttribute
          attach="attributes-position"
          count={count}
          array={positions}
          itemSize={3}
        />
        <bufferAttribute
          attach="attributes-color"
          count={count}
          array={colorArr}
          itemSize={3}
        />
      </bufferGeometry>
      <pointsMaterial
        vertexColors
        size={isLight ? 0.035 : 0.042}
        sizeAttenuation
        transparent
        opacity={isLight ? 0.48 : 0.85}
      />
    </points>
  );
}

/** Thin tilted orbit ring tightened to 3.35 * fitScale so dot never clips on mobile square frames */
function OrbitRing({ radius, isLight, reducedMotion }) {
  const dotRef = useRef(null);
  const color = isLight ? '#6B6B6B' : '#A3A3A3';
  const dotColor = isLight ? '#000000' : '#FFFFFF';

  useFrame((state) => {
    if (!dotRef.current) return;
    const angle = reducedMotion ? 0.6 : state.clock.elapsedTime * 0.28;
    dotRef.current.position.set(
      Math.cos(angle) * radius,
      Math.sin(angle) * radius,
      0
    );
  });

  return (
    <group rotation={[Math.PI * 0.39, -0.28, -0.35]}>
      <mesh>
        <torusGeometry args={[radius, 0.008, 6, 84]} />
        <meshBasicMaterial color={color} transparent opacity={0.45} />
      </mesh>
      <mesh ref={dotRef}>
        <sphereGeometry args={[0.042, 8, 8]} />
        <meshBasicMaterial color={dotColor} />
      </mesh>
    </group>
  );
}

/** Aerospace-grade procedural monochrome spacecraft (V3) */
function SpacecraftV3({
  isLight,
  pointerRef,
  dragRef,
  reducedMotion,
  hudRefs,
}) {
  const rootRef = useRef(null);
  const beaconMatRef = useRef(null);
  const sheenLightRef = useRef(null);
  const introRef = useRef(0);
  const hudTimerRef = useRef(0);

  const { viewport } = useThree();

  // Dynamic fit so full wingspan (~6.57 units) stays completely visible at every angle
  const fitScale = useMemo(() => {
    const minDim = Math.min(viewport.width, viewport.height);
    const boundingDiameter = 6.57;
    return THREE.MathUtils.clamp((minDim * 0.8) / boundingDiameter, 0.38, 0.8) * SATELLITE_SCALE_BOOST;
  }, [viewport.width, viewport.height]);

  const { bumpMap: foilBump, roughnessMap: foilRough } = useMemo(
    () => createMliFoilTextures(),
    []
  );
  const panelTex = useMemo(() => createPanelTexture(isLight), [isLight]);
  const solarTex = useMemo(() => createSolarCellTexture(isLight), [isLight]);

  useEffect(() => {
    return () => {
      foilBump.dispose();
      foilRough.dispose();
    };
  }, [foilBump, foilRough]);

  useEffect(() => {
    return () => {
      panelTex.dispose();
      solarTex.dispose();
    };
  }, [panelTex, solarTex]);

  // Multi-strand TubeGeometry wire harness routed along dish mast & wing booms
  const harnessGeoms = useMemo(() => {
    const mk = (pts, r = 0.008) =>
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, r, 5, false);

    return [
      // Dual parallel mast -> starboard SADM strands
      mk([
        new THREE.Vector3(0.11, 1.02, -0.02),
        new THREE.Vector3(0.16, 0.78, -0.14),
        new THREE.Vector3(0.42, 0.56, -0.22),
        new THREE.Vector3(0.58, 0.06, -0.08),
      ], 0.0085),
      mk([
        new THREE.Vector3(0.14, 1.0, -0.04),
        new THREE.Vector3(0.19, 0.76, -0.16),
        new THREE.Vector3(0.44, 0.54, -0.24),
        new THREE.Vector3(0.6, 0.04, -0.1),
      ], 0.007),
      // Port antenna deck -> port boom harness strand
      mk([
        new THREE.Vector3(-0.3, 0.9, -0.2),
        new THREE.Vector3(-0.44, 0.62, -0.16),
        new THREE.Vector3(-0.58, 0.05, -0.08),
      ], 0.008),
      // Cross-wing power lead stubs along booms
      mk([
        new THREE.Vector3(0.58, 0.04, -0.04),
        new THREE.Vector3(0.95, 0.02, -0.04),
      ], 0.007),
      mk([
        new THREE.Vector3(-0.58, 0.04, -0.04),
        new THREE.Vector3(-0.95, 0.02, -0.04),
      ], 0.007),
    ];
  }, []);

  useEffect(() => {
    return () => {
      harnessGeoms.forEach((g) => g.dispose());
    };
  }, [harnessGeoms]);

  // Stronger contrast monochrome palette for dark & light (#F2F2F2) modes
  const busColor = isLight ? '#6B6B6B' : '#A3A3A3';
  const tapeColor = isLight ? '#D4D4D4' : '#D4D4D4';
  const metalColor = isLight ? '#6B6B6B' : '#D4D4D4';
  const darkMetal = isLight ? '#1A1A1A' : '#2A2A2A';
  const edgeColor = isLight ? '#000000' : '#FFFFFF';
  const dishFront = isLight ? '#A3A3A3' : '#F2F2F2';
  const dishBack = isLight ? '#1A1A1A' : '#2A2A2A';
  const harnessColor = isLight ? '#111111' : '#D4D4D4';

  useFrame((state, rawDelta) => {
    if (!rootRef.current) return;
    const delta = Math.min(rawDelta, 0.05);
    const elapsed = state.clock.elapsedTime;

    // Soft intro scale 0.85 -> 1.0 over 1.2s
    if (reducedMotion) {
      introRef.current = 1;
    } else if (introRef.current < 1) {
      introRef.current = Math.min(1, introRef.current + delta / 1.2);
    }
    const introEase = 1 - Math.pow(1 - introRef.current, 3);
    rootRef.current.scale.setScalar(fitScale * (0.85 + 0.15 * introEase));

    // Faint diagonal specular sheen sweeping smoothly across solar panels as satellite rotates
    if (SOLAR_SHEEN_ENABLED && sheenLightRef.current && !reducedMotion) {
      const sweep = Math.sin(rootRef.current.rotation.y * 2 + elapsed * 0.45) * 4.5;
      sheenLightRef.current.position.set(sweep, 2.2, 4.2);
    }

    // Click-drag manual rotation vs slow auto Y rotation (~50s per turn)
    const drag = dragRef.current;
    const idleSec = (performance.now() - drag.lastInteractionMs) / 1000;
    const resumeBlend = drag.dragging ? 0 : THREE.MathUtils.clamp((idleSec - 3) / 1.5, 0, 1);

    if (drag.dragging) {
      rootRef.current.rotation.y += drag.deltaX * 0.008;
      rootRef.current.rotation.x = THREE.MathUtils.clamp(
        rootRef.current.rotation.x + drag.deltaY * 0.006,
        -0.95,
        1.1
      );
      drag.deltaX = 0;
      drag.deltaY = 0;
    } else if (!reducedMotion) {
      rootRef.current.rotation.y += ((Math.PI * 2 * delta) / 50) * resumeBlend;
      rootRef.current.position.y = Math.sin((elapsed * Math.PI * 2) / 6) * 0.09;
    } else {
      rootRef.current.position.y = 0;
    }

    // Damped mouse parallax around 18deg X / -25deg Z baseline tilt
    if (!drag.dragging && resumeBlend > 0) {
      const targetX = TILT_X + pointerRef.current.y * 0.16;
      const targetZ = TILT_Z + pointerRef.current.x * 0.11;
      const damp = (1 - Math.exp(-5 * delta)) * (0.25 + 0.75 * resumeBlend);
      rootRef.current.rotation.x += (targetX - rootRef.current.rotation.x) * damp;
      rootRef.current.rotation.z += (targetZ - rootRef.current.rotation.z) * damp;
    }

    // Beacon LED blinking every 2 seconds
    if (beaconMatRef.current) {
      const on = reducedMotion ? true : elapsed % 2 < 0.22;
      beaconMatRef.current.color.set(
        on ? (isLight ? '#000000' : '#FFFFFF') : (isLight ? '#A3A3A3' : '#2A2A2A')
      );
    }

    // Throttled corner HUD updates (~5 Hz)
    hudTimerRef.current += delta;
    if (hudTimerRef.current >= 0.2) {
      hudTimerRef.current = 0;
      const toDeg = (rad) => `${(((rad * 180) / Math.PI) % 360).toFixed(1).padStart(5, ' ')}°`;
      if (hudRefs.roll.current) hudRefs.roll.current.textContent = toDeg(rootRef.current.rotation.z);
      if (hudRefs.pitch.current) hudRefs.pitch.current.textContent = toDeg(rootRef.current.rotation.x);
      if (hudRefs.yaw.current) hudRefs.yaw.current.textContent = toDeg(rootRef.current.rotation.y);
    }
  });

  const segmentPositions = [1.08, 1.72, 2.36, 3.0];
  const dishRibAngles = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * Math.PI) / 4);

  return (
    <>
      {/* Moving faint monochrome sheen light sweeping solar cells */}
      {SOLAR_SHEEN_ENABLED ? (
        <directionalLight
          ref={sheenLightRef}
          position={[0, 2.2, 4.2]}
          intensity={isLight ? 0.38 : 0.55}
          color="#FFFFFF"
        />
      ) : null}

      {/* Tightened orbit ring (~8% smaller when ORBIT_RING_COMPACT) scaled with satellite + ~3% extra */}
      <OrbitRing
        radius={
          (ORBIT_RING_COMPACT ? 3.08 : 3.35) *
          fitScale *
          ((1 + (SATELLITE_SCALE_BOOST - 1) * 1.25) / SATELLITE_SCALE_BOOST)
        }
        isLight={isLight}
        reducedMotion={reducedMotion}
      />

      <group
        ref={rootRef}
        rotation={[TILT_X, -0.52, TILT_Z]}
        scale={fitScale * 0.85}
      >
        {/* Main rounded spacecraft bus with 512px directional MLI foil bump + roughness */}
        <RoundedBox args={[1.08, 1.38, 0.98]} radius={0.07} smoothness={3}>
          <meshStandardMaterial
            color={busColor}
            roughness={SATELLITE_SPECULAR_BOOST ? 0.95 : 1}
            roughnessMap={foilRough}
            metalness={0.82}
            bumpMap={foilBump}
            bumpScale={0.036}
          />
          <Edges threshold={24} color={edgeColor} />
        </RoundedBox>

        {/* Two thin raised horizontal Kapton-style tape bands wrapping bus */}
        {[-0.46, 0.46].map((by) => (
          <mesh key={by} position={[0, by, 0]}>
            <boxGeometry args={[1.1, 0.045, 1.0]} />
            <meshStandardMaterial color={tapeColor} roughness={0.38} metalness={0.65} />
          </mesh>
        ))}

        {/* Darker front & back technical panels with seams & bolts */}
        <mesh position={[0, 0, 0.5]}>
          <boxGeometry args={[0.88, 1.12, 0.028]} />
          <meshStandardMaterial map={panelTex} roughness={0.48} metalness={0.55} />
        </mesh>
        <mesh position={[0, 0, -0.5]}>
          <boxGeometry args={[0.88, 1.12, 0.028]} />
          <meshStandardMaterial map={panelTex} roughness={0.48} metalness={0.55} />
        </mesh>

        {/* Radiator ribs along front lower bay */}
        {[-0.42, -0.35, -0.28, -0.21, -0.14].map((ry) => (
          <mesh key={ry} position={[0, ry, 0.525]}>
            <boxGeometry args={[0.72, 0.022, 0.024]} />
            <meshStandardMaterial color={metalColor} roughness={0.28} metalness={0.86} />
          </mesh>
        ))}

        {/* S-band flat patch antenna (outer square + tiny inset radiating square) */}
        <group position={[0.28, -0.02, 0.522]}>
          <mesh>
            <boxGeometry args={[0.16, 0.16, 0.014]} />
            <meshStandardMaterial color={darkMetal} roughness={0.35} metalness={0.7} />
            <Edges threshold={25} color={edgeColor} />
          </mesh>
          <mesh position={[0, 0, 0.01]}>
            <boxGeometry args={[0.075, 0.075, 0.008]} />
            <meshStandardMaterial color={tapeColor} roughness={0.3} metalness={0.8} />
          </mesh>
        </group>

        {/* Optical sensor lens assembly on front face */}
        <group position={[-0.08, 0.22, 0.56]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh>
            <cylinderGeometry args={[0.17, 0.21, 0.16, 22]} />
            <meshStandardMaterial color={metalColor} roughness={0.26} metalness={0.9} />
            <Edges threshold={26} color={edgeColor} />
          </mesh>
          <mesh position={[0, 0.085, 0]}>
            <cylinderGeometry args={[0.13, 0.13, 0.02, 22]} />
            <meshStandardMaterial color="#000000" roughness={0.08} metalness={0.95} />
          </mesh>
          <mesh position={[0, 0.099, 0]}>
            <ringGeometry args={[0.118, 0.134, 22]} />
            <meshBasicMaterial color={edgeColor} side={THREE.DoubleSide} />
          </mesh>
        </group>

        {/* Top equipment deck */}
        <mesh position={[0, 0.725, 0]}>
          <boxGeometry args={[0.92, 0.08, 0.84]} />
          <meshStandardMaterial color={metalColor} roughness={0.34} metalness={0.8} />
          <Edges threshold={24} color={edgeColor} />
        </mesh>

        {/* 2 Star trackers with short angled sunshade baffles */}
        {[
          [-0.28, 0.79, 0.26, -0.35, 0, 0.25],
          [0.32, 0.79, -0.24, 0.3, 0, -0.22],
        ].map(([x, y, z, rx, ry, rz], idx) => (
          <group key={idx} position={[x, y, z]} rotation={[rx, ry, rz]}>
            <mesh position={[0, 0.07, 0]}>
              <cylinderGeometry args={[0.048, 0.042, 0.14, 12]} />
              <meshStandardMaterial color={darkMetal} roughness={0.36} metalness={0.78} />
            </mesh>
            {/* Flared sunshade baffle */}
            <mesh position={[0, 0.165, 0]}>
              <cylinderGeometry args={[0.072, 0.05, 0.09, 12, 1, true]} />
              <meshStandardMaterial
                color={metalColor}
                roughness={0.32}
                metalness={0.82}
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh position={[0, 0.142, 0]}>
              <cylinderGeometry args={[0.042, 0.042, 0.012, 12]} />
              <meshBasicMaterial color="#000000" />
            </mesh>
          </group>
        ))}

        {/* High-gain parabolic dish with darker recessed backing + 8 radial rear ribs */}
        <group position={[0.14, 0.76, 0]}>
          <mesh position={[0, 0.24, 0]}>
            <cylinderGeometry args={[0.025, 0.036, 0.48, 10]} />
            <meshStandardMaterial color={metalColor} roughness={0.32} metalness={0.85} />
          </mesh>
          <group position={[0, 0.5, 0]} rotation={[0.42, 0, -0.18]}>
            {/* Reflective inner parabolic face */}
            <mesh scale={[1, 0.32, 1]}>
              <sphereGeometry args={[0.38, 24, 10, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48]} />
              <meshStandardMaterial
                color={dishFront}
                roughness={0.34}
                metalness={0.58}
                side={THREE.BackSide}
              />
            </mesh>
            {/* Darker recessed structural backing shell */}
            <mesh scale={[1, 0.33, 1]} position={[0, -0.012, 0]}>
              <sphereGeometry args={[0.376, 24, 10, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48]} />
              <meshStandardMaterial
                color={dishBack}
                roughness={0.55}
                metalness={0.72}
                side={THREE.FrontSide}
              />
            </mesh>
            {/* Outer rim */}
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.008, 0]}>
              <torusGeometry args={[0.38, 0.01, 6, 32]} />
              <meshBasicMaterial color={edgeColor} />
            </mesh>
            {/* 8 radial rear ribs */}
            {dishRibAngles.map((ang, ri) => (
              <mesh
                key={ri}
                position={[Math.cos(ang) * 0.19, -0.095, Math.sin(ang) * 0.19]}
                rotation={[Math.sin(ang) * 0.25, -ang, -Math.cos(ang) * 0.25]}
              >
                <boxGeometry args={[0.34, 0.022, 0.012]} />
                <meshStandardMaterial color={metalColor} roughness={0.35} metalness={0.85} />
              </mesh>
            ))}
            {/* 3 angled feed-horn tripod struts */}
            {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((ang, i) => (
              <mesh
                key={i}
                position={[Math.cos(ang) * 0.14, 0.12, Math.sin(ang) * 0.14]}
                rotation={[Math.sin(ang) * 0.48, 0, -Math.cos(ang) * 0.48]}
              >
                <cylinderGeometry args={[0.008, 0.008, 0.3, 6]} />
                <meshStandardMaterial color={metalColor} roughness={0.3} metalness={0.85} />
              </mesh>
            ))}
            {/* Feed horn receiver */}
            <mesh position={[0, 0.24, 0]}>
              <cylinderGeometry args={[0.04, 0.024, 0.07, 10]} />
              <meshStandardMaterial color={darkMetal} roughness={0.3} metalness={0.85} />
            </mesh>
          </group>
        </group>

        {/* Whip antenna + blinking white beacon LED */}
        <group position={[-0.32, 0.76, -0.22]} rotation={[0.06, 0, 0.2]}>
          <mesh position={[0, 0.38, 0]}>
            <cylinderGeometry args={[0.008, 0.014, 0.76, 8]} />
            <meshStandardMaterial color={metalColor} roughness={0.28} metalness={0.9} />
          </mesh>
          <mesh position={[0, 0.77, 0]}>
            <sphereGeometry args={[0.026, 8, 8]} />
            <meshBasicMaterial ref={beaconMatRef} color={isLight ? '#000000' : '#FFFFFF'} />
          </mesh>
        </group>

        {/* Multi-strand TubeGeometry wire harness bundle */}
        {harnessGeoms.map((geom, i) => (
          <mesh key={i} geometry={geom}>
            <meshStandardMaterial color={harnessColor} roughness={0.42} metalness={0.75} />
          </mesh>
        ))}

        {/* 4 RCS thruster quads at bus corners */}
        {[
          [-0.56, 0.52, 0.42],
          [0.56, 0.52, 0.42],
          [-0.56, -0.52, -0.42],
          [0.56, -0.52, -0.42],
        ].map(([x, y, z], idx) => (
          <group key={idx} position={[x, y, z]}>
            <mesh>
              <boxGeometry args={[0.09, 0.09, 0.09]} />
              <meshStandardMaterial color={darkMetal} roughness={0.4} metalness={0.8} />
            </mesh>
            {[-0.03, 0.03].map((oy) => (
              <mesh
                key={oy}
                position={[x < 0 ? -0.055 : 0.055, oy, 0]}
                rotation={[0, 0, x < 0 ? Math.PI / 2 : -Math.PI / 2]}
              >
                <coneGeometry args={[0.018, 0.045, 6]} />
                <meshStandardMaterial color={metalColor} roughness={0.3} metalness={0.85} />
              </mesh>
            ))}
          </group>
        ))}

        {/* 2 Rear main engine nozzles */}
        {[-0.27, 0.27].map((tx) => (
          <group key={tx} position={[tx, -0.82, 0]}>
            <mesh>
              <cylinderGeometry args={[0.072, 0.14, 0.28, 16]} />
              <meshStandardMaterial color={darkMetal} roughness={0.35} metalness={0.88} />
              <Edges threshold={26} color={edgeColor} />
            </mesh>
            <mesh position={[0, -0.142, 0]}>
              <cylinderGeometry args={[0.11, 0.11, 0.02, 16]} />
              <meshBasicMaterial color="#000000" />
            </mesh>
          </group>
        ))}

        {/* Left & Right 4-segment Solar Wings with cylindrical SADM motor housings */}
        {[-1, 1].map((side) => (
          <group key={side}>
            {/* Cylindrical Solar Array Drive Mechanism (SADM) motor housing */}
            <mesh position={[side * 0.56, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.095, 0.095, 0.14, 16]} />
              <meshStandardMaterial color={darkMetal} roughness={0.32} metalness={0.86} />
              <Edges threshold={28} color={edgeColor} />
            </mesh>
            {/* Collar flange ring sealing bus interface */}
            <mesh position={[side * 0.51, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.105, 0.014, 6, 18]} />
              <meshStandardMaterial color={metalColor} roughness={0.28} metalness={0.9} />
            </mesh>
            {/* Outer bearing collar ring */}
            <mesh position={[side * 0.63, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.072, 0.011, 6, 16]} />
              <meshStandardMaterial color={metalColor} roughness={0.28} metalness={0.9} />
            </mesh>
            {/* Root boom */}
            <mesh position={[side * 0.72, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.028, 0.028, 0.28, 10]} />
              <meshStandardMaterial color={metalColor} roughness={0.3} metalness={0.85} />
            </mesh>
            {/* Twin longitudinal truss struts spanning all 4 segments */}
            <mesh position={[side * 2.04, 0.33, -0.026]}>
              <boxGeometry args={[2.56, 0.022, 0.022]} />
              <meshStandardMaterial color={metalColor} roughness={0.32} metalness={0.85} />
            </mesh>
            <mesh position={[side * 2.04, -0.33, -0.026]}>
              <boxGeometry args={[2.56, 0.022, 0.022]} />
              <meshStandardMaterial color={metalColor} roughness={0.32} metalness={0.85} />
            </mesh>

            {/* 4 segmented panels with crisp hinge gaps */}
            {segmentPositions.map((px, si) => (
              <group key={si} position={[side * px, 0, 0]}>
                <mesh>
                  <boxGeometry args={[0.57, 0.84, 0.032]} />
                  <meshStandardMaterial
                    map={solarTex}
                    color="#FFFFFF"
                    roughness={0.26}
                    metalness={0.68}
                  />
                  {si === 3 ? <Edges threshold={24} color={edgeColor} /> : null}
                </mesh>
                {si < 3 ? (
                  <>
                    <mesh position={[side * 0.32, 0.22, 0]}>
                      <boxGeometry args={[0.07, 0.04, 0.04]} />
                      <meshStandardMaterial color={metalColor} roughness={0.3} metalness={0.88} />
                    </mesh>
                    <mesh position={[side * 0.32, -0.22, 0]}>
                      <boxGeometry args={[0.07, 0.04, 0.04]} />
                      <meshStandardMaterial color={metalColor} roughness={0.3} metalness={0.88} />
                    </mesh>
                  </>
                ) : null}
              </group>
            ))}
          </group>
        ))}
      </group>
    </>
  );
}

/**
 * Aerospace-detail monochrome 3D satellite (V3) with 512px directional MLI
 * foil bump+roughness maps, TubeGeometry harness, cylindrical SADM housings,
 * ribbed dish backing, S-band patch antenna, sunshade baffles, and tightened
 * mobile-safe orbit ring.
 */
function TransparentClear({ active }) {
  const { gl, scene } = useThree();
  useEffect(() => {
    if (active) {
      scene.background = null;
      gl.setClearColor(0x000000, 0);
    }
  }, [active, gl, scene]);
  return null;
}

export default function SatelliteCanvasV3({ theme = 'dark' }) {
  const isLight = theme === 'light';
  const containerRef = useRef(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const dragRef = useRef({
    dragging: false,
    lastX: 0,
    lastY: 0,
    deltaX: 0,
    deltaY: 0,
    lastInteractionMs: -10000,
  });
  const rollRef = useRef(null);
  const pitchRef = useRef(null);
  const yawRef = useRef(null);

  const [inView, setInView] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [fadedIn, setFadedIn] = useState(false);

  const hudRefs = useMemo(
    () => ({ roll: rollRef, pitch: pitchRef, yaw: yawRef }),
    []
  );

  useEffect(() => {
    const rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setReducedMotion(rm);
    const id = window.requestAnimationFrame(() => setFadedIn(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handleMove = (e) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    pointerRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerRef.current.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;

    if (dragRef.current.dragging) {
      dragRef.current.deltaX += e.clientX - dragRef.current.lastX;
      dragRef.current.deltaY += e.clientY - dragRef.current.lastY;
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;
      dragRef.current.lastInteractionMs = performance.now();
    }
  };

  const handlePointerDown = (e) => {
    dragRef.current.dragging = true;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    dragRef.current.lastInteractionMs = performance.now();
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerEnd = () => {
    if (dragRef.current.dragging) {
      dragRef.current.dragging = false;
      dragRef.current.lastInteractionMs = performance.now();
    }
  };

  if (contextLost) {
    return <SatelliteSvgFallback label="CONTEXT LOST // SVG" />;
  }

  const bgHex = isLight ? '#F2F2F2' : '#000000';
  const useTransparent = TRANSPARENT_SATELLITE_FRAME && !isLight;
  const hudClass = isLight ? 'text-ash' : 'text-silver';

  return (
    <div
      ref={containerRef}
      onPointerMove={handleMove}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerLeave={() => {
        pointerRef.current.x = 0;
        pointerRef.current.y = 0;
        handlePointerEnd();
      }}
      className="relative h-full w-full select-none touch-pan-y"
      style={{
        backgroundColor: useTransparent ? 'transparent' : bgHex,
        opacity: reducedMotion || fadedIn ? 1 : 0,
        transition: reducedMotion ? 'none' : 'opacity 1.2s ease-out',
      }}
    >
      {/* Subtle monochrome corner HUD labels */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute left-3 top-2.5 z-10 font-mono text-[9px] uppercase tracking-[0.12em] tabular ${hudClass}`}
      >
        <div>ROLL  <span ref={rollRef}>-25.0°</span></div>
        <div>PITCH <span ref={pitchRef}> 18.0°</span></div>
      </div>
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute right-3 top-2.5 z-10 text-right font-mono text-[9px] uppercase tracking-[0.12em] tabular ${hudClass}`}
      >
        <div>YAW <span ref={yawRef}>-29.8°</span></div>
        <div>MODE 3-AXIS</div>
      </div>

      <CanvasErrorBoundary>
        <Suspense fallback={<SatelliteSvgFallback label="INITIALIZING V3..." />}>
          <Canvas
            dpr={[1, 1.5]}
            frameloop={inView ? 'always' : 'demand'}
            camera={{ position: [0, 0.2, 9.0], fov: 30 }}
            gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
            style={{ background: useTransparent ? 'transparent' : bgHex }}
            onCreated={({ gl }) => {
              if (useTransparent) {
                gl.setClearColor(0x000000, 0);
              }
              const canvas = gl.domElement;
              const onLost = (ev) => {
                ev.preventDefault();
                setContextLost(true);
              };
              canvas.addEventListener('webglcontextlost', onLost, false);
            }}
          >
            {!useTransparent ? <color attach="background" args={[bgHex]} /> : null}
            <TransparentClear active={useTransparent} />

            {/* Studio monochrome reflections */}
            <Environment resolution={128} frames={1}>
              <Lightformer
                form="rect"
                intensity={SATELLITE_SPECULAR_BOOST ? 3.22 : 2.8}
                color="#FFFFFF"
                position={[-5, 4, 4]}
                scale={[6, 4, 1]}
                target={[0, 0, 0]}
              />
              <Lightformer
                form="rect"
                intensity={SATELLITE_SPECULAR_BOOST ? 2.53 : 2.2}
                color="#D4D4D4"
                position={[0, 1, -6]}
                scale={[10, 1.4, 1]}
                target={[0, 0, 0]}
              />
              <Lightformer
                form="circle"
                intensity={SATELLITE_SPECULAR_BOOST ? 4.6 : 4.0}
                color="#FFFFFF"
                position={[4, 3, 5]}
                scale={[1.4, 1.4, 1]}
                target={[0, 0, 0]}
              />
              <Lightformer
                form="rect"
                intensity={SATELLITE_SPECULAR_BOOST ? 1.04 : 0.9}
                color="#A3A3A3"
                position={[0, -5, 2]}
                scale={[10, 5, 1]}
                target={[0, 0, 0]}
              />
            </Environment>

            <ambientLight intensity={isLight ? 0.42 : 0.22} color="#FFFFFF" />
            <directionalLight position={[5, 4.5, 6]} intensity={2.4} color="#FFFFFF" />
            <directionalLight position={[-5, -2, 3]} intensity={0.85} color="#A3A3A3" />
            <directionalLight position={[-4, 2, -5]} intensity={1.35} color="#D4D4D4" />

            <TwinklingStars isLight={isLight} reducedMotion={reducedMotion} />
            <SpacecraftV3
              isLight={isLight}
              pointerRef={pointerRef}
              dragRef={dragRef}
              reducedMotion={reducedMotion}
              hudRefs={hudRefs}
            />
          </Canvas>
        </Suspense>
      </CanvasErrorBoundary>
    </div>
  );
}
