"use client";

import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useGameStore } from "@/stores/useGameStore";

export const VehicleEffects: React.FC = () => {
  const smokeRef = useRef<THREE.Points>(null);
  const matRef = useRef<THREE.PointsMaterial>(null);
  const wasActiveRef = useRef(false);
  const count = 48;

  const positions = useMemo(() => new Float32Array(count * 3).fill(-50), []);
  const ages = useMemo(() => new Float32Array(count).fill(1), []);

  useFrame((_, delta) => {
    const pts = smokeRef.current;
    if (!pts) return;

    const state = useGameStore.getState();
    if (state.screen !== "playing") {
      if (pts.visible) pts.visible = false;
      return;
    }

    const { isDrifting, speedKmh, position, rotationY } = state.telemetry;
    const isRain = state.settings.weather === "rain";
    const exhaustActive = !state.isOnFoot && speedKmh > 6 && speedKmh < 75;
    const active = isDrifting || (isRain && speedKmh > 20) || exhaustActive;

    // Skip buffer uploads & loops completely when idle with no live particles!
    if (!active && !wasActiveRef.current) {
      if (pts.visible) pts.visible = false;
      return;
    }
    if (!pts.visible) pts.visible = true;

    if (matRef.current) {
      matRef.current.color.set(isDrifting ? "#E2E8F0" : isRain ? "#BAE6FD" : "#CBD5E1");
      matRef.current.size = isDrifting ? 0.52 : isRain && speedKmh > 20 ? 0.34 : 0.22;
      matRef.current.opacity = isDrifting ? 0.52 : isRain && speedKmh > 20 ? 0.42 : 0.22;
    }

    const attr = pts.geometry.attributes.position as THREE.BufferAttribute;
    const backX = -Math.sin(rotationY);
    const backZ = -Math.cos(rotationY);
    let anyAlive = false;

    for (let i = 0; i < count; i++) {
      ages[i] += delta * (isDrifting ? 2.2 : 1.7);
      if (ages[i] >= 1 && active && Math.random() < (isDrifting ? 0.35 : 0.14)) {
        ages[i] = 0;
        anyAlive = true;
        const side = isDrifting || (isRain && speedKmh > 20) ? (i % 2 === 0 ? -0.62 : 0.62) : -0.26;
        const rightX = Math.cos(rotationY) * side;
        const rightZ = -Math.sin(rotationY) * side;
        attr.setXYZ(
          i,
          position[0] + backX * (isDrifting ? 0.8 : 1.32) + rightX,
          0.18 + Math.random() * 0.12,
          position[2] + backZ * (isDrifting ? 0.8 : 1.32) + rightZ
        );
      } else if (ages[i] < 1) {
        anyAlive = true;
        attr.setY(i, attr.getY(i) + delta * (isDrifting ? 1.4 : 0.55));
      } else {
        attr.setY(i, -50);
      }
    }
    wasActiveRef.current = anyAlive;
    attr.needsUpdate = true;
  });

  return (
    <points ref={smokeRef} frustumCulled={false} visible={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        ref={matRef}
        color="#CBD5E1"
        size={0.35}
        transparent
        opacity={0.55}
        depthWrite={false}
      />
    </points>
  );
};
