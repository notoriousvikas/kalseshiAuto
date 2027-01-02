"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RapierRigidBody, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { useGameStore } from "@/stores/useGameStore";
import { memeAudioEngine } from "@/game/audio/memeAudioEngine";
import {
  GlbVehicleMesh,
  GlbVehicleType,
  VEHICLE_SPECS,
} from "@/game/vehicles/GlbVehicleMesh";
import { GlbPropMesh } from "@/game/world/GlbPropMesh";
import { RiggedCharacter } from "@/game/vehicles/RiggedCharacter";
import { CharacterId } from "@/game/characters/characterCatalog";
import { ROAD_COORDS } from "@/game/config/constants";
import { isPointOnDrivableRoad } from "@/game/physics/roadBoundaries";
import { devTelemetryRef } from "@/game/optimization/devTelemetry";
import {
  PedestrianAiState,
  StopReason,
  TrafficSignalPhase,
  VehicleAiState,
  aiDebugSnapshotRef,
  trafficSignalRef,
} from "./trafficState";

export type { VehicleAiState, PedestrianAiState, StopReason, TrafficSignalPhase, AiDebugSnapshot } from "./trafficState";
export { aiDebugSnapshotRef, trafficSignalRef } from "./trafficState";

interface TrafficAgent {
  id: string;
  kind: GlbVehicleType;
  axis: "x" | "z";
  laneCoord: number;
  pos: number;
  dir: 1 | -1;
  maxSpeed: number;
  accel: number;
  brake: number;
  currentSpeed: number;
  worldX: number;
  worldZ: number;
  yaw: number;
  state: VehicleAiState;
  stopReason: StopReason;
  busPauseTimer: number;
  stuckTimer: number;
  lastTurnCoord?: number;
  turnCooldown: number;
  halfW: number;
  halfH: number;
  halfL: number;
  roundaboutRadius: number;
  activeTurn?: {
    p0x: number;
    p0z: number;
    p1x: number;
    p1z: number;
    p2x: number;
    p2z: number;
    t: number;
    len: number;
    nextAxis: "x" | "z";
    nextDir: 1 | -1;
    nextLaneCoord: number;
    exitPos: number;
  } | null;
}

interface PedestrianAgent {
  id: string;
  charId: CharacterId;
  role: "patrol" | "park_stroll" | "converse" | "browse" | "wait_stop" | "seated";
  axis: "x" | "z";
  sidewalkCoord: number;
  pos: number;
  minPos: number;
  maxPos: number;
  dir: 1 | -1;
  fixedX?: number;
  fixedZ?: number;
  fixedYaw?: number;
  speed: number;
  state: PedestrianAiState;
  stopReason: StopReason;
  idleTimer: number;
}

interface CowAgent {
  id: string;
  variant: "brahman_cow" | "zebu_cow";
  x: number;
  z: number;
  yaw: number;
  phase: number;
}

const VEHICLE_COLLIDER_HEIGHT: Record<GlbVehicleType, number> = {
  city_bus: 1.55,
  school_bus: 1.5,
  ambulance: 1.25,
  delivery_van: 1.25,
  suv: 0.92,
  sedan: 0.72,
  hatchback: 0.74,
  erickshaw: 0.92,
  auto: 0.92,
  scooter: 0.65,
  motorcycle: 0.68,
  bicycle: 0.58,
};

const VEHICLE_DYNAMICS: Record<
  GlbVehicleType,
  { accel: number; brake: number; rbRadius: number }
> = {
  city_bus: { accel: 2.2, brake: 5.5, rbRadius: 6.2 },
  school_bus: { accel: 2.4, brake: 5.8, rbRadius: 6.1 },
  ambulance: { accel: 5.2, brake: 8.5, rbRadius: 5.9 },
  delivery_van: { accel: 3.6, brake: 7.0, rbRadius: 5.9 },
  suv: { accel: 4.5, brake: 8.2, rbRadius: 5.85 },
  sedan: { accel: 4.8, brake: 8.5, rbRadius: 5.8 },
  hatchback: { accel: 4.6, brake: 8.4, rbRadius: 5.75 },
  erickshaw: { accel: 3.2, brake: 6.5, rbRadius: 5.6 },
  auto: { accel: 4.0, brake: 7.8, rbRadius: 5.6 },
  scooter: { accel: 4.9, brake: 8.8, rbRadius: 5.45 },
  motorcycle: { accel: 5.6, brake: 9.2, rbRadius: 5.45 },
  bicycle: { accel: 2.6, brake: 6.2, rbRadius: 5.35 },
};

type InitialTrafficSpec = {
  id: string;
  kind: GlbVehicleType;
  axis: "x" | "z";
  laneCoord: number;
  pos: number;
  dir: 1 | -1;
  maxSpeed: number;
};

// Left-hand Delhi driving: +Z -> roadX + 3.4, -Z -> roadX - 3.4, +X -> roadZ - 3.4, -X -> roadZ + 3.4
// Player spawn [3.2, 0.08, -10] stays clear on startup!
const INITIAL_TRAFFIC: InitialTrafficSpec[] = [
  { id: "bus-1", kind: "city_bus", axis: "z", laneCoord: -3.4, pos: -48, dir: -1, maxSpeed: 9.0 },
  { id: "bus-2", kind: "city_bus", axis: "z", laneCoord: 3.4, pos: 38, dir: 1, maxSpeed: 8.8 },
  { id: "sbus-1", kind: "school_bus", axis: "x", laneCoord: -59.4, pos: -82, dir: 1, maxSpeed: 8.6 },
  { id: "sedan-1", kind: "sedan", axis: "z", laneCoord: -3.4, pos: -22, dir: -1, maxSpeed: 13.0 },
  { id: "sedan-2", kind: "sedan", axis: "x", laneCoord: 3.4, pos: 28, dir: -1, maxSpeed: 12.6 },
  { id: "hatch-1", kind: "hatchback", axis: "z", laneCoord: 3.4, pos: -72, dir: 1, maxSpeed: 12.4 },
  { id: "hatch-2", kind: "hatchback", axis: "z", laneCoord: -59.4, pos: 75, dir: -1, maxSpeed: 12.2 },
  { id: "suv-1", kind: "suv", axis: "x", laneCoord: 3.4, pos: 68, dir: -1, maxSpeed: 13.4 },
  { id: "suv-2", kind: "suv", axis: "z", laneCoord: 59.4, pos: -95, dir: 1, maxSpeed: 12.8 },
  { id: "auto-1", kind: "auto", axis: "z", laneCoord: -3.4, pos: -86, dir: -1, maxSpeed: 10.2 },
  { id: "auto-2", kind: "auto", axis: "x", laneCoord: -3.4, pos: -44, dir: 1, maxSpeed: 10.6 },
  { id: "er-1", kind: "erickshaw", axis: "z", laneCoord: -52.6, pos: -30, dir: 1, maxSpeed: 7.4 },
  { id: "er-2", kind: "erickshaw", axis: "x", laneCoord: 59.4, pos: 45, dir: -1, maxSpeed: 7.4 },
  { id: "scoot-1", kind: "scooter", axis: "z", laneCoord: -3.4, pos: 65, dir: -1, maxSpeed: 11.8 },
  { id: "moto-1", kind: "motorcycle", axis: "x", laneCoord: -3.4, pos: 95, dir: 1, maxSpeed: 14.0 },
  { id: "van-1", kind: "delivery_van", axis: "z", laneCoord: 52.6, pos: 40, dir: -1, maxSpeed: 11.0 },
  { id: "amb-1", kind: "ambulance", axis: "x", laneCoord: 52.6, pos: -108, dir: 1, maxSpeed: 14.8 },
  // Kerbside Delhi Roadster Bicycles (left-hand outer shoulder!)
  { id: "cycle-1", kind: "bicycle", axis: "z", laneCoord: -5.3, pos: -34, dir: -1, maxSpeed: 4.6 },
  { id: "cycle-2", kind: "bicycle", axis: "z", laneCoord: 5.3, pos: 24, dir: 1, maxSpeed: 4.4 },
];

const INITIAL_PEDS: Omit<PedestrianAgent, "state" | "stopReason" | "idleTimer">[] = [
  // Sidewalk patrols & zebra crossings
  { id: "ped-1", charId: "priya", role: "patrol", axis: "z", sidewalkCoord: -9.1, pos: -40, minPos: -108, maxPos: 108, dir: 1, speed: 1.65 },
  { id: "ped-2", charId: "vikram", role: "patrol", axis: "z", sidewalkCoord: 9.1, pos: 26, minPos: -108, maxPos: 108, dir: -1, speed: 1.85 },
  { id: "ped-3", charId: "raju", role: "patrol", axis: "x", sidewalkCoord: -47.2, pos: -30, minPos: -108, maxPos: 108, dir: 1, speed: 1.75 },
  { id: "ped-4", charId: "babu", role: "patrol", axis: "x", sidewalkCoord: 47.2, pos: 44, minPos: -108, maxPos: 108, dir: -1, speed: 1.8 },
  { id: "ped-5", charId: "priya", role: "patrol", axis: "z", sidewalkCoord: -64.8, pos: -10, minPos: -108, maxPos: 108, dir: 1, speed: 1.65 },
  { id: "ped-6", charId: "vikram", role: "patrol", axis: "z", sidewalkCoord: 64.8, pos: 15, minPos: -108, maxPos: 108, dir: -1, speed: 1.9 },
  // Shanti Vatika Public Park sandstone walkway strollers
  { id: "ped-pk1", charId: "priya", role: "park_stroll", axis: "x", sidewalkCoord: 28, pos: -38, minPos: -43, maxPos: -13, dir: 1, speed: 1.15 },
  { id: "ped-pk2", charId: "raju", role: "park_stroll", axis: "z", sidewalkCoord: -28, pos: 16, minPos: 13, maxPos: 43, dir: 1, speed: 1.05 },
  // Conversing pair outside CP West Colonnade
  { id: "ped-conv1", charId: "babu", role: "converse", axis: "z", sidewalkCoord: -9.8, pos: -18, minPos: -18, maxPos: -18, dir: 1, fixedX: -9.8, fixedZ: -17.6, fixedYaw: Math.PI * 0.9, speed: 0 },
  { id: "ped-conv2", charId: "vikram", role: "converse", axis: "z", sidewalkCoord: -9.8, pos: -19, minPos: -19, maxPos: -19, dir: 1, fixedX: -9.6, fixedZ: -19.2, fixedYaw: -0.15, speed: 0 },
  // Browsing chai tapri & waiting at Auto Stand
  { id: "ped-chai", charId: "raju", role: "browse", axis: "z", sidewalkCoord: -17.8, pos: -10.8, minPos: -10.8, maxPos: -10.8, dir: 1, fixedX: -17.8, fixedZ: -10.8, fixedYaw: -Math.PI / 2, speed: 0 },
  { id: "ped-wait", charId: "priya", role: "wait_stop", axis: "z", sidewalkCoord: 13.0, pos: 22.8, minPos: 22.8, maxPos: 22.8, dir: 1, fixedX: 13.0, fixedZ: 22.8, fixedYaw: -Math.PI / 2, speed: 0 },
  // Seated commuter resting on Shanti Vatika north park bench (uses naturally seated GLB!)
  { id: "ped-seat", charId: "babu", role: "seated", axis: "z", sidewalkCoord: -28, pos: 23.2, minPos: 23.2, maxPos: 23.2, dir: 1, fixedX: -28, fixedZ: 23.15, fixedYaw: 0, speed: 0 },
];

/** Additional distinct CC0 Delhi street commuters (expands visual variety to 7 unique humans!) */
const EXTRA_STREET_COMMUTERS: Array<{
  id: string;
  prop: "casual_woman" | "streetwear_man";
  x: number;
  z: number;
  yaw: number;
}> = [
  { id: "commuter-cp-east", prop: "casual_woman", x: 9.2, z: -13.5, yaw: -Math.PI * 0.65 },
  { id: "commuter-cp-west", prop: "streetwear_man", x: -9.3, z: -26.5, yaw: Math.PI * 0.45 },
];

const TRAFFIC_DRIVER_ASSIGNMENT: Record<
  string,
  { driver: CharacterId; passenger?: CharacterId | null; helmet?: string | null }
> = {
  "auto-1": { driver: "babu", passenger: "priya" },
  "auto-2": { driver: "raju" },
  "er-1": { driver: "raju", passenger: "priya" },
  "er-2": { driver: "vikram", passenger: "babu" },
  "scoot-1": { driver: "priya", helmet: "#991B1B" },
  "moto-1": { driver: "vikram", helmet: "#1E293B" },
  "cycle-1": { driver: "raju", helmet: null },
  "cycle-2": { driver: "vikram", helmet: null },
};

const ROADSIDE_COWS: CowAgent[] = [
  { id: "cow-park", variant: "brahman_cow", x: -11.4, z: 42.5, yaw: -0.8, phase: 0.2 },
  { id: "cow-market", variant: "zebu_cow", x: -48.6, z: -26.0, yaw: 1.4, phase: 2.1 },
  { id: "cow-ig", variant: "brahman_cow", x: 14.2, z: 73.5, yaw: 2.3, phase: 4.0 },
];

const BIRD_COUNT = 12;

/** Instanced soaring Delhi crows / pigeons circling peacefully overhead (1 draw call!) */
const AmbientBirds: React.FC = () => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const seeds = useMemo(
    () =>
      Array.from({ length: BIRD_COUNT }, (_, i) => ({
        cx: i < 6 ? -18 : 22,
        cz: i < 6 ? 18 : 68,
        r: 14 + (i % 4) * 5.5,
        h: 22 + (i % 5) * 2.4,
        spd: 0.22 + (i % 3) * 0.06,
        phase: i * 1.13,
      })),
    []
  );

  // Simple crisp V-wing chevron bird silhouette (2 triangles)
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const verts = new Float32Array([
      0, 0, 0.25, -0.75, 0.14, -0.18, 0, 0, -0.14,
      0, 0, 0.25, 0, 0, -0.14, 0.75, 0.14, -0.18,
    ]);
    g.setAttribute("position", new THREE.BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  }, []);

  useEffect(() => () => geo.dispose(), [geo]);

  useFrame((state) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const ang = t * s.spd + s.phase;
      const x = s.cx + Math.cos(ang) * s.r;
      const z = s.cz + Math.sin(ang) * s.r;
      const y = s.h + Math.sin(t * 1.4 + s.phase) * 0.9;
      const flap = 0.72 + Math.sin(t * 9.5 + s.phase) * 0.35;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, -ang, 0.12);
      dummy.scale.set(1, flap, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[geo, undefined, BIRD_COUNT]} frustumCulled={false}>
      <meshBasicMaterial color="#1F2937" side={THREE.DoubleSide} />
    </instancedMesh>
  );
};

function computeLaneYaw(axis: "x" | "z", dir: 1 | -1): number {
  return axis === "z" ? (dir === 1 ? 0 : Math.PI) : dir === 1 ? Math.PI / 2 : -Math.PI / 2;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

// Reusable scratch math objects (zero allocations in useFrame)
const SCRATCH_EULER = new THREE.Euler();
const SCRATCH_QUAT = new THREE.Quaternion();

export const DelhiTraffic: React.FC<{ isNight: boolean }> = ({ isNight }) => {
  const rbRefs = useRef<(RapierRigidBody | null)[]>([]);
  const visualRefs = useRef<(THREE.Group | null)[]>([]);
  const pedRefs = useRef<(THREE.Group | null)[]>([]);
  const cowRefs = useRef<(THREE.Group | null)[]>([]);

  const agents = useMemo<TrafficAgent[]>(
    () =>
      INITIAL_TRAFFIC.map((a) => {
        const spec = VEHICLE_SPECS[a.kind];
        const dyn = VEHICLE_DYNAMICS[a.kind];
        const wx = a.axis === "x" ? a.pos : a.laneCoord;
        const wz = a.axis === "z" ? a.pos : a.laneCoord;
        return {
          ...a,
          accel: dyn.accel,
          brake: dyn.brake,
          roundaboutRadius: dyn.rbRadius,
          currentSpeed: a.maxSpeed * 0.65,
          worldX: wx,
          worldZ: wz,
          yaw: computeLaneYaw(a.axis, a.dir),
          state: "SPAWN",
          stopReason: "NONE",
          busPauseTimer: 0,
          stuckTimer: 0,
          turnCooldown: 0,
          halfW: Math.max(0.32, spec.shadowW * 0.48),
          halfH: VEHICLE_COLLIDER_HEIGHT[a.kind],
          halfL: Math.max(0.85, spec.shadowL * 0.48),
        };
      }),
    []
  );

  const peds = useMemo<PedestrianAgent[]>(
    () =>
      INITIAL_PEDS.map((p) => ({
        ...p,
        state:
          p.role === "converse"
            ? "CONVERSE"
            : p.role === "browse"
            ? "BROWSE_STALL"
            : p.role === "wait_stop"
            ? "WAIT_BUS_STOP"
            : p.role === "seated"
            ? "SEATED"
            : p.role === "park_stroll"
            ? "PARK_STROLL"
            : "WALK",
        stopReason: "NONE",
        idleTimer: 0,
      })),
    []
  );

  const [brakingMap, setBrakingMap] = useState<Record<string, boolean>>({});
  const lastBrakeSyncRef = useRef(0);
  const lastDebugSyncRef = useRef(0);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const store = useGameStore.getState();
    if (store.screen === "paused") return;

    const playerPos = store.isOnFoot
      ? store.footPosition
      : devTelemetryRef.current.playerPos;
    const isHonking = !store.isOnFoot && devTelemetryRef.current.vehicleSpeedKmh >= 0 && store.telemetry.isHonking;
    const t = state.clock.elapsedTime;

    // Realistic 26s 4-phase Delhi traffic signal cycle (shared with IndianCity signal lenses!)
    const cycle = t % 26;
    const phase: TrafficSignalPhase =
      cycle < 11
        ? "NS_GREEN"
        : cycle < 13.5
        ? "NS_AMBER"
        : cycle < 23.5
        ? "EW_GREEN"
        : "EW_AMBER";
    const nsGreen = phase === "NS_GREEN";
    const ewGreen = phase === "EW_GREEN";
    trafficSignalRef.current.phase = phase;
    trafficSignalRef.current.nsGreen = nsGreen;
    trafficSignalRef.current.ewGreen = ewGreen;

    let brakeStateChanged = false;
    let stuckCount = 0;

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (a.state === "SPAWN") a.state = "FOLLOW_LANE";
      if (a.turnCooldown > 0) a.turnCooldown -= dt;

      const fx = Math.sin(a.yaw);
      const fz = Math.cos(a.yaw);
      const rx = Math.cos(a.yaw);
      const rz = -Math.sin(a.yaw);

      const distToPlayer = Math.hypot(a.worldX - playerPos[0], a.worldZ - playerPos[2]);
      const visGrp = visualRefs.current[i];
      if (visGrp) visGrp.visible = distToPlayer < 120;

      let reason: StopReason = "NONE";
      let targetSpeed = a.maxSpeed;

      // 1. Directional player obstacle yield (ONLY if player is ahead in this lane!)
      const dpX = playerPos[0] - a.worldX;
      const dpZ = playerPos[2] - a.worldZ;
      const fwdDotPlayer = dpX * fx + dpZ * fz;
      const latPlayer = Math.abs(dpX * rx + dpZ * rz);
      const stopDistPlayer = a.halfL + (store.isOnFoot ? 2.4 : 3.2);
      if (fwdDotPlayer > 0.2 && fwdDotPlayer < stopDistPlayer + 5.0 && latPlayer < a.halfW + 1.35) {
        reason = "PLAYER_AHEAD";
        targetSpeed = fwdDotPlayer < stopDistPlayer + 1.4 ? 0 : a.maxSpeed * 0.35;
        if (store.screen === "playing" && !store.isOnFoot && fwdDotPlayer < stopDistPlayer + 2) {
          memeAudioEngine.trigger("traffic_jam");
        }
        // Subtle horn yield reaction for light vehicles
        if (isHonking && distToPlayer < 11 && (a.kind === "bicycle" || a.kind === "scooter")) {
          targetSpeed = Math.max(targetSpeed, 1.5);
        }
      }

      // 2. Traffic signal compliance (RED stops cleanly, AMBER decelerates!)
      if (reason === "NONE") {
        const isGreen = a.axis === "z" ? nsGreen : ewGreen;
        const isAmber = a.axis === "z" ? phase === "NS_AMBER" : phase === "EW_AMBER";
        if (!isGreen) {
          for (const rc of ROAD_COORDS) {
            const distToStop = (rc - a.dir * (9.5 + a.halfL * 0.4) - a.pos) * a.dir;
            if (distToStop > 0 && distToStop < 12) {
              if (distToStop < 4.5) {
                reason = isAmber ? "AMBER_LIGHT" : "RED_LIGHT";
                targetSpeed = isAmber ? Math.min(a.maxSpeed * 0.35, 3.0) : 0;
              } else {
                reason = isAmber ? "AMBER_LIGHT" : "RED_LIGHT";
                targetSpeed = a.maxSpeed * 0.45;
              }
              break;
            }
          }
        }
      }

      // 3. Same-lane following headway
      if (reason === "NONE") {
        for (let j = 0; j < agents.length; j++) {
          if (i === j) continue;
          const b = agents[j];
          if (b.axis === a.axis && Math.abs(b.laneCoord - a.laneCoord) < 1.9 && b.dir === a.dir) {
            const gap = (b.pos - a.pos) * a.dir - (a.halfL + b.halfL);
            if (gap > -1.0 && gap < 11) {
              reason = "VEHICLE_AHEAD";
              targetSpeed = gap < 3.6 ? 0 : Math.min(a.maxSpeed, b.currentSpeed * 0.78);
              break;
            }
          }
        }
      }

      // 4. City Bus Stop Pull-In / Wait / Merge FSM
      if (a.kind === "city_bus" && reason === "NONE") {
        if (a.busPauseTimer > 0) {
          a.busPauseTimer -= dt;
          reason = "BUS_STOP";
          targetSpeed = 0;
          a.state = a.busPauseTimer > 0.45 ? "WAIT" : "MERGE_BACK";
        } else if (Math.abs(Math.abs(a.pos) - 42) < 0.45) {
          a.busPauseTimer = 2.6;
          reason = "BUS_STOP";
          targetSpeed = 0;
          a.state = "PULL_IN";
        } else if (Math.abs(Math.abs(a.pos) - 47) < 2.2) {
          a.state = "APPROACH_STOP";
        }
      }

      // Vehicle-specific realistic acceleration & braking
      const prevStopped = a.currentSpeed < 0.35;
      const rate = targetSpeed < a.currentSpeed ? a.brake : a.accel;
      if (a.currentSpeed < targetSpeed) {
        a.currentSpeed = Math.min(targetSpeed, a.currentSpeed + rate * dt);
      } else {
        a.currentSpeed = Math.max(targetSpeed, a.currentSpeed - rate * dt);
      }
      const nowStopped = a.currentSpeed < 0.35;
      if (prevStopped !== nowStopped) brakeStateChanged = true;

      a.stopReason = reason;
      if (reason !== "BUS_STOP") {
        if (targetSpeed === 0 && a.currentSpeed < 0.5) a.state = "STOP";
        else if (targetSpeed < a.maxSpeed * 0.88) a.state = "SLOW_DOWN";
        else if (a.state === "STOP" || a.state === "SLOW_DOWN") a.state = "RESUME";
        else a.state = "FOLLOW_LANE";
      }

      if (nowStopped && reason === "NONE") {
        a.stuckTimer += dt;
        if (a.stuckTimer > 4.5) {
          stuckCount++;
          // Gentle stuck recovery nudge
          a.currentSpeed = Math.max(1.2, a.currentSpeed);
        }
      } else {
        a.stuckTimer = 0;
      }

      // Advance along curved Bézier turn arc OR straight lane (ZERO instant teleport snapping at intersections!)
      const prevX = a.worldX;
      const prevZ = a.worldZ;
      let nx = prevX;
      let nz = prevZ;
      let inRoundabout = false;

      if (a.activeTurn) {
        const tn = a.activeTurn;
        // Gently slow down through intersection turning arcs for believable cornering
        const turnCap = Math.min(a.maxSpeed, 6.4);
        if (a.currentSpeed > turnCap) {
          a.currentSpeed = Math.max(turnCap, a.currentSpeed - a.brake * dt);
        }
        if (a.currentSpeed > 0.05) {
          tn.t = Math.min(1, tn.t + (a.currentSpeed * dt) / Math.max(1.0, tn.len));
        }
        const omt = 1 - tn.t;
        nx = omt * omt * tn.p0x + 2 * omt * tn.t * tn.p1x + tn.t * tn.t * tn.p2x;
        nz = omt * omt * tn.p0z + 2 * omt * tn.t * tn.p1z + tn.t * tn.t * tn.p2z;
        a.state = "TURN";
        if (tn.t >= 1) {
          a.axis = tn.nextAxis;
          a.dir = tn.nextDir;
          a.laneCoord = tn.nextLaneCoord;
          a.pos = tn.exitPos;
          a.activeTurn = null;
          a.turnCooldown = 2.4;
        }
      } else {
        if (a.currentSpeed > 0.05) {
          a.pos += a.dir * a.currentSpeed * dt;
          if (a.pos > 142) {
            a.pos = -142;
            a.lastTurnCoord = undefined;
          }
          if (a.pos < -142) {
            a.pos = 142;
            a.lastTurnCoord = undefined;
          }

          // Initiate smooth quadratic Bézier turn arc when approaching an intersection (7.8m before center!)
          if (a.kind !== "city_bus" && a.kind !== "bicycle" && a.turnCooldown <= 0) {
            for (const rc of ROAD_COORDS) {
              if (rc === 0 && Math.abs(a.laneCoord) < 7) continue; // Arc around roundabout instead!
              const distToCenter = (rc - a.pos) * a.dir;
              if (distToCenter > 4.2 && distToCenter < 8.4 && a.lastTurnCoord !== rc) {
                a.lastTurnCoord = rc;
                if (Math.random() < 0.24) {
                  const newAxis: "x" | "z" = a.axis === "z" ? "x" : "z";
                  const newDir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
                  const laneOffset =
                    newAxis === "z" ? (newDir === 1 ? 3.4 : -3.4) : newDir === 1 ? -3.4 : 3.4;
                  const nextLane = rc + laneOffset;
                  const exitPos = a.laneCoord + newDir * 7.8;
                  const p0x = a.axis === "x" ? a.pos : a.laneCoord;
                  const p0z = a.axis === "z" ? a.pos : a.laneCoord;
                  const p1x = a.axis === "x" ? rc : a.laneCoord;
                  const p1z = a.axis === "z" ? rc : a.laneCoord;
                  const p2x = newAxis === "x" ? exitPos : nextLane;
                  const p2z = newAxis === "z" ? exitPos : nextLane;

                  // Refuse turn if curve midpoint/exit hits player, another car, or leaves asphalt
                  const midX = 0.25 * p0x + 0.5 * p1x + 0.25 * p2x;
                  const midZ = 0.25 * p0z + 0.5 * p1z + 0.25 * p2z;
                  const onRoadArc = isPointOnDrivableRoad(midX, midZ) && isPointOnDrivableRoad(p2x, p2z);
                  const clearOfPlayer = Math.hypot(midX - playerPos[0], midZ - playerPos[2]) > 7.0;
                  const clearOfCars = agents.every(
                    (other, oi) => oi === i || Math.hypot(p2x - other.worldX, p2z - other.worldZ) > 6.5
                  );
                  if (onRoadArc && clearOfPlayer && clearOfCars) {
                    const arcLen = Math.hypot(p1x - p0x, p1z - p0z) + Math.hypot(p2x - p1x, p2z - p1z);
                    a.activeTurn = {
                      p0x,
                      p0z,
                      p1x,
                      p1z,
                      p2x,
                      p2z,
                      t: 0,
                      len: Math.max(4.5, arcLen * 0.88),
                      nextAxis: newAxis,
                      nextDir: newDir,
                      nextLaneCoord: nextLane,
                      exitPos,
                    };
                    a.state = "TURN";
                  }
                }
                break;
              }
            }
          }
        }

        // Compute world position with smooth circular deflection around central (0,0) fountain roundabout!
        nx = a.axis === "x" ? a.pos : a.laneCoord;
        nz = a.axis === "z" ? a.pos : a.laneCoord;

        if (a.axis === "z" && Math.abs(a.laneCoord) < 7 && Math.abs(nz) < a.roundaboutRadius + 2.2) {
          const arcZone = a.roundaboutRadius + 1.8;
          if (Math.abs(nz) < arcZone) {
            const zClamped = Math.min(a.roundaboutRadius, Math.abs(nz));
            const neededX = Math.sqrt(Math.max(0, a.roundaboutRadius * a.roundaboutRadius - zClamped * zClamped));
            const blend = 1 - Math.max(0, (Math.abs(nz) - a.roundaboutRadius * 0.65) / (arcZone - a.roundaboutRadius * 0.65));
            const sideSign = a.laneCoord >= 0 ? 1 : -1;
            const targetX = sideSign * Math.max(Math.abs(a.laneCoord), neededX);
            nx = THREE.MathUtils.lerp(a.laneCoord, targetX, THREE.MathUtils.clamp(blend, 0, 1));
            inRoundabout = Math.abs(nx) > Math.abs(a.laneCoord) + 0.12;
          }
        } else if (a.axis === "x" && Math.abs(a.laneCoord) < 7 && Math.abs(nx) < a.roundaboutRadius + 2.2) {
          const arcZone = a.roundaboutRadius + 1.8;
          if (Math.abs(nx) < arcZone) {
            const xClamped = Math.min(a.roundaboutRadius, Math.abs(nx));
            const neededZ = Math.sqrt(Math.max(0, a.roundaboutRadius * a.roundaboutRadius - xClamped * xClamped));
            const blend = 1 - Math.max(0, (Math.abs(nx) - a.roundaboutRadius * 0.65) / (arcZone - a.roundaboutRadius * 0.65));
            const sideSign = a.laneCoord >= 0 ? 1 : -1;
            const targetZ = sideSign * Math.max(Math.abs(a.laneCoord), neededZ);
            nz = THREE.MathUtils.lerp(a.laneCoord, targetZ, THREE.MathUtils.clamp(blend, 0, 1));
            inRoundabout = Math.abs(nz) > Math.abs(a.laneCoord) + 0.12;
          }
        }
      }

      if (inRoundabout && a.currentSpeed > 0.4) {
        a.state = "ROUNDABOUT_ARC";
      }

      // Road-boundary guard: never let NPC traffic clip onto sidewalks, parks, or roundabout planters
      if (!isPointOnDrivableRoad(nx, nz)) {
        nx = prevX;
        nz = prevZ;
        a.currentSpeed = Math.max(0, a.currentSpeed * 0.6);
      }

      // Solid proximity guard: NEVER bulldoze kinematic traffic through the player's auto!
      const nextDxP = playerPos[0] - nx;
      const nextDzP = playerPos[2] - nz;
      const prevDistP = Math.hypot(playerPos[0] - prevX, playerPos[2] - prevZ);
      const nextDistP = Math.hypot(nextDxP, nextDzP);
      const nextFwdP = nextDxP * fx + nextDzP * fz;
      const nextLatP = Math.abs(nextDxP * rx + nextDzP * rz);
      const pPadL = a.halfL + (store.isOnFoot ? 0.9 : 1.55);
      const pPadW = a.halfW + (store.isOnFoot ? 0.65 : 0.92);
      if (Math.abs(nextFwdP) < pPadL && nextLatP < pPadW && nextDistP < prevDistP) {
        nx = prevX;
        nz = prevZ;
        a.currentSpeed = 0;
        a.state = "STOP";
        a.stopReason = "PLAYER_AHEAD";
      }

      // Smooth tangent yaw rotation (zero snapping on turns or roundabout curves!)
      const dxMove = nx - prevX;
      const dzMove = nz - prevZ;
      const moveLen = Math.hypot(dxMove, dzMove);
      const targetYaw =
        moveLen > 0.01 && moveLen < 6.0
          ? Math.atan2(dxMove, dzMove)
          : a.currentSpeed < 0.05
          ? a.yaw
          : computeLaneYaw(a.axis, a.dir);
      a.yaw = moveLen >= 6.0 ? targetYaw : lerpAngle(a.yaw, targetYaw, Math.min(1, dt * 6.5));

      a.worldX = nx;
      a.worldZ = nz;

      // Update kinematic Rapier RigidBody (real solid vehicle collisions!)
      const rb = rbRefs.current[i];
      if (rb) {
        rb.setNextKinematicTranslation({ x: nx, y: 0, z: nz });
        SCRATCH_EULER.set(0, a.yaw, 0);
        SCRATCH_QUAT.setFromEuler(SCRATCH_EULER);
        rb.setNextKinematicRotation({
          x: SCRATCH_QUAT.x,
          y: SCRATCH_QUAT.y,
          z: SCRATCH_QUAT.z,
          w: SCRATCH_QUAT.w,
        });
      }
    }

    if (brakeStateChanged && t - lastBrakeSyncRef.current > 0.15) {
      lastBrakeSyncRef.current = t;
      const nextMap: Record<string, boolean> = {};
      for (const a of agents) nextMap[a.id] = a.currentSpeed < 0.45;
      setBrakingMap(nextMap);
    }

    // Pedestrian FSM: Patrol / Crossing / Park Stroll / Converse / Browse / Wait / Seated
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      let px = p.fixedX ?? (p.axis === "x" ? p.pos : p.sidewalkCoord);
      let pz = p.fixedZ ?? (p.axis === "z" ? p.pos : p.sidewalkCoord);
      let py = 0;
      let pyaw =
        p.fixedYaw ??
        (p.axis === "z" ? (p.dir === 1 ? 0 : Math.PI) : p.dir === 1 ? Math.PI / 2 : -Math.PI / 2);

      if (p.role === "patrol") {
        const nearCrossing = ROAD_COORDS.some((rc) => Math.abs(p.pos - rc) < 8.4);
        const crossingAllowed = p.axis === "z" ? nsGreen : ewGreen;
        if (p.idleTimer > 0) {
          p.idleTimer -= dt;
          p.state = "IDLE";
          p.stopReason = "NONE";
        } else if (nearCrossing && !crossingAllowed) {
          p.state = "WAIT_AT_CROSSING";
          p.stopReason = "CROSSING_WAIT";
        } else {
          p.state = nearCrossing ? "CROSS" : "WALK";
          p.stopReason = "NONE";
          p.pos += p.dir * p.speed * dt;
          if (p.pos > p.maxPos) p.pos = p.minPos;
          if (p.pos < p.minPos) p.pos = p.maxPos;
          if (!nearCrossing && Math.random() < 0.0012) {
            p.idleTimer = 1.6;
          }
        }
        px = p.axis === "x" ? p.pos : p.sidewalkCoord;
        pz = p.axis === "z" ? p.pos : p.sidewalkCoord;
      } else if (p.role === "park_stroll") {
        p.state = "PARK_STROLL";
        p.pos += p.dir * p.speed * dt;
        if (p.pos >= p.maxPos) {
          p.pos = p.maxPos;
          p.dir = -1;
        } else if (p.pos <= p.minPos) {
          p.pos = p.minPos;
          p.dir = 1;
        }
        px = p.axis === "x" ? p.pos : p.sidewalkCoord;
        pz = p.axis === "z" ? p.pos : p.sidewalkCoord;
        pyaw = p.axis === "z" ? (p.dir === 1 ? 0 : Math.PI) : p.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      } else if (p.role === "seated") {
        py = 0.02; // Grounded cleanly onto Shanti Vatika north park bench
      }

      const grp = pedRefs.current[i];
      if (grp) {
        grp.visible = Math.hypot(px - playerPos[0], pz - playerPos[2]) < 72;
        grp.position.set(px, py, pz);
        grp.rotation.y = pyaw;
      }
    }

    // Peaceful Roadside Indian Cows (subtle grazing head/body breathing)
    for (let i = 0; i < ROADSIDE_COWS.length; i++) {
      const c = ROADSIDE_COWS[i];
      const grp = cowRefs.current[i];
      if (!grp) continue;
      grp.visible = Math.hypot(c.x - playerPos[0], c.z - playerPos[2]) < 75;
      const sway = Math.sin(t * 0.65 + c.phase) * 0.025;
      grp.rotation.set(sway, c.yaw + Math.sin(t * 0.25 + c.phase) * 0.03, 0);
    }

    // Update Developer AI Debug Snapshot at 4Hz
    if (t - lastDebugSyncRef.current > 0.25) {
      lastDebugSyncRef.current = t;
      aiDebugSnapshotRef.current = {
        phase,
        nsGreen,
        vehicleCount: agents.length,
        pedestrianCount: peds.length,
        cowCount: ROADSIDE_COWS.length,
        stuckCount,
        vehicles: agents.slice(0, 12).map((a) => ({
          id: a.id,
          kind: a.kind,
          state: a.state,
          reason: a.stopReason,
          speed: Math.round(a.currentSpeed * 3.6),
        })),
        pedestrians: peds.slice(0, 8).map((p) => ({
          id: p.id,
          state: p.state,
          reason: p.stopReason,
        })),
      };
    }
  });

  return (
    <group>
      {/* Kinematic Rapier-Solid Traffic Fleet (Cars, Autos, E-Rickshaws, Buses, Scooters, Bicycles) */}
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
          <CuboidCollider
            args={[a.halfW, a.halfH, a.halfL]}
            position={[0, a.halfH, 0]}
          />
          <group
            ref={(el) => {
              visualRefs.current[idx] = el;
            }}
          >
            <GlbVehicleMesh
              type={a.kind}
              isNight={isNight}
              isBraking={Boolean(brakingMap[a.id])}
              castShadow={false}
              hasDriver
              driverCharId={TRAFFIC_DRIVER_ASSIGNMENT[a.id]?.driver}
              passengerCharId={TRAFFIC_DRIVER_ASSIGNMENT[a.id]?.passenger ?? null}
              helmetColor={TRAFFIC_DRIVER_ASSIGNMENT[a.id]?.helmet}
              isMoving={!brakingMap[a.id]}
            />
          </group>
        </RigidBody>
      ))}

      {/* Skeletally Animated Pedestrians + Naturally Seated Bench Commuter (All 7 Distinct CC0 Humans!) */}
      {peds.map((p, idx) => {
        if (p.role === "seated") {
          return (
            <group
              key={p.id}
              ref={(el) => {
                pedRefs.current[idx] = el;
              }}
            >
              <GlbPropMesh type="sitting_man" castShadow={false} />
            </group>
          );
        }
        const animMode =
          p.role === "converse"
            ? "interact"
            : p.role === "browse" || p.role === "wait_stop"
            ? "idle"
            : p.state === "IDLE" || p.state === "WAIT_AT_CROSSING"
            ? "idle"
            : "walk";
        return (
          <group
            key={p.id}
            ref={(el) => {
              pedRefs.current[idx] = el;
            }}
          >
            <RiggedCharacter mode={animMode} characterId={p.charId} castShadow={false} />
          </group>
        );
      })}

      {/* Distinct Street Commuters (casual-woman.glb & man-in-streetwear.glb) */}
      {EXTRA_STREET_COMMUTERS.map((c) => (
        <group key={c.id} position={[c.x, 0.02, c.z]} rotation={[0, c.yaw, 0]}>
          <GlbPropMesh type={c.prop} castShadow={false} />
        </group>
      ))}

      {/* Peaceful Roadside Indian Street Cows (Brahman & Zebu CC0 GLBs) */}
      {ROADSIDE_COWS.map((c, idx) => (
        <RigidBody key={c.id} type="fixed" colliders={false} position={[c.x, 0, c.z]} rotation={[0, c.yaw, 0]}>
          <CuboidCollider args={[0.38, 0.72, 0.92]} position={[0, 0.72, 0]} />
          <group
            ref={(el) => {
              cowRefs.current[idx] = el;
            }}
          >
            <GlbPropMesh type={c.variant} castShadow={false} />
          </group>
        </RigidBody>
      ))}

      {/* Ambient Soaring Delhi Sky Birds (1 InstancedMesh Draw Call) */}
      <AmbientBirds />
    </group>
  );
};
