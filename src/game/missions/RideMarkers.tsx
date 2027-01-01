"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useGameStore } from "@/stores/useGameStore";
import { PLATFORMS, RACE_CHECKPOINTS } from "@/game/config/platforms";
import { RiggedCharacter } from "@/game/vehicles/RiggedCharacter";

export const RideMarkers: React.FC = () => {
  const activeRide = useGameStore((s) => s.activeRide);
  const mode = useGameStore((s) => s.mode);
  const ringRef = useRef<THREE.Mesh>(null);
  const npcRef = useRef<THREE.Group>(null);
  const arrowRef = useRef<THREE.Group>(null);
  const beaconArrowRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const s = useGameStore.getState();
    if (ringRef.current) {
      const pulse = 1 + Math.sin(t * 4) * 0.12;
      ringRef.current.scale.set(pulse, pulse, 1);
    }
    if (npcRef.current) {
      npcRef.current.position.y = Math.abs(Math.sin(t * 3.5)) * 0.08;
    }
    if (beaconArrowRef.current) {
      beaconArrowRef.current.position.y = 5.2 + Math.sin(t * 3.2) * 0.5;
      beaconArrowRef.current.rotation.y = t * 1.8;
    }

    // 3D Route Guidance Chevron orbiting 4.2m from the player pointing straight at active objective!
    if (arrowRef.current) {
      const targetPos =
        s.mode === "kalesh_race"
          ? RACE_CHECKPOINTS[Math.min(5, s.raceCheckpointIndex)].pos
          : s.activeRide
          ? s.activeRide.status === "to_pickup"
            ? s.activeRide.pickupPos
            : s.activeRide.dropoffPos
          : null;
      if (!targetPos || s.screen !== "playing") {
        arrowRef.current.visible = false;
      } else {
        const pPos = s.isOnFoot ? s.footPosition : s.telemetry.position;
        const dx = targetPos[0] - pPos[0];
        const dz = targetPos[2] - pPos[2];
        const dist = Math.hypot(dx, dz);
        if (dist < 7.5) {
          arrowRef.current.visible = false;
        } else {
          const ang = Math.atan2(dx, dz);
          arrowRef.current.visible = true;
          arrowRef.current.position.set(
            pPos[0] + (dx / dist) * 4.2,
            2.35 + Math.sin(t * 4) * 0.08,
            pPos[2] + (dz / dist) * 4.2
          );
          arrowRef.current.rotation.set(0, ang, 0);
        }
      }
    }
  });

  const hasRaceTarget = mode === "kalesh_race";
  if (!activeRide && !hasRaceTarget) return null;

  const isPickup = activeRide?.status === "to_pickup";
  const targetPos = activeRide
    ? isPickup
      ? activeRide.pickupPos
      : activeRide.dropoffPos
    : null;
  const beaconColor = activeRide
    ? isPickup
      ? PLATFORMS[activeRide.platform].primaryColor
      : "#10B981"
    : "#FACC15";

  const isFemale =
    activeRide &&
    (activeRide.passengerName.includes("Pinky") ||
      activeRide.passengerName.includes("Sweety") ||
      activeRide.passengerName.includes("Babita") ||
      activeRide.passengerName.includes("Kiran"));

  return (
    <>
      {/* 3D Route Navigation Guidance Arrow */}
      <group ref={arrowRef} visible={false}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.45, 1.15, 4]} />
          <meshBasicMaterial color={beaconColor} transparent opacity={0.92} />
        </mesh>
      </group>

      {activeRide && targetPos && (
        <group position={[targetPos[0], 0.05, targetPos[2]]}>
          <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
            <ringGeometry args={[2.8, 3.6, 28]} />
            <meshBasicMaterial color={beaconColor} side={THREE.DoubleSide} transparent opacity={0.9} />
          </mesh>

          <mesh position={[0, 12, 0]}>
            <cylinderGeometry args={[0.9, 1.8, 24, 16, 1, true]} />
            <meshBasicMaterial
              color={beaconColor}
              transparent
              opacity={0.22}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>

          {/* Animated Floating Target Chevron */}
          <mesh ref={beaconArrowRef} position={[0, 5.2, 0]} rotation={[Math.PI, 0, 0]}>
            <coneGeometry args={[0.75, 1.6, 4]} />
            <meshBasicMaterial color={beaconColor} />
          </mesh>

          {/* Real Rigged Passenger NPC Waiting at Pickup */}
          {isPickup && (
            <group ref={npcRef} position={[2.2, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
              <RiggedCharacter
                mode="interact"
                characterId={isFemale ? "priya" : "vikram"}
                castShadow={false}
              />
            </group>
          )}
        </group>
      )}
    </>
  );
};
