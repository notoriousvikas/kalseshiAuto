"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { CuboidCollider, RapierRigidBody, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import {
  mpNetRef,
  MultiplayerPlayer,
  RemotePlayerBuffer,
  useMultiplayerStore,
} from "@/multiplayer/socketClient";
import { useGameStore } from "@/stores/useGameStore";
import { AutoRickshawModel } from "@/game/vehicles/AutoRickshawModel";
import { RiggedCharacter } from "@/game/vehicles/RiggedCharacter";
import type { VehicleCustomization } from "@/types/game";

const INTERP_DELAY_MS = 100; // Smooth interpolation buffer hiding jitter
const MAX_EXTRAP_SEC = 0.25; // Bounded velocity extrapolation on dropped packets
const EMIT_INTERVAL_SEC = 0.05; // 20 Hz real-time sync

const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, "YXZ");

function wrapAngle(a: number): number {
  return ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
}

function lerpAngle(a: number, b: number, t: number): number {
  return a + wrapAngle(b - a) * t;
}

function sampleBuffer(buf: RemotePlayerBuffer, renderTime: number) {
  const snaps = buf.snaps;
  const n = snaps.length;
  if (n === 0) return null;
  if (n === 1) {
    const s = snaps[0];
    return {
      x: s.x,
      y: s.y,
      z: s.z,
      yaw: s.yaw,
      spd: s.spd,
      st: s.st,
      br: Boolean(s.br),
      hn: Boolean(s.hn),
      ws: s.ws,
    };
  }

  // Bracket renderTime between s0 and s1 for zero-staircase smooth interpolation
  if (renderTime <= snaps[0].t) {
    const s = snaps[0];
    return { x: s.x, y: s.y, z: s.z, yaw: s.yaw, spd: s.spd, st: s.st, br: Boolean(s.br), hn: Boolean(s.hn), ws: s.ws };
  }

  for (let i = 0; i < n - 1; i++) {
    const s0 = snaps[i];
    const s1 = snaps[i + 1];
    if (renderTime >= s0.t && renderTime <= s1.t) {
      const span = Math.max(1, s1.t - s0.t);
      const u = THREE.MathUtils.clamp((renderTime - s0.t) / span, 0, 1);
      return {
        x: THREE.MathUtils.lerp(s0.x, s1.x, u),
        y: THREE.MathUtils.lerp(s0.y, s1.y, u),
        z: THREE.MathUtils.lerp(s0.z, s1.z, u),
        yaw: lerpAngle(s0.yaw, s1.yaw, u),
        spd: THREE.MathUtils.lerp(s0.spd, s1.spd, u),
        st: THREE.MathUtils.lerp(s0.st, s1.st, u),
        br: Boolean(s1.br),
        hn: Boolean(s1.hn),
        ws: THREE.MathUtils.lerp(s0.ws, s1.ws, u),
      };
    }
  }

  // Bounded velocity extrapolation if packet slightly delayed
  const last = snaps[n - 1];
  const extrapSec = Math.min(MAX_EXTRAP_SEC, Math.max(0, (renderTime - last.t) / 1000));
  return {
    x: last.x + last.vx * extrapSec,
    y: last.y,
    z: last.z + last.vz * extrapSec,
    yaw: last.yaw,
    spd: last.spd,
    st: last.st,
    br: Boolean(last.br),
    hn: Boolean(last.hn),
    ws: last.ws + (last.spd / 3.6) * (extrapSec / 0.242),
  };
}

function makeNameplateTexture(name: string, accentHex: string, sub: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 84;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, 320, 84);
  ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(12, 10, 296, 64, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 28px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(name.slice(0, 14), 160, 32);

  ctx.fillStyle = accentHex;
  ctx.font = "bold 17px monospace";
  ctx.fillText(sub, 160, 58);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface RemoteAutoProps {
  player: MultiplayerPlayer;
  isCarrier: boolean;
  isRaceMode: boolean;
}

const RemoteAutoEntity: React.FC<RemoteAutoProps> = ({ player, isCarrier, isRaceMode }) => {
  const { camera } = useThree();
  const rbRef = useRef<RapierRigidBody | null>(null);
  const visualGroupRef = useRef<THREE.Group | null>(null);
  const spriteRef = useRef<THREE.Sprite | null>(null);
  const hornRingRef = useRef<THREE.Mesh | null>(null);
  const crownRef = useRef<THREE.Group | null>(null);

  const steerRef = useRef(0);
  const wheelSpinRef = useRef(0);
  const brakeRef = useRef(false);

  const buf = mpNetRef.remoteBuffers.get(player.id);
  const bodyColor = buf?.bc || player.bodyColor;
  const roofColor = buf?.rc || player.roofColor;
  const charId = buf?.ch || player.charId;
  const passengerCharId = buf?.pc ?? player.passengerCharId;

  const customization = useMemo<VehicleCustomization>(
    () => ({
      name: player.name,
      bodyColor,
      roofColor,
      wheelStyle: "classic",
      sticker: "horn_ok_please",
      accessory: "marigold_garland",
      hornType: "classic_peep",
    }),
    [player.name, bodyColor, roofColor]
  );

  const subText = !player.connected
    ? "RECONNECTING..."
    : isRaceMode
    ? `CP ${player.cpIdx}/8`
    : `₹${player.earnings}`;

  const nameplateTex = useMemo(
    () => makeNameplateTexture(player.name, bodyColor, subText),
    [player.name, bodyColor, subText]
  );

  useEffect(() => {
    return () => {
      nameplateTex?.dispose();
    };
  }, [nameplateTex]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const liveBuf = mpNetRef.remoteBuffers.get(player.id);
    if (!liveBuf) return;

    const serverNow = Date.now() + mpNetRef.serverOffsetMs;
    const sampled = sampleBuffer(liveBuf, serverNow - INTERP_DELAY_MS);
    if (sampled) {
      const dist = Math.hypot(sampled.x - liveBuf.visX, sampled.z - liveBuf.visZ);
      if (dist > 8.0) {
        liveBuf.visX = sampled.x;
        liveBuf.visY = sampled.y;
        liveBuf.visZ = sampled.z;
        liveBuf.visYaw = sampled.yaw;
      } else {
        const alpha = 1 - Math.exp(-22 * dt);
        liveBuf.visX = THREE.MathUtils.lerp(liveBuf.visX, sampled.x, alpha);
        liveBuf.visY = THREE.MathUtils.lerp(liveBuf.visY, Math.max(0, sampled.y), alpha);
        liveBuf.visZ = THREE.MathUtils.lerp(liveBuf.visZ, sampled.z, alpha);
        liveBuf.visYaw = lerpAngle(liveBuf.visYaw, sampled.yaw, alpha);
      }
      liveBuf.visSpd = sampled.spd;
      liveBuf.visSteer = sampled.st;
      liveBuf.visBrake = sampled.br;
      liveBuf.visHorn = sampled.hn;
      liveBuf.visWheelSpin = sampled.ws;
    }

    steerRef.current = THREE.MathUtils.lerp(steerRef.current, liveBuf.visSteer, Math.min(1, dt * 14));
    wheelSpinRef.current = liveBuf.visWheelSpin;
    brakeRef.current = liveBuf.visBrake;

    // Update solid kinematic Rapier collider so player auto physically collides with remote autos!
    const rb = rbRef.current;
    if (rb && rb.isValid()) {
      _e.set(0, liveBuf.visYaw, 0);
      _q.setFromEuler(_e);
      const curTr = rb.translation();
      if (Math.hypot(liveBuf.visX - curTr.x, liveBuf.visZ - curTr.z) > 8.0) {
        rb.setTranslation({ x: liveBuf.visX, y: liveBuf.visY, z: liveBuf.visZ }, true);
        rb.setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }, true);
      } else {
        rb.setNextKinematicTranslation({ x: liveBuf.visX, y: liveBuf.visY, z: liveBuf.visZ });
        rb.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });
      }
    }

    if (visualGroupRef.current) {
      visualGroupRef.current.position.set(liveBuf.visX, liveBuf.visY, liveBuf.visZ);
      visualGroupRef.current.rotation.set(0, liveBuf.visYaw, 0);
    }

    if (spriteRef.current) {
      const camDist = camera.position.distanceTo(
        visualGroupRef.current ? visualGroupRef.current.position : spriteRef.current.position
      );
      spriteRef.current.visible = camDist > 5.5 && camDist < 120;
    }

    // Visual horn pulse ring
    if (hornRingRef.current) {
      const horning = liveBuf.visHorn || performance.now() - liveBuf.lastHornAt < 450;
      hornRingRef.current.visible = horning;
      if (horning) {
        const s = 1 + ((state.clock.elapsedTime * 5) % 1) * 1.4;
        hornRingRef.current.scale.set(s, s, 1);
      }
    }

    if (crownRef.current) {
      crownRef.current.rotation.y = state.clock.elapsedTime * 2.2;
      crownRef.current.position.y = 3.1 + Math.sin(state.clock.elapsedTime * 4) * 0.14;
    }
  });

  return (
    <>
      <RigidBody
        ref={rbRef}
        type="kinematicPosition"
        position={player.position}
        rotation={[0, player.rotationY, 0]}
        colliders={false}
        name={`remote-player-${player.id}`}
      >
        <CuboidCollider
          args={[0.66, 0.45, 1.24]}
          position={[0, 0.45, -0.06]}
          friction={0.05}
          restitution={0.08}
        />
      </RigidBody>

      <group ref={visualGroupRef} position={player.position} rotation={[0, player.rotationY, 0]}>
        <AutoRickshawModel
          customization={customization}
          steerAngleRef={steerRef}
          wheelSpinRef={wheelSpinRef}
          isBrakingRef={brakeRef}
          castShadow={false}
          driverCharacterId={charId}
          passengerCharacterId={passengerCharId}
        />

        {nameplateTex && (
          <sprite ref={spriteRef} position={[0, 2.35, 0]} scale={[2.75, 0.72, 1]}>
            <spriteMaterial map={nameplateTex} transparent depthWrite={false} />
          </sprite>
        )}

        <mesh ref={hornRingRef} position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
          <ringGeometry args={[1.4, 1.65, 24]} />
          <meshBasicMaterial color="#FACC15" transparent opacity={0.75} side={THREE.DoubleSide} />
        </mesh>

        {isCarrier && (
          <group ref={crownRef} position={[0, 3.1, 0]}>
            <mesh>
              <octahedronGeometry args={[0.38, 0]} />
              <meshStandardMaterial color="#FACC15" emissive="#FACC15" emissiveIntensity={1.6} />
            </mesh>
          </group>
        )}
      </group>
    </>
  );
};

export const RemotePlayers: React.FC = () => {
  const room = useMultiplayerStore((s) => s.room);
  const playerId = useMultiplayerStore((s) => s.playerId);
  const match = useMultiplayerStore((s) => s.match);
  const emitState = useMultiplayerStore((s) => s.emitState);
  const screen = useGameStore((s) => s.screen);

  const lastEmitRef = useRef(0);
  const lastSigRef = useRef("");
  const lastHeartbeatRef = useRef(0);
  const localCrownRef = useRef<THREE.Group>(null);
  const pickupBeaconRef = useRef<THREE.Group>(null);
  const dropoffBeaconRef = useRef<THREE.Group>(null);
  const cpGateRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (!room) return;
    const game = useGameStore.getState();
    const nowSec = state.clock.elapsedTime;
    const live = mpNetRef.localLive;

    // Broadcast live physics state at 20 Hz (plus 1 Hz heartbeat when parked)
    if (game.screen === "playing" && nowSec - lastEmitRef.current >= EMIT_INTERVAL_SEC) {
      const sig = `${Math.round(live.x * 100)}|${Math.round(live.z * 100)}|${Math.round(live.yaw * 100)}|${Math.round(live.vx * 10)}|${Math.round(live.vz * 10)}|${Math.round(live.steer * 50)}|${live.brake ? 1 : 0}|${live.horn ? 1 : 0}|${live.passengerCharId ?? ""}`;
      const needHeartbeat = nowSec - lastHeartbeatRef.current >= 1.0;
      if (sig !== lastSigRef.current || needHeartbeat) {
        lastEmitRef.current = nowSec;
        lastSigRef.current = sig;
        if (needHeartbeat) lastHeartbeatRef.current = nowSec;
        emitState({
          x: live.x,
          y: live.y,
          z: live.z,
          yaw: live.yaw,
          vx: live.vx,
          vz: live.vz,
          st: live.steer,
          br: live.brake ? 1 : 0,
          hn: live.horn ? 1 : 0,
          ws: live.wheelSpin,
          col: live.colliding ? 1 : 0,
          bc: game.customization.bodyColor,
          rc: game.customization.roofColor,
          ch: game.selectedCharacter,
          pc: live.passengerCharId,
          er: game.sessionEarnings,
        });
      }
    }

    // Animate shared MP beacons
    if (pickupBeaconRef.current) {
      const p = 1 + Math.sin(nowSec * 5) * 0.1;
      pickupBeaconRef.current.scale.set(p, 1, p);
    }
    if (dropoffBeaconRef.current) {
      const p = 1 + Math.sin(nowSec * 6) * 0.12;
      dropoffBeaconRef.current.scale.set(p, 1, p);
    }
    if (cpGateRef.current) {
      cpGateRef.current.rotation.y = nowSec * 1.4;
    }
    if (localCrownRef.current) {
      localCrownRef.current.position.set(live.x, live.y + 3.15 + Math.sin(nowSec * 4) * 0.12, live.z);
      localCrownRef.current.rotation.y = nowSec * 2.2;
    }

    // Expose read-only diagnostic snapshot for automated two-client verification
    if (typeof window !== "undefined") {
      const remotes: Array<{ id: string; name: string; x: number; z: number; yaw: number; speedKmh: number; connected: boolean }> = [];
      for (const b of mpNetRef.remoteBuffers.values()) {
        remotes.push({
          id: b.id,
          name: b.name,
          x: Number(b.visX.toFixed(2)),
          z: Number(b.visZ.toFixed(2)),
          yaw: Number(b.visYaw.toFixed(3)),
          speedKmh: Math.round(b.visSpd),
          connected: b.connected,
        });
      }
      (window as unknown as Record<string, unknown>).__AUTO_KALESH_MP__ = {
        connected: useMultiplayerStore.getState().connected,
        pingMs: mpNetRef.pingMs,
        playerId: mpNetRef.playerId,
        roomCode: room.code,
        mode: room.mode,
        phase: mpNetRef.matchState?.phase ?? room.phase,
        localPos: [Number(live.x.toFixed(2)), Number(live.y.toFixed(2)), Number(live.z.toFixed(2))],
        remotePlayers: remotes,
        showdown: mpNetRef.matchState?.showdown
          ? {
              status: mpNetRef.matchState.showdown.passengerStatus,
              pickupPos: mpNetRef.matchState.showdown.pickupPos,
              dropoffPos: mpNetRef.matchState.showdown.dropoffPos,
              carrierId: mpNetRef.matchState.showdown.carrierId,
              snatch: mpNetRef.matchState.showdown.snatch,
            }
          : null,
        checkpointsCount: mpNetRef.matchState?.checkpoints?.length ?? 0,
      };
    }
  });

  if (!room || screen === "menu") return null;

  const remoteList = room.players.filter((p) => p.id !== playerId);
  const myRoomPlayer = room.players.find((p) => p.id === playerId);
  const sd = match?.showdown;
  const isShowdown = room.mode === "passenger_showdown" && sd;
  const isDashRace = room.mode === "dash_race" && match?.checkpoints?.length;
  const nextCp =
    isDashRace && myRoomPlayer
      ? match.checkpoints[Math.min(match.checkpoints.length - 1, myRoomPlayer.cpIdx)]
      : null;

  return (
    <group>
      {remoteList.map((p) => (
        <RemoteAutoEntity
          key={p.id}
          player={p}
          isCarrier={Boolean(isShowdown && sd.passengerStatus === "onboard" && sd.carrierId === p.id)}
          isRaceMode={room.mode === "dash_race"}
        />
      ))}

      {/* Synchronized Multiplayer Passenger Showdown Beacons & Shared Waiting Passenger */}
      {isShowdown && sd.passengerStatus === "waiting" && (
        <group position={sd.pickupPos}>
          <group ref={pickupBeaconRef}>
            <mesh position={[0, 3.2, 0]}>
              <cylinderGeometry args={[0.14, 0.45, 6.4, 16, 1, true]} />
              <meshBasicMaterial color="#FACC15" transparent opacity={0.35} side={THREE.DoubleSide} />
            </mesh>
            <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[3.2, 3.7, 32]} />
              <meshBasicMaterial color="#FACC15" transparent opacity={0.85} side={THREE.DoubleSide} />
            </mesh>
          </group>
          <group position={[0.6, 0, 0.6]}>
            <RiggedCharacter
              characterId={sd.passengerCharId}
              mode="idle"
              castShadow={false}
            />
          </group>
        </group>
      )}

      {isShowdown && sd.passengerStatus === "onboard" && (
        <group position={sd.dropoffPos}>
          <group ref={dropoffBeaconRef}>
            <mesh position={[0, 4.0, 0]}>
              <cylinderGeometry args={[0.2, 0.85, 8.0, 16, 1, true]} />
              <meshBasicMaterial color="#10B981" transparent opacity={0.4} side={THREE.DoubleSide} />
            </mesh>
            <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[4.8, 5.8, 32]} />
              <meshBasicMaterial color="#10B981" transparent opacity={0.85} side={THREE.DoubleSide} />
            </mesh>
          </group>
        </group>
      )}

      {isShowdown && sd.passengerStatus === "onboard" && sd.carrierId === playerId && (
        <group ref={localCrownRef}>
          <mesh>
            <octahedronGeometry args={[0.38, 0]} />
            <meshStandardMaterial color="#FACC15" emissive="#FACC15" emissiveIntensity={1.6} />
          </mesh>
        </group>
      )}

      {/* Synchronized Multiplayer Dash Race Next Checkpoint */}
      {nextCp && myRoomPlayer && myRoomPlayer.cpIdx < (match?.checkpoints.length ?? 0) && (
        <group position={nextCp.pos}>
          <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[7.4, 8.6, 32]} />
            <meshBasicMaterial color="#F97316" transparent opacity={0.85} side={THREE.DoubleSide} />
          </mesh>
          <group ref={cpGateRef} position={[0, 3.8, 0]}>
            <mesh>
              <octahedronGeometry args={[0.8, 0]} />
              <meshStandardMaterial color="#F97316" emissive="#FACC15" emissiveIntensity={1.4} />
            </mesh>
          </group>
        </group>
      )}
    </group>
  );
};
