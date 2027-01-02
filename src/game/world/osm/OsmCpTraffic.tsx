"use client";

import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RapierRigidBody, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { GlbVehicleMesh, GlbVehicleType, VEHICLE_SPECS } from "@/game/vehicles/GlbVehicleMesh";
import { CharacterId } from "@/game/characters/characterCatalog";
import { devTelemetryRef } from "@/game/optimization/devTelemetry";
import { useGameStore } from "@/stores/useGameStore";
import { useCpOsmData } from "./cpMapData";
import { smoothRoadPolyline } from "./roadSpline";

interface LoopAgent {
  id: string;
  loopKey: "innerCircle" | "outerCircle";
  kind: GlbVehicleType;
  driver: CharacterId;
  passenger?: CharacterId | null;
  helmet?: string | null;
  s: number;
  speed: number;
  laneOffset: number;
  worldX: number;
  worldZ: number;
  yaw: number;
  halfW: number;
  halfH: number;
  halfL: number;
}

const LOOP_SPECS: Array<{
  id: string;
  loopKey: "innerCircle" | "outerCircle";
  kind: GlbVehicleType;
  driver: CharacterId;
  passenger?: CharacterId | null;
  helmet?: string | null;
  frac: number;
  speed: number;
  laneOffset: number;
}> = [
  { id: "cp-in-auto-1", loopKey: "innerCircle", kind: "auto", driver: "babu", passenger: "priya", frac: 0.08, speed: 8.6, laneOffset: -2.2 },
  { id: "cp-in-scoot-1", loopKey: "innerCircle", kind: "scooter", driver: "priya", helmet: "#991B1B", frac: 0.28, speed: 9.8, laneOffset: 2.1 },
  { id: "cp-in-er-1", loopKey: "innerCircle", kind: "erickshaw", driver: "raju", passenger: "babu", frac: 0.48, speed: 6.4, laneOffset: -2.4 },
  { id: "cp-in-sedan-1", loopKey: "innerCircle", kind: "sedan", driver: "vikram", frac: 0.68, speed: 10.6, laneOffset: 2.2 },
  { id: "cp-in-cycle-1", loopKey: "innerCircle", kind: "bicycle", driver: "raju", frac: 0.86, speed: 4.5, laneOffset: 4.2 },

  { id: "cp-out-bus-1", loopKey: "outerCircle", kind: "city_bus", driver: "babu", frac: 0.05, speed: 8.2, laneOffset: 2.6 },
  { id: "cp-out-auto-1", loopKey: "outerCircle", kind: "auto", driver: "raju", frac: 0.24, speed: 9.0, laneOffset: -2.3 },
  { id: "cp-out-moto-1", loopKey: "outerCircle", kind: "motorcycle", driver: "vikram", helmet: "#1E293B", frac: 0.44, speed: 11.4, laneOffset: -2.1 },
  { id: "cp-out-hatch-1", loopKey: "outerCircle", kind: "hatchback", driver: "priya", frac: 0.65, speed: 10.4, laneOffset: 2.1 },
  { id: "cp-out-scoot-1", loopKey: "outerCircle", kind: "scooter", driver: "priya", helmet: "#0F4C81", frac: 0.84, speed: 9.4, laneOffset: 3.4 },
];

function computeCumulativeLengths(pts: [number, number][]) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return { cum, total: cum[cum.length - 1] || 1 };
}

function sampleLoop(
  pts: [number, number][],
  cum: number[],
  total: number,
  sRaw: number,
  laneOffset: number
): { x: number; z: number; yaw: number } {
  const s = ((sRaw % total) + total) % total;
  let i = 0;
  while (i < cum.length - 2 && cum[i + 1] < s) i++;
  const segLen = Math.max(0.01, cum[i + 1] - cum[i]);
  const t = (s - cum[i]) / segLen;
  const a = pts[i];
  const b = pts[i + 1];
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  return {
    x: a[0] + dx * t + nx * laneOffset,
    z: a[1] + dz * t + nz * laneOffset,
    yaw: Math.atan2(dx, dz),
  };
}

function lerpAngle(a: number, b: number, t: number): number {
  const diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

const _euler = new THREE.Euler();
const _quat = new THREE.Quaternion();

/** Real road-loop AI traffic driving on Connaught Place Inner & Outer Circles with visible riders/drivers */
export const OsmCpTraffic: React.FC<{ isNight: boolean }> = ({ isNight }) => {
  const data = useCpOsmData();
  const rbRefs = useRef<(RapierRigidBody | null)[]>([]);
  const visRefs = useRef<(THREE.Group | null)[]>([]);

  const loops = useMemo(() => {
    if (!data) return null;
    const rawInner = data.trafficLoops.innerCircle?.pts ?? [];
    const rawOuter = data.trafficLoops.outerCircle?.pts ?? [];
    if (rawInner.length < 4 || rawOuter.length < 4) return null;
    const innerPts = smoothRoadPolyline(rawInner, true);
    const outerPts = smoothRoadPolyline(rawOuter, true);
    return {
      innerCircle: { pts: innerPts, ...computeCumulativeLengths(innerPts) },
      outerCircle: { pts: outerPts, ...computeCumulativeLengths(outerPts) },
    };
  }, [data]);

  const agents = useMemo<LoopAgent[]>(() => {
    if (!loops) return [];
    return LOOP_SPECS.map((sp) => {
      const lp = loops[sp.loopKey];
      const s0 = sp.frac * lp.total;
      const p0 = sampleLoop(lp.pts, lp.cum, lp.total, s0, sp.laneOffset);
      const spec = VEHICLE_SPECS[sp.kind];
      return {
        ...sp,
        s: s0,
        worldX: p0.x,
        worldZ: p0.z,
        yaw: p0.yaw,
        halfW: Math.max(0.32, spec.shadowW * 0.48),
        halfH: sp.kind === "city_bus" ? 1.55 : sp.kind === "sedan" || sp.kind === "hatchback" ? 0.74 : 0.85,
        halfL: Math.max(0.85, spec.shadowL * 0.48),
      };
    });
  }, [loops]);

  useFrame((_, delta) => {
    if (!loops || agents.length === 0) return;
    if (useGameStore.getState().screen === "paused") return;
    const playerPos = devTelemetryRef.current.playerPos;
    // Skip simulation overhead completely while player is inside the south starter city!
    if (playerPos[2] > -120) return;

    const dt = Math.min(delta, 0.05);
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      const lp = loops[a.loopKey];
      const fx = Math.sin(a.yaw);
      const fz = Math.cos(a.yaw);
      const rx = Math.cos(a.yaw);
      const rz = -Math.sin(a.yaw);

      // Yield cleanly to player auto / on-foot pedestrian ahead
      const dpX = playerPos[0] - a.worldX;
      const dpZ = playerPos[2] - a.worldZ;
      const fwdP = dpX * fx + dpZ * fz;
      const latP = Math.abs(dpX * rx + dpZ * rz);
      const blocked = fwdP > 0 && fwdP < a.halfL + 4.8 && latP < a.halfW + 1.5;

      const nextS = blocked ? a.s : a.s + a.speed * dt;
      const pose = sampleLoop(lp.pts, lp.cum, lp.total, nextS, a.laneOffset);
      a.s = nextS;
      a.worldX = pose.x;
      a.worldZ = pose.z;
      a.yaw = lerpAngle(a.yaw, pose.yaw, Math.min(1, dt * 8.5));

      const vis = visRefs.current[i];
      if (vis) vis.visible = Math.hypot(pose.x - playerPos[0], pose.z - playerPos[2]) < 210;

      const rb = rbRefs.current[i];
      if (rb) {
        rb.setNextKinematicTranslation({ x: pose.x, y: 0, z: pose.z });
        _euler.set(0, pose.yaw, 0);
        _quat.setFromEuler(_euler);
        rb.setNextKinematicRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w });
      }
    }
  });

  if (!loops || agents.length === 0) return null;

  return (
    <group>
      {agents.map((a, idx) => (
        <RigidBody
          key={a.id}
          ref={(el) => {
            rbRefs.current[idx] = el;
          }}
          type="kinematicPosition"
          colliders={false}
          position={[a.worldX, 0, a.worldZ]}
          rotation={[0, a.yaw, 0]}
        >
          <CuboidCollider args={[a.halfW, a.halfH, a.halfL]} position={[0, a.halfH, 0]} />
          <group
            ref={(el) => {
              visRefs.current[idx] = el;
            }}
          >
            <GlbVehicleMesh
              type={a.kind}
              isNight={isNight}
              castShadow={false}
              hasDriver
              driverCharId={a.driver}
              passengerCharId={a.passenger ?? null}
              helmetColor={a.helmet}
              isMoving
            />
          </group>
        </RigidBody>
      ))}
    </group>
  );
};
