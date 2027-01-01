"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { useMultiplayerStore } from "@/multiplayer/socketClient";
import { useGameStore } from "@/stores/useGameStore";
import { GlbVehicleMesh } from "@/game/vehicles/GlbVehicleMesh";

export const RemotePlayers: React.FC = () => {
  const room = useMultiplayerStore((s) => s.room);
  const socketId = useMultiplayerStore((s) => s.socketId);
  const emitUpdate = useMultiplayerStore((s) => s.emitUpdate);

  const lastEmitRef = useRef(0);
  const groupRefs = useRef<Record<string, THREE.Group | null>>({});

  useFrame((state, delta) => {
    if (!room) return;
    const game = useGameStore.getState();

    // Broadcast local player's position at ~15Hz while playing
    if (game.screen === "playing" && state.clock.elapsedTime - lastEmitRef.current > 0.066) {
      lastEmitRef.current = state.clock.elapsedTime;
      emitUpdate({
        position: game.telemetry.position,
        rotationY: game.telemetry.rotationY,
        speedKmh: game.telemetry.speedKmh,
        earnings: game.sessionEarnings,
        bodyColor: game.customization.bodyColor,
      });
    }

    // Smoothly interpolate remote players
    const dt = Math.min(delta, 0.05);
    for (const p of room.players) {
      if (p.id === socketId) continue;
      const grp = groupRefs.current[p.id];
      if (!grp) continue;
      grp.position.lerp(
        new THREE.Vector3(p.position[0], p.position[1], p.position[2]),
        Math.min(1, dt * 12)
      );
      grp.rotation.y = THREE.MathUtils.lerp(grp.rotation.y, p.rotationY, Math.min(1, dt * 12));
    }
  });

  if (!room) return null;

  const remoteList = room.players.filter((p) => p.id !== socketId);

  return (
    <group>
      {remoteList.map((p) => (
        <group
          key={p.id}
          ref={(el) => {
            groupRefs.current[p.id] = el;
          }}
          position={p.position}
          rotation={[0, p.rotationY, 0]}
        >
          <GlbVehicleMesh type="auto" castShadow={false} hasDriver driverCharId="babu" />
          <Html position={[0, 2.5, 0]} center distanceFactor={14}>
            <div className="px-2 py-0.5 rounded-full bg-rickshaw-navy/90 border border-rickshaw-yellow text-[10px] font-bold text-rickshaw-yellow whitespace-nowrap shadow">
              {p.name} • ₹{p.earnings}
            </div>
          </Html>
        </group>
      ))}
    </group>
  );
};
