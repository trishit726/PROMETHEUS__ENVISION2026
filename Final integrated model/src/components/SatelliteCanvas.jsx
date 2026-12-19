import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Edges, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { SatelliteSvgFallback } from './SatelliteSvgFallback';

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

/** Procedural strictly monochrome solar grid canvas texture */
function useSolarGridTexture() {
  return useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 192;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#111111';
      ctx.fillRect(0, 0, 512, 192);

      // Subtle alternating cell tone
      for (let x = 0; x < 512; x += 32) {
        for (let y = 0; y < 192; y += 32) {
          ctx.fillStyle = ((x / 32 + y / 32) % 2 === 0) ? '#1A1A1A' : '#0A0A0A';
          ctx.fillRect(x + 2, y + 2, 28, 28);
        }
      }

      // Fine monochrome busbars & grid lines
      ctx.strokeStyle = '#6B6B6B';
      ctx.lineWidth = 1;
      for (let x = 0; x <= 512; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 192);
        ctx.stroke();
      }
      for (let y = 0; y <= 192; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(512, y);
        ctx.stroke();
      }

      // Outer structural frame lines
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, 509, 189);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }, []);
}

/** Tiny monochrome starfield points */
function MonochromeStars() {
  const positions = useMemo(() => {
    const count = 90;
    const arr = new Float32Array(count * 3);
    // Deterministic spread
    let seed = 4182;
    const next = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (next() - 0.5) * 14;
      arr[i * 3 + 1] = (next() - 0.5) * 12;
      arr[i * 3 + 2] = -3 - next() * 6;
    }
    return arr;
  }, []);

  return (
    <points>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={positions.length / 3}
          array={positions}
          itemSize={3}
        />
      </bufferGeometry>
      <pointsMaterial
        color="#FFFFFF"
        size={0.032}
        sizeAttenuation
        transparent
        opacity={0.75}
      />
    </points>
  );
}

/** Procedural monochrome spacecraft bus built strictly from primitives */
function SpacecraftMesh({ pointerRef, reducedMotion }) {
  const groupRef = useRef(null);
  const solarTex = useSolarGridTexture();

  useEffect(() => {
    return () => {
      solarTex.dispose();
    };
  }, [solarTex]);

  useFrame((_, rawDelta) => {
    if (!groupRef.current) return;
    const delta = Math.min(rawDelta, 0.05);

    // ~45s per full Y revolution (2*PI / 45 rad/s)
    if (!reducedMotion) {
      groupRef.current.rotation.y += (Math.PI * 2 * delta) / 45;
    }

    // Gentle mouse parallax tilt
    const targetX = 0.28 + pointerRef.current.y * 0.16;
    const targetZ = -0.14 + pointerRef.current.x * 0.1;
    groupRef.current.rotation.x += (targetX - groupRef.current.rotation.x) * 0.05;
    groupRef.current.rotation.z += (targetZ - groupRef.current.rotation.z) * 0.05;
  });

  return (
    <group ref={groupRef} scale={0.78} rotation={[0.28, -0.55, -0.14]}>
      {/* Main rounded spacecraft bus */}
      <RoundedBox args={[1.05, 1.32, 0.96]} radius={0.07} smoothness={3}>
        <meshStandardMaterial color="#1A1A1A" roughness={0.62} metalness={0.35} />
        <Edges threshold={18} color="#FFFFFF" />
      </RoundedBox>

      {/* Thermal louver side plates (brushed light grey) */}
      <mesh position={[0, 0.18, 0.495]}>
        <boxGeometry args={[0.76, 0.56, 0.03]} />
        <meshStandardMaterial color="#D4D4D4" roughness={0.35} metalness={0.75} />
        <Edges threshold={20} color="#000000" />
      </mesh>
      <mesh position={[0, -0.34, 0.49]}>
        <boxGeometry args={[0.68, 0.22, 0.025]} />
        <meshStandardMaterial color="#6B6B6B" roughness={0.5} metalness={0.5} />
      </mesh>

      {/* Optical sensor lens assembly on front face */}
      <group position={[0, 0.18, 0.56]} rotation={[Math.PI / 2, 0, 0]}>
        <mesh>
          <cylinderGeometry args={[0.17, 0.2, 0.16, 24]} />
          <meshStandardMaterial color="#D4D4D4" roughness={0.3} metalness={0.85} />
          <Edges threshold={22} color="#FFFFFF" />
        </mesh>
        <mesh position={[0, 0.085, 0]}>
          <cylinderGeometry args={[0.125, 0.125, 0.02, 24]} />
          <meshStandardMaterial color="#000000" roughness={0.12} metalness={0.9} />
        </mesh>
        <mesh position={[0, 0.098, 0]}>
          <ringGeometry args={[0.115, 0.132, 24]} />
          <meshBasicMaterial color="#FFFFFF" side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* Top instrument deck cap */}
      <mesh position={[0, 0.7, 0]}>
        <boxGeometry args={[0.88, 0.09, 0.8]} />
        <meshStandardMaterial color="#D4D4D4" roughness={0.4} metalness={0.7} />
        <Edges threshold={20} color="#FFFFFF" />
      </mesh>

      {/* High-gain dish mast & parabolic reflector */}
      <group position={[0.12, 0.74, 0]}>
        <mesh position={[0, 0.28, 0]}>
          <cylinderGeometry args={[0.026, 0.036, 0.56, 12]} />
          <meshStandardMaterial color="#A3A3A3" roughness={0.4} metalness={0.8} />
        </mesh>
        <group position={[0, 0.58, 0]} rotation={[0.42, 0, -0.18]}>
          {/* Parabolic dish shell */}
          <mesh scale={[1, 0.34, 1]}>
            <sphereGeometry args={[0.38, 28, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48]} />
            <meshStandardMaterial
              color="#F2F2F2"
              roughness={0.42}
              metalness={0.45}
              side={THREE.DoubleSide}
            />
          </mesh>
          {/* Thin wireframe rim */}
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.006, 0]}>
            <torusGeometry args={[0.38, 0.008, 8, 32]} />
            <meshBasicMaterial color="#FFFFFF" />
          </mesh>
          {/* Feed horn rod */}
          <mesh position={[0, 0.12, 0]}>
            <cylinderGeometry args={[0.012, 0.012, 0.3, 8]} />
            <meshStandardMaterial color="#FFFFFF" roughness={0.3} metalness={0.8} />
          </mesh>
          <mesh position={[0, 0.27, 0]}>
            <cylinderGeometry args={[0.038, 0.024, 0.06, 12]} />
            <meshStandardMaterial color="#D4D4D4" roughness={0.35} metalness={0.8} />
          </mesh>
        </group>
      </group>

      {/* Thin telemetry whip antenna */}
      <group position={[-0.32, 0.74, -0.22]} rotation={[0.08, 0, 0.22]}>
        <mesh position={[0, 0.38, 0]}>
          <cylinderGeometry args={[0.008, 0.014, 0.76, 8]} />
          <meshStandardMaterial color="#FFFFFF" roughness={0.3} metalness={0.9} />
        </mesh>
        <mesh position={[0, 0.76, 0]}>
          <sphereGeometry args={[0.022, 10, 10]} />
          <meshBasicMaterial color="#FFFFFF" />
        </mesh>
      </group>

      {/* Solar Wing Booms + Panels (Left & Right) */}
      {[-1, 1].map((side) => (
        <group key={side}>
          {/* Structural deployment arm */}
          <mesh position={[side * 0.76, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.032, 0.032, 0.56, 10]} />
            <meshStandardMaterial color="#A3A3A3" roughness={0.35} metalness={0.82} />
          </mesh>
          {/* Joint yoke */}
          <mesh position={[side * 0.56, 0, 0]}>
            <boxGeometry args={[0.14, 0.22, 0.14]} />
            <meshStandardMaterial color="#D4D4D4" roughness={0.45} metalness={0.7} />
            <Edges threshold={20} color="#FFFFFF" />
          </mesh>
          {/* Main long solar wing */}
          <mesh position={[side * 1.98, 0, 0]}>
            <boxGeometry args={[2.08, 0.78, 0.038]} />
            <meshStandardMaterial
              map={solarTex}
              color="#FFFFFF"
              roughness={0.38}
              metalness={0.55}
            />
            <Edges threshold={18} color="#FFFFFF" />
          </mesh>
          {/* Support truss rails behind wing */}
          <mesh position={[side * 1.98, 0.22, -0.028]}>
            <boxGeometry args={[2.04, 0.022, 0.018]} />
            <meshStandardMaterial color="#D4D4D4" roughness={0.4} metalness={0.75} />
          </mesh>
          <mesh position={[side * 1.98, -0.22, -0.028]}>
            <boxGeometry args={[2.04, 0.022, 0.018]} />
            <meshStandardMaterial color="#D4D4D4" roughness={0.4} metalness={0.75} />
          </mesh>
        </group>
      ))}

      {/* Bottom thruster nozzles */}
      {[-0.26, 0.26].map((tx) => (
        <group key={tx} position={[tx, -0.78, 0]}>
          <mesh>
            <cylinderGeometry args={[0.07, 0.13, 0.26, 18]} />
            <meshStandardMaterial color="#2A2A2A" roughness={0.42} metalness={0.82} />
            <Edges threshold={25} color="#FFFFFF" />
          </mesh>
          <mesh position={[0, -0.135, 0]}>
            <cylinderGeometry args={[0.105, 0.105, 0.02, 18]} />
            <meshBasicMaterial color="#000000" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * Lazy-loaded monochrome 3D satellite canvas with IntersectionObserver pause,
 * DPR capped at 1.5, reduced-motion respect, and SVG ErrorBoundary fallback.
 */
export default function SatelliteCanvas() {
  const containerRef = useRef(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const [inView, setInView] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    setReducedMotion(
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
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
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMove}
      onMouseLeave={() => {
        pointerRef.current.x = 0;
        pointerRef.current.y = 0;
      }}
      className="relative h-full w-full bg-black"
    >
      <CanvasErrorBoundary>
        <Suspense fallback={<SatelliteSvgFallback label="INITIALIZING WEBGL..." />}>
          <Canvas
            dpr={[1, 1.5]}
            frameloop={inView ? 'always' : 'demand'}
            camera={{ position: [0, 0.2, 5.2], fov: 36 }}
            gl={{ antialias: true, alpha: false, powerPreference: 'low-power' }}
            style={{ background: '#000000' }}
          >
            <color attach="background" args={['#000000']} />
            {/* Very low ambient light */}
            <ambientLight intensity={0.14} color="#FFFFFF" />
            {/* Strong white key light */}
            <directionalLight position={[4.5, 4, 5]} intensity={2.6} color="#FFFFFF" />
            {/* Soft cool-neutral white rim light from rear */}
            <directionalLight position={[-4.5, -1.5, -4]} intensity={1.1} color="#D4D4D4" />

            <MonochromeStars />
            <SpacecraftMesh
              pointerRef={pointerRef}
              reducedMotion={reducedMotion}
            />
          </Canvas>
        </Suspense>
      </CanvasErrorBoundary>
    </div>
  );
}
