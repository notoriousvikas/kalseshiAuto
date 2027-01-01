"use client";

import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useGameStore } from "@/stores/useGameStore";
import { RACE_CHECKPOINTS } from "@/game/config/platforms";
import { AutoRickshawModel } from "@/game/vehicles/AutoRickshawModel";
import { VehicleCustomization } from "@/types/game";

interface AiRacer {
  id: string;
  name: string;
  pos: THREE.Vector3;
  rotY: number;
  cpIdx: number;
  finishTime: number | null;
  speed: number;
  laneOffset: number;
  customization: VehicleCustomization;
}

function makeAiCustomization(name: string, bodyColor: string, roofColor: string): VehicleCustomization {
  return {
    name,
    bodyColor,
    roofColor,
    wheelStyle: "sport",
    hornType: "classic_peep",
    sticker: "none",
    accessory: "spoiler",
  };
}

function lerpAngle(a: number, b: number, t: number): number {
  const diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

export const KaleshRace: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const screen = useGameStore((s) => s.screen);
  const raceCheckpointIndex = useGameStore((s) => s.raceCheckpointIndex);
  const advanceRaceCheckpoint = useGameStore((s) => s.advanceRaceCheckpoint);
  const setRacePosition = useGameStore((s) => s.setRacePosition);
  const setRaceStandings = useGameStore((s) => s.setRaceStandings);

  const aiRefs = useRef<(THREE.Group | null)[]>([]);
  const wheelSpinRef = useRef(0);
  const lastPosUpdateRef = useRef(0);

  const aiRacers = useMemo<AiRacer[]>(
    () => [
      {
        id: "ai-1",
        name: "Raju Rocket",
        pos: new THREE.Vector3(-2.6, 0.05, 8),
        rotY: Math.PI,
        cpIdx: 0,
        finishTime: null,
        speed: 19.5,
        laneOffset: -2.2,
        customization: makeAiCustomization("Raju Rocket", "#F97316", "#111827"),
      },
      {
        id: "ai-2",
        name: "Pappu Turbo",
        pos: new THREE.Vector3(2.6, 0.05, 8),
        rotY: Math.PI,
        cpIdx: 0,
        finishTime: null,
        speed: 18.2,
        laneOffset: 2.2,
        customization: makeAiCustomization("Pappu Turbo", "#0EA5E9", "#FACC15"),
      },
      {
        id: "ai-3",
        name: "Sweety Express",
        pos: new THREE.Vector3(0, 0.05, 12),
        rotY: Math.PI,
        cpIdx: 0,
        finishTime: null,
        speed: 17.0,
        laneOffset: 0,
        customization: makeAiCustomization("Sweety Express", "#EC4899", "#F8FAFC"),
      },
    ],
    []
  );

  useFrame((state, delta) => {
    if (mode !== "kalesh_race" || screen !== "playing") return;
    const dt = Math.min(delta, 0.05);
    const store = useGameStore.getState();

    const playerPos = store.telemetry.position;
    const activeCp = RACE_CHECKPOINTS[raceCheckpointIndex];

    // Check player checkpoint pass
    if (activeCp) {
      const distToCp = Math.hypot(
        activeCp.pos[0] - playerPos[0],
        activeCp.pos[2] - playerPos[2]
      );
      if (distToCp < 9.5) {
        advanceRaceCheckpoint();
      }
    }

    // Move AI opponents along circuit with proper angle wraparound
    wheelSpinRef.current += dt * 45;
    for (let i = 0; i < aiRacers.length; i++) {
      const ai = aiRacers[i];
      if (ai.cpIdx < RACE_CHECKPOINTS.length) {
        const target = RACE_CHECKPOINTS[ai.cpIdx];
        const tx = target.pos[0] + ai.laneOffset;
        const tz = target.pos[2];
        const dx = tx - ai.pos.x;
        const dz = tz - ai.pos.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 6.5) {
          ai.cpIdx++;
          if (ai.cpIdx >= RACE_CHECKPOINTS.length && ai.finishTime === null) {
            ai.finishTime = store.raceElapsed;
          }
        } else {
          const targetYaw = Math.atan2(dx, dz);
          ai.rotY = lerpAngle(ai.rotY, targetYaw, Math.min(1, dt * 4.5));
          ai.pos.x += (dx / dist) * ai.speed * dt;
          ai.pos.z += (dz / dist) * ai.speed * dt;
        }
      }

      const grp = aiRefs.current[i];
      if (grp) {
        grp.position.copy(ai.pos);
        grp.rotation.y = ai.rotY;
      }
    }

    // Update live race standings table at 4Hz
    const elapsed = state.clock.elapsedTime;
    if (elapsed - lastPosUpdateRef.current > 0.25) {
      lastPosUpdateRef.current = elapsed;
      const pTarget = RACE_CHECKPOINTS[Math.min(5, raceCheckpointIndex)];
      const playerDist = Math.hypot(
        pTarget.pos[0] - playerPos[0],
        pTarget.pos[2] - playerPos[2]
      );
      const playerScore = raceCheckpointIndex * 1000 - playerDist;

      const entries = [
        {
          id: "player",
          name: store.customization.name || "You",
          timeSec: raceCheckpointIndex >= 6 ? store.raceElapsed : null,
          progressScore: playerScore,
          isPlayer: true,
        },
        ...aiRacers.map((ai) => {
          const aiTarget = RACE_CHECKPOINTS[Math.min(5, ai.cpIdx)];
          const aiDist = Math.hypot(
            aiTarget.pos[0] - ai.pos.x,
            aiTarget.pos[2] - ai.pos.z
          );
          return {
            id: ai.id,
            name: ai.name,
            timeSec: ai.finishTime,
            progressScore: ai.cpIdx * 1000 - aiDist,
            isPlayer: false,
          };
        }),
      ].sort((a, b) => {
        if (a.timeSec !== null && b.timeSec !== null) return a.timeSec - b.timeSec;
        if (a.timeSec !== null) return -1;
        if (b.timeSec !== null) return 1;
        return b.progressScore - a.progressScore;
      });

      setRacePosition(entries.findIndex((e) => e.isPlayer) + 1);
      setRaceStandings(entries);
    }
  });

  if (mode !== "kalesh_race") return null;

  const activeCp = RACE_CHECKPOINTS[raceCheckpointIndex];

  return (
    <group>
      {/* Active Checkpoint Gate */}
      {activeCp && (
        <group position={[activeCp.pos[0], 0.1, activeCp.pos[2]]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
            <ringGeometry args={[5.5, 6.8, 32]} />
            <meshBasicMaterial color="#FACC15" side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 9, 0]}>
            <cylinderGeometry args={[1.6, 2.8, 18, 16, 1, true]} />
            <meshBasicMaterial
              color="#F97316"
              transparent
              opacity={0.25}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      )}

      {/* AI Opponent Auto-Rickshaws */}
      {aiRacers.map((ai, idx) => (
        <group
          key={ai.id}
          ref={(el) => {
            aiRefs.current[idx] = el;
          }}
          position={[ai.pos.x, ai.pos.y, ai.pos.z]}
          rotation={[0, ai.rotY, 0]}
        >
          <AutoRickshawModel
            customization={ai.customization}
            wheelSpinRef={wheelSpinRef}
            castShadow={false}
          />
        </group>
      ))}
    </group>
  );
};
