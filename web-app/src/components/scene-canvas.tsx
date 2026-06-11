"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Float, OrbitControls, RoundedBox, Text } from "@react-three/drei";
import { useDeferredValue, useRef } from "react";
import type { Group, Mesh } from "three";

type SceneCanvasProps = {
  title: string;
  status: string;
  progress: number;
  accent?: string;
  sceneMode?: string;
  bars?: Array<{
    id: number;
    value: number;
    height: number;
    x: number;
    z: number;
  }>;
  scatter?: Array<{
    id: number;
    value: number;
    size: number;
    x: number;
    y: number;
    z: number;
  }>;
  wave?: Array<{
    id: number;
    value: number;
    x: number;
    y: number;
    z: number;
  }>;
};

export function SceneCanvas({
  title,
  status,
  progress,
  accent = "#c46c2f",
  sceneMode = "bars",
  bars = [],
  scatter = [],
  wave = [],
}: SceneCanvasProps) {
  const deferredProgress = useDeferredValue(progress);

  return (
    <Canvas camera={{ position: [0, 0, 6], fov: 42 }}>
      <color attach="background" args={["#efe1d0"]} />
      <fog attach="fog" args={["#efe1d0", 7, 12]} />
      <ambientLight intensity={1} />
      <directionalLight position={[4, 5, 3]} intensity={2.1} color="#fff3d8" />
      <pointLight position={[-4, -2, 3]} intensity={1.8} color={accent} />
      <spotLight position={[0, 6, 0]} intensity={1.2} angle={0.42} penumbra={1} color="#f8e7c7" />
      <DataFloor />
      {sceneMode === "scatter" ? (
        <ScatterCloud nodes={scatter} accent={accent} progress={deferredProgress} />
      ) : sceneMode === "wave" ? (
        <WaveRibbon nodes={wave} accent={accent} progress={deferredProgress} />
      ) : (
        <DataBars bars={bars} accent={accent} progress={deferredProgress} />
      )}
      <Float speed={1.8} rotationIntensity={0.9} floatIntensity={1.2}>
        <HeroMesh accent={accent} progress={deferredProgress} />
      </Float>
      <HudCard title={title} status={status} progress={deferredProgress} accent={accent} />
      <Environment preset="sunset" />
      <OrbitControls enablePan={false} enableZoom={false} autoRotate autoRotateSpeed={1.2} />
    </Canvas>
  );
}

function DataFloor() {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -2.2, 0]}>
      <planeGeometry args={[10, 10, 12, 12]} />
      <meshStandardMaterial color="#eadbc8" roughness={0.95} metalness={0.02} />
    </mesh>
  );
}

function DataBars({
  bars,
  accent,
  progress,
}: {
  bars: Array<{ id: number; value: number; height: number; x: number; z: number }>;
  accent: string;
  progress: number;
}) {
  return (
    <group position={[0, -1.8, 0]}>
      {bars.map((bar) => (
        <group key={bar.id} position={[bar.x, 0, bar.z]}>
          <mesh position={[0, (bar.height * progress) / 200, 0]}>
            <boxGeometry args={[0.42, Math.max((bar.height * progress) / 100, 0.08), 0.42]} />
            <meshPhysicalMaterial
              color={accent}
              emissive={accent}
              emissiveIntensity={0.18}
              roughness={0.26}
              metalness={0.25}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function ScatterCloud({
  nodes,
  accent,
  progress,
}: {
  nodes: Array<{ id: number; value: number; size: number; x: number; y: number; z: number }>;
  accent: string;
  progress: number;
}) {
  return (
    <group position={[0, -1.65, 0]}>
      {nodes.map((node) => (
        <mesh
          key={node.id}
          position={[node.x, (node.y * progress) / 100, node.z]}
          scale={Math.max((node.size * progress) / 100, 0.08)}
        >
          <sphereGeometry args={[1, 20, 20]} />
          <meshPhysicalMaterial color={accent} emissive={accent} emissiveIntensity={0.22} />
        </mesh>
      ))}
    </group>
  );
}

function WaveRibbon({
  nodes,
  accent,
  progress,
}: {
  nodes: Array<{ id: number; value: number; x: number; y: number; z: number }>;
  accent: string;
  progress: number;
}) {
  return (
    <group position={[0, -1.7, 0]}>
      {nodes.map((node) => (
        <mesh
          key={node.id}
          position={[node.x, (node.y * progress) / 100, node.z]}
          rotation={[0.4, 0, 0.2]}
        >
          <torusGeometry args={[0.18 + node.value / 120, 0.045, 18, 48]} />
          <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.18} />
        </mesh>
      ))}
    </group>
  );
}

function HeroMesh({ accent, progress }: { accent: string; progress: number }) {
  const shellRef = useRef<Mesh>(null);
  const ringRef = useRef<Mesh>(null);

  useFrame((state) => {
    if (shellRef.current) {
      shellRef.current.rotation.x = state.clock.elapsedTime * 0.18;
      shellRef.current.rotation.y = state.clock.elapsedTime * 0.3;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z = state.clock.elapsedTime * 0.6;
      ringRef.current.scale.setScalar(1 + progress / 500);
    }
  });

  return (
    <group>
      <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[2.05, 0.06, 24, 120]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.4} />
      </mesh>
      <mesh ref={shellRef} scale={1.35}>
        <icosahedronGeometry args={[1.4, 1]} />
        <meshPhysicalMaterial
          color={accent}
          roughness={0.18}
          metalness={0.32}
          clearcoat={1}
          clearcoatRoughness={0.1}
          emissive={accent}
          emissiveIntensity={0.12}
        />
      </mesh>
      <mesh position={[0, 0, 0]} scale={0.72}>
        <dodecahedronGeometry args={[1.1, 0]} />
        <meshPhysicalMaterial color="#f8efe3" roughness={0.08} metalness={0.1} />
      </mesh>
    </group>
  );
}

function HudCard({
  title,
  status,
  progress,
  accent,
}: {
  title: string;
  status: string;
  progress: number;
  accent: string;
}) {
  const cardRef = useRef<Group>(null);

  useFrame((state) => {
    if (!cardRef.current) {
      return;
    }

    cardRef.current.position.y = -1.75 + Math.sin(state.clock.elapsedTime * 0.8) * 0.06;
  });

  return (
    <group ref={cardRef} position={[0, -1.75, 0]}>
      <RoundedBox args={[3.8, 1.15, 0.24]} radius={0.14} smoothness={4}>
        <meshPhysicalMaterial color="#fff7ee" roughness={0.18} transparent opacity={0.92} />
      </RoundedBox>
      <Text position={[-1.45, 0.2, 0.16]} fontSize={0.19} color="#1f1711" anchorX="left" anchorY="middle">
        {title.slice(0, 28)}
      </Text>
      <Text position={[-1.45, -0.08, 0.16]} fontSize={0.13} color="#6c6257" anchorX="left" anchorY="middle">
        {status.toUpperCase()}
      </Text>
      <mesh position={[0, -0.34, 0.16]}>
        <boxGeometry args={[2.9, 0.08, 0.05]} />
        <meshStandardMaterial color="#eadbc8" />
      </mesh>
      <mesh position={[-1.45 + (2.9 * progress) / 200, -0.34, 0.18]}>
        <boxGeometry args={[(2.9 * progress) / 100, 0.08, 0.05]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.3} />
      </mesh>
      <Text position={[1.32, 0.2, 0.16]} fontSize={0.18} color={accent} anchorX="right" anchorY="middle">
        {`${progress}%`}
      </Text>
    </group>
  );
}
