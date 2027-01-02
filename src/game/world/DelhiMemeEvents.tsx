"use client";

import React, { useEffect } from "react";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { GlbVehicleMesh } from "@/game/vehicles/GlbVehicleMesh";
import { RiggedCharacter } from "@/game/vehicles/RiggedCharacter";
import { GlbPropMesh } from "@/game/world/GlbPropMesh";
import { useGameStore } from "@/stores/useGameStore";
import { memeAudioEngine } from "@/game/audio/memeAudioEngine";
import { ROAD_COORDS } from "@/game/config/constants";
import { CharacterId } from "@/game/characters/characterCatalog";

export const DelhiMemeEvents: React.FC = () => {
  const screen = useGameStore((s) => s.screen);
  const mode = useGameStore((s) => s.mode);
  const activeMemeEvent = useGameStore((s) => s.activeMemeEvent);
  const setActiveMemeEvent = useGameStore((s) => s.setActiveMemeEvent);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const isNight = useGameStore((s) => s.settings.timeOfDay === "night");

  useEffect(() => {
    if (
      screen !== "playing" ||
      mode === "kalesh_race" ||
      mode === "passenger_showdown" ||
      mode === "dash_race"
    ) return;

    const timer = setInterval(() => {
      const s = useGameStore.getState();
      if (s.screen !== "playing") return;

      const roll = Math.random();
      if (roll < 0.25) {
        // Sudden Monsoon Rain
        updateSettings({ weather: s.settings.weather === "clear" ? "rain" : "clear" });
        memeAudioEngine.trigger(
          "traffic_jam",
          undefined,
          s.settings.weather === "clear"
            ? "Achanak Delhi mein baarish shuru ho gayi!"
            : "Baarish ruk gayi, ab full speed!"
        );
        return;
      }

      const [px, , pz] = s.telemetry.position;
      const nearX = ROAD_COORDS.reduce((a, b) =>
        Math.abs(b - px) < Math.abs(a - px) ? b : a
      );
      const nearZ = ROAD_COORDS.reduce((a, b) =>
        Math.abs(b - pz) < Math.abs(a - pz) ? b : a
      );

      let offsetZ = nearZ + (pz < nearZ ? -22 : 22);
      // Keep central Connaught Place roundabout & player spawn clear of random blockers
      if (Math.hypot(nearX, offsetZ) < 18) {
        offsetZ = offsetZ >= 0 ? 28 : -34;
      }
      if (Math.hypot(nearX - px, offsetZ - pz) < 14) {
        offsetZ += offsetZ >= pz ? 16 : -16;
      }
      const kinds: Array<{ kind: "cow" | "baraat" | "vip"; label: string; line: string }> = [
        {
          kind: "cow",
          label: "E-Rickshaw Chai Jam",
          line: "Arre e-rickshaw wale ne beech road pe chai stall laga liya!",
        },
        {
          kind: "baraat",
          label: "Desi Baraat Jam",
          line: "Baraat aa gayi bhaiya! Nagin dance chal raha hai!",
        },
        {
          kind: "vip",
          label: "VIP Convoy",
          line: "Mantri ji ka convoy! Side hat jao!",
        },
      ];
      const chosen = kinds[Math.floor(Math.random() * kinds.length)];
      setActiveMemeEvent({
        kind: chosen.kind,
        pos: [nearX, 0, offsetZ],
        label: chosen.label,
      });
      memeAudioEngine.trigger("traffic_jam", undefined, chosen.line);
    }, 45000);

    return () => clearInterval(timer);
  }, [screen, mode, setActiveMemeEvent, updateSettings]);

  if (!activeMemeEvent) return null;

  const [ex, , ez] = activeMemeEvent.pos;
  const baraatChars: CharacterId[] = ["priya", "raju", "babu", "vikram"];

  return (
    <group position={[ex, 0, ez]}>
      {activeMemeEvent.kind === "cow" && (
        <RigidBody type="fixed" colliders={false} position={[0, 0, 0]}>
          <CuboidCollider args={[1.6, 0.9, 1.4]} position={[0, 0.9, 0]} />
          <group position={[-0.9, 0, 0]} rotation={[0, 0.4, 0]}>
            <GlbVehicleMesh type="erickshaw" isNight={isNight} />
          </group>
          <group position={[1.1, 0, 0.2]} rotation={[0, -0.5, 0]}>
            <GlbPropMesh type="food_cart" />
          </group>
          <group position={[0.2, 0, 1.3]} rotation={[0, Math.PI, 0]}>
            <RiggedCharacter mode="sad" characterId="raju" />
          </group>
        </RigidBody>
      )}

      {activeMemeEvent.kind === "baraat" && (
        <RigidBody type="fixed" colliders={false} position={[0, 0, 0]}>
          <CuboidCollider args={[3.0, 0.9, 1.2]} position={[0, 0.9, 0]} />
          {[-2.4, -0.8, 0.8, 2.4].map((bx, idx) => (
            <group key={idx} position={[bx, 0, (idx % 2) * 0.8]} rotation={[0, idx % 2 === 0 ? 0.3 : -0.3, 0]}>
              <RiggedCharacter
                mode="celebrate"
                characterId={baraatChars[idx % baraatChars.length]}
              />
            </group>
          ))}
        </RigidBody>
      )}

      {activeMemeEvent.kind === "vip" && (
        <RigidBody type="fixed" colliders={false} position={[0, 0, 0]}>
          <CuboidCollider args={[1.05, 0.9, 2.2]} position={[0, 0.9, 0]} />
          <GlbVehicleMesh type="suv" isNight={isNight} />
          <mesh position={[-0.35, 2.05, 0]}>
            <boxGeometry args={[0.28, 0.16, 0.28]} />
            <meshBasicMaterial color="#EF4444" />
          </mesh>
          <mesh position={[0.35, 2.05, 0]}>
            <boxGeometry args={[0.28, 0.16, 0.28]} />
            <meshBasicMaterial color="#3B82F6" />
          </mesh>
        </RigidBody>
      )}
    </group>
  );
};
