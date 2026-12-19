import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Edges, Environment, Lightformer, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { SOLAR_SHEEN_ENABLED, V2_DISH_RIBS, V2_FOIL_BUMP_512, V2_TUBE_HARNESS } from '../config';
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

/** Foil-like crinkled monochrome bump map for spacecraft bus */
function createFoilBumpTexture() {
  const size = V2_FOIL_BUMP_512 ? 512 : 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const rng = makeRng(1047);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);

    if (V2_FOIL_BUMP_512) {
      // Soft, irregular organic crinkle folds and quilted blanket puffs
      for (let i = 0; i < 220; i++) {
        const x0 = rng() * size;
        const y0 = rng() * size;
        const len = 36 + rng() * 120;
        const ang = rng() * Math.PI * 2;
        const cx = x0 + Math.cos(ang) * (len * 0.5) + (rng() - 0.5) * 28;
        const cy = y0 + Math.sin(ang) * (len * 0.5) + (rng() - 0.5) * 28;
        const x1 = x0 + Math.cos(ang) * len;
        const y1 = y0 + Math.sin(ang) * len;

        ctx.strokeStyle = rng() > 0.45 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.18)';
        ctx.lineWidth = 1.5 + rng() * 4.5;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx, cy, x1, y1);
        ctx.stroke();
      }

      for (let i = 0; i < 36; i++) {
        const px = rng() * size;
        const py = rng() * size;
        const rad = 28 + rng() * 64;
        const g = ctx.createRadialGradient(px, py, 2, px, py, rad);
        g.addColorStop(0, rng() > 0.5 ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.12)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
      }
    } else {
      // Legacy 256px faceted foil triangles
      for (let i = 0; i < 420; i++) {
        const cx = rng() * size;
        const cy = rng() * size;
        const r = 8 + rng() * 22;
        const tone = Math.floor(70 + rng() * 120);
        ctx.fillStyle = `rgb(${tone},${tone},${tone})`;
        ctx.beginPath();
        ctx.moveTo(cx + (rng() - 0.5) * r, cy + (rng() - 0.5) * r);
        ctx.lineTo(cx + (rng() - 0.5) * r, cy + (rng() - 0.5) * r);
        ctx.lineTo(cx + (rng() - 0.5) * r, cy + (rng() - 0.5) * r);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Fine micro-grain pass
    const img = ctx.getImageData(0, 0, size, size);
    const grainAmp = V2_FOIL_BUMP_512 ? 22 : 32;
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (rng() - 0.5) * grainAmp;
      const v = Math.max(0, Math.min(255, img.data[i] + n));
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}

/** Darker technical side panel with seams & corner bolt dots */
function createPanelTexture(isLight) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = isLight ? '#2A2A2A' : '#1A1A1A';
    ctx.fillRect(0, 0, 256, 256);

    // Inner recessed plate
    ctx.fillStyle = isLight ? '#1A1A1A' : '#111111';
    ctx.fillRect(14, 14, 228, 228);

    // Seam lines
    ctx.strokeStyle = isLight ? '#6B6B6B' : '#2A2A2A';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, 228, 228);
    ctx.beginPath();
    ctx.moveTo(14, 128);
    ctx.lineTo(242, 128);
    ctx.moveTo(128, 14);
    ctx.lineTo(128, 242);
    ctx.stroke();

    // Corner bolt dots
    ctx.fillStyle = isLight ? '#D4D4D4' : '#A3A3A3';
    const pts = [
      [26, 26], [230, 26], [26, 230], [230, 230],
      [116, 26], [140, 26], [116, 230], [140, 230],
      [26, 116], [26, 140], [230, 116], [230, 140],
    ];
    for (const [bx, by] of pts) {
      ctx.beginPath();
      ctx.arc(bx, by, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Fine solar cell-grid texture per wing segment */
function createSolarCellTexture(isLight) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = isLight ? '#111111' : '#0A0A0A';
    ctx.fillRect(0, 0, 256, 256);

    const cols = 4;
    const rows = 8;
    const cw = 256 / cols;
    const ch = 256 / rows;

    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        ctx.fillStyle = (c + r) % 2 === 0
          ? (isLight ? '#1A1A1A' : '#111111')
          : (isLight ? '#2A2A2A' : '#1A1A1A');
        ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);

        // Micro finger lines inside each cell
        ctx.strokeStyle = isLight ? '#6B6B6B' : '#2A2A2A';
        ctx.lineWidth = 1;
        for (let k = 1; k < 4; k++) {
          const y = r * ch + (ch / 4) * k;
          ctx.beginPath();
          ctx.moveTo(c * cw + 3, y);
          ctx.lineTo((c + 1) * cw - 3, y);
          ctx.stroke();
        }
      }
    }

    // Main silver busbars
    ctx.strokeStyle = isLight ? '#A3A3A3' : '#6B6B6B';
    ctx.lineWidth = 1.5;
    for (let c = 0; c <= cols; c++) {
      ctx.beginPath();
      ctx.moveTo(c * cw, 0);
      ctx.lineTo(c * cw, 256);
      ctx.stroke();
    }

    // Crisp outer rim
    ctx.strokeStyle = isLight ? '#000000' : '#D4D4D4';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 252);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** ~150 tiny monochrome stars with gentle twinkle */
function TwinklingStars({ isLight, reducedMotion }) {
  const matRef = useRef(null);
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
      const b = isLight ? 0.15 + rng() * 0.25 : 0.45 + rng() * 0.55;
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
        ref={matRef}
        vertexColors
        size={isLight ? 0.036 : 0.042}
        sizeAttenuation
        transparent
        opacity={isLight ? 0.5 : 0.85}
      />
    </points>
  );
}

/** Thin tilted orbit ring with a small dot travelling along it */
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
        <torusGeometry args={[radius, 0.008, 6, 96]} />
        <meshBasicMaterial color={color} transparent opacity={0.45} />
      </mesh>
      <mesh ref={dotRef}>
        <sphereGeometry args={[0.045, 10, 10]} />
        <meshBasicMaterial color={dotColor} />
      </mesh>
    </group>
  );
}

/** Detailed procedural spacecraft with dynamic framing and throttled HUD updates */
function SpacecraftV2({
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

  // Compute safe framing scale so full wingspan (~6.5 units) fits ~70% at any Y rotation
  const fitScale = useMemo(() => {
    const minDim = Math.min(viewport.width, viewport.height);
    const boundingDiameter = 6.5;
    return THREE.MathUtils.clamp((minDim * 0.82) / boundingDiameter, 0.38, 0.82);
  }, [viewport.width, viewport.height]);

  const foilBump = useMemo(() => createFoilBumpTexture(), []);
  const panelTex = useMemo(() => createPanelTexture(isLight), [isLight]);
  const solarTex = useMemo(() => createSolarCellTexture(isLight), [isLight]);

  useEffect(() => {
    return () => {
      foilBump.dispose();
    };
  }, [foilBump]);

  useEffect(() => {
    return () => {
      panelTex.dispose();
      solarTex.dispose();
    };
  }, [panelTex, solarTex]);

  // Tensioned wire geometry from antenna deck to starboard wing yoke
  const wireCurve = useMemo(
    () =>
      new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-0.32, 0.92, -0.22),
        new THREE.Vector3(0.15, 0.66, -0.35),
        new THREE.Vector3(0.56, 0.14, -0.05)
      ),
    []
  );

  const wireTubeGeom = useMemo(
    () => new THREE.TubeGeometry(wireCurve, 18, 0.008, 6, false),
    [wireCurve]
  );

  const wireLineObj = useMemo(() => {
    const geom = new THREE.BufferGeometry().setFromPoints(wireCurve.getPoints(18));
    const mat = new THREE.LineBasicMaterial({
      color: isLight ? '#2A2A2A' : '#D4D4D4',
      transparent: true,
      opacity: 0.75,
    });
    return new THREE.Line(geom, mat);
  }, [wireCurve, isLight]);

  useEffect(() => {
    return () => {
      wireTubeGeom.dispose();
      wireLineObj.geometry.dispose();
      wireLineObj.material.dispose();
    };
  }, [wireTubeGeom, wireLineObj]);

  // Palette tuned for crisp contrast in both dark and inverted light themes
  const busColor = isLight ? '#6B6B6B' : '#A3A3A3';
  const metalColor = isLight ? '#A3A3A3' : '#D4D4D4';
  const darkMetal = isLight ? '#1A1A1A' : '#2A2A2A';
  const edgeColor = isLight ? '#000000' : '#FFFFFF';
  const whitePart = isLight ? '#D4D4D4' : '#F2F2F2';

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
    const curScale = fitScale * (0.85 + 0.15 * introEase);
    rootRef.current.scale.setScalar(curScale);

    // Faint moving monochrome specular sheen across solar panels as satellite rotates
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
      // Gentle float (6s period)
      rootRef.current.position.y = Math.sin((elapsed * Math.PI * 2) / 6) * 0.09;
    } else {
      rootRef.current.position.y = 0;
    }

    // Damped mouse parallax around 18deg X / -25deg Z baseline tilt (eases back after 3s)
    if (!drag.dragging && resumeBlend > 0) {
      const targetX = TILT_X + pointerRef.current.y * 0.16;
      const targetZ = TILT_Z + pointerRef.current.x * 0.11;
      const damp = (1 - Math.exp(-5 * delta)) * (0.25 + 0.75 * resumeBlend);
      rootRef.current.rotation.x += (targetX - rootRef.current.rotation.x) * damp;
      rootRef.current.rotation.z += (targetZ - rootRef.current.rotation.z) * damp;
    }

    // Beacon LED blinking every 2 seconds
    if (beaconMatRef.current) {
      const cycle = elapsed % 2;
      const on = reducedMotion ? true : cycle < 0.22;
      beaconMatRef.current.color.set(
        on ? (isLight ? '#000000' : '#FFFFFF') : (isLight ? '#A3A3A3' : '#2A2A2A')
      );
    }

    // Throttle corner HUD angle updates (~5Hz, no React re-render)
    hudTimerRef.current += delta;
    if (hudTimerRef.current >= 0.2) {
      hudTimerRef.current = 0;
      const toDeg = (rad) => `${((rad * 180) / Math.PI % 360).toFixed(1).padStart(5, ' ')}°`;
      if (hudRefs.roll.current) hudRefs.roll.current.textContent = toDeg(rootRef.current.rotation.z);
      if (hudRefs.pitch.current) hudRefs.pitch.current.textContent = toDeg(rootRef.current.rotation.x);
      if (hudRefs.yaw.current) hudRefs.yaw.current.textContent = toDeg(rootRef.current.rotation.y);
    }
  });

  // Solar wing segment placement: 4 segments per side with crisp hinge gaps
  const segmentPositions = [1.08, 1.72, 2.36, 3.0];

  return (
    <>
      {SOLAR_SHEEN_ENABLED ? (
        <directionalLight
          ref={sheenLightRef}
          position={[0, 2.2, 4.2]}
          intensity={isLight ? 0.38 : 0.55}
          color="#FFFFFF"
        />
      ) : null}

      <OrbitRing radius={3.65 * fitScale} isLight={isLight} reducedMotion={reducedMotion} />

      <group
        ref={rootRef}
        rotation={[TILT_X, -0.52, TILT_Z]}
        scale={fitScale * 0.85}
      >
        {/* Main rounded spacecraft bus with crinkled foil bump map */}
        <RoundedBox args={[1.08, 1.38, 0.98]} radius={0.07} smoothness={3}>
          <meshStandardMaterial
            color={busColor}
            roughness={0.34}
            metalness={0.78}
            bumpMap={foilBump}
            bumpScale={0.025}
          />
          <Edges threshold={22} color={edgeColor} />
        </RoundedBox>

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
        {[-0.44, -0.37, -0.3, -0.23, -0.16].map((ry) => (
          <mesh key={ry} position={[0, ry, 0.525]}>
            <boxGeometry args={[0.72, 0.022, 0.024]} />
            <meshStandardMaterial color={metalColor} roughness={0.28} metalness={0.85} />
          </mesh>
        ))}

        {/* Optical sensor lens assembly on front face */}
        <group position={[0, 0.22, 0.56]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh>
            <cylinderGeometry args={[0.17, 0.21, 0.16, 24]} />
            <meshStandardMaterial color={metalColor} roughness={0.26} metalness={0.9} />
            <Edges threshold={25} color={edgeColor} />
          </mesh>
          <mesh position={[0, 0.085, 0]}>
            <cylinderGeometry args={[0.13, 0.13, 0.02, 24]} />
            <meshStandardMaterial color="#000000" roughness={0.08} metalness={0.95} />
          </mesh>
          <mesh position={[0, 0.099, 0]}>
            <ringGeometry args={[0.118, 0.134, 24]} />
            <meshBasicMaterial color={edgeColor} side={THREE.DoubleSide} />
          </mesh>
        </group>

        {/* Top equipment deck */}
        <mesh position={[0, 0.725, 0]}>
          <boxGeometry args={[0.92, 0.08, 0.84]} />
          <meshStandardMaterial color={metalColor} roughness={0.35} metalness={0.78} />
          <Edges threshold={22} color={edgeColor} />
        </mesh>

        {/* 2 Star trackers (angled cylindrical optical baffles) */}
        {[
          [-0.28, 0.79, 0.26, -0.35, 0, 0.25],
          [0.32, 0.79, -0.24, 0.3, 0, -0.22],
        ].map(([x, y, z, rx, ry, rz], idx) => (
          <group key={idx} position={[x, y, z]} rotation={[rx, ry, rz]}>
            <mesh position={[0, 0.08, 0]}>
              <cylinderGeometry args={[0.055, 0.042, 0.18, 14]} />
              <meshStandardMaterial color={darkMetal} roughness={0.36} metalness={0.75} />
            </mesh>
            <mesh position={[0, 0.17, 0]}>
              <cylinderGeometry args={[0.044, 0.044, 0.015, 14]} />
              <meshBasicMaterial color="#000000" />
            </mesh>
          </group>
        ))}

        {/* High-gain parabolic dish on mast with feed horn supported on 3 struts */}
        <group position={[0.14, 0.76, 0]}>
          <mesh position={[0, 0.24, 0]}>
            <cylinderGeometry args={[0.025, 0.036, 0.48, 12]} />
            <meshStandardMaterial color={metalColor} roughness={0.32} metalness={0.85} />
          </mesh>
          <group position={[0, 0.5, 0]} rotation={[0.42, 0, -0.18]}>
            <mesh scale={[1, 0.32, 1]}>
              <sphereGeometry args={[0.38, 28, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48]} />
              <meshStandardMaterial
                color={whitePart}
                roughness={0.32}
                metalness={0.55}
                side={V2_DISH_RIBS ? THREE.BackSide : THREE.DoubleSide}
              />
            </mesh>
            {V2_DISH_RIBS ? (
              <>
                {/* Darker recessed backing shell */}
                <mesh scale={[1, 0.33, 1]} position={[0, -0.012, 0]}>
                  <sphereGeometry args={[0.376, 28, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48]} />
                  <meshStandardMaterial
                    color={isLight ? '#1A1A1A' : '#2A2A2A'}
                    roughness={0.55}
                    metalness={0.72}
                    side={THREE.FrontSide}
                  />
                </mesh>
                {/* 8 thin radial rear ribs */}
                {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
                  const ang = (i * Math.PI) / 4;
                  return (
                    <mesh
                      key={i}
                      position={[Math.cos(ang) * 0.19, -0.095, Math.sin(ang) * 0.19]}
                      rotation={[Math.sin(ang) * 0.25, -ang, -Math.cos(ang) * 0.25]}
                    >
                      <boxGeometry args={[0.34, 0.02, 0.01]} />
                      <meshStandardMaterial
                        color={isLight ? '#6B6B6B' : '#D4D4D4'}
                        roughness={0.35}
                        metalness={0.85}
                      />
                    </mesh>
                  );
                })}
              </>
            ) : null}
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.008, 0]}>
              <torusGeometry args={[0.38, 0.009, 8, 36]} />
              <meshBasicMaterial color={edgeColor} />
            </mesh>
            {/* 3 angled feed-horn struts */}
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
              <cylinderGeometry args={[0.04, 0.024, 0.07, 12]} />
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
            <sphereGeometry args={[0.026, 10, 10]} />
            <meshBasicMaterial ref={beaconMatRef} color={isLight ? '#000000' : '#FFFFFF'} />
          </mesh>
        </group>

        {/* Fine tensioned wire harness */}
        {V2_TUBE_HARNESS ? (
          <mesh geometry={wireTubeGeom}>
            <meshStandardMaterial
              color={isLight ? '#2A2A2A' : '#D4D4D4'}
              roughness={0.42}
              metalness={0.75}
            />
          </mesh>
        ) : (
          <primitive object={wireLineObj} />
        )}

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
                <coneGeometry args={[0.018, 0.045, 8]} />
                <meshStandardMaterial color={metalColor} roughness={0.3} metalness={0.85} />
              </mesh>
            ))}
          </group>
        ))}

        {/* 2 Rear main engine nozzles */}
        {[-0.27, 0.27].map((tx) => (
          <group key={tx} position={[tx, -0.82, 0]}>
            <mesh>
              <cylinderGeometry args={[0.072, 0.14, 0.28, 20]} />
              <meshStandardMaterial color={darkMetal} roughness={0.35} metalness={0.88} />
              <Edges threshold={26} color={edgeColor} />
            </mesh>
            <mesh position={[0, -0.142, 0]}>
              <cylinderGeometry args={[0.11, 0.11, 0.02, 20]} />
              <meshBasicMaterial color="#000000" />
            </mesh>
          </group>
        ))}

        {/* Left & Right 4-segment Solar Wings with truss struts and hinge gaps */}
        {[-1, 1].map((side) => (
          <group key={side}>
            {/* Root boom */}
            <mesh position={[side * 0.68, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.03, 0.03, 0.36, 10]} />
              <meshStandardMaterial color={metalColor} roughness={0.3} metalness={0.85} />
            </mesh>
            {/* Deployment yoke */}
            <mesh position={[side * 0.56, 0, 0]}>
              <boxGeometry args={[0.12, 0.24, 0.12]} />
              <meshStandardMaterial color={darkMetal} roughness={0.35} metalness={0.8} />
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
                    roughness={0.32}
                    metalness={0.62}
                  />
                  {si === 3 ? <Edges threshold={22} color={edgeColor} /> : null}
                </mesh>
                {/* Hinge pin connectors between segments */}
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
 * Enhanced procedural monochrome 3D satellite (V2) with Environment Lightformers,
 * dynamic framing, twinkling stars, orbit ring, corner HUD, context-loss SVG
 * fallback, and off-screen pause.
 */
export default function SatelliteCanvasV2({ theme = 'dark' }) {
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
        backgroundColor: bgHex,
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
        <Suspense fallback={<SatelliteSvgFallback label="INITIALIZING V2..." />}>
          <Canvas
            dpr={[1, 1.5]}
            frameloop={inView ? 'always' : 'demand'}
            camera={{ position: [0, 0.2, 9.0], fov: 30 }}
            gl={{ antialias: true, alpha: false, powerPreference: 'low-power' }}
            style={{ background: bgHex }}
            onCreated={({ gl }) => {
              const canvas = gl.domElement;
              const onLost = (ev) => {
                ev.preventDefault();
                setContextLost(true);
              };
              canvas.addEventListener('webglcontextlost', onLost, false);
            }}
          >
            <color attach="background" args={[bgHex]} />

            {/* Studio monochrome reflections so brushed metals never go pure black */}
            <Environment resolution={128} frames={1}>
              <Lightformer
                form="rect"
                intensity={2.8}
                color="#FFFFFF"
                position={[-5, 4, 4]}
                scale={[6, 4, 1]}
                target={[0, 0, 0]}
              />
              <Lightformer
                form="rect"
                intensity={2.2}
                color="#D4D4D4"
                position={[0, 1, -6]}
                scale={[10, 1.4, 1]}
                target={[0, 0, 0]}
              />
              <Lightformer
                form="circle"
                intensity={4.0}
                color="#FFFFFF"
                position={[4, 3, 5]}
                scale={[1.4, 1.4, 1]}
                target={[0, 0, 0]}
              />
              <Lightformer
                form="rect"
                intensity={0.9}
                color="#A3A3A3"
                position={[0, -5, 2]}
                scale={[10, 5, 1]}
                target={[0, 0, 0]}
              />
            </Environment>

            {/* Strong white key light + soft grey fill + low ambient */}
            <ambientLight intensity={isLight ? 0.45 : 0.22} color="#FFFFFF" />
            <directionalLight position={[5, 4.5, 6]} intensity={2.4} color="#FFFFFF" />
            <directionalLight position={[-5, -2, 3]} intensity={0.85} color="#A3A3A3" />
            <directionalLight position={[-4, 2, -5]} intensity={1.25} color="#D4D4D4" />

            <TwinklingStars isLight={isLight} reducedMotion={reducedMotion} />
            <SpacecraftV2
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
