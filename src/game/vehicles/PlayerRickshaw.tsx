"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CuboidCollider,
  RapierRigidBody,
  RigidBody,
  useBeforePhysicsStep,
  useRapier,
} from "@react-three/rapier";
import * as THREE from "three";
import { AutoRickshawModel } from "./AutoRickshawModel";
import { useGameStore } from "@/stores/useGameStore";
import { inputState } from "@/game/controls/inputState";
import {
  getDistrictAt,
  ROAD_COORDS,
  VEHICLE_BASE_STATS,
} from "@/game/config/constants";
import { soundEngine } from "@/game/audio/soundEngine";
import { memeAudioEngine } from "@/game/audio/memeAudioEngine";
import { detectRoadSurface } from "@/game/physics/surfaceDetector";
import { enforceVehicleRoadBoundary } from "@/game/physics/roadBoundaries";
import { devTelemetryRef } from "@/game/optimization/devTelemetry";
import { competitiveRef } from "@/game/competitive/matchTypes";
import { getCachedArenaGraph } from "@/game/competitive/arenas";
import { mpNetRef, useMultiplayerStore } from "@/multiplayer/socketClient";

interface PlayerRickshawProps {
  rickshawGroupRef: React.MutableRefObject<THREE.Group | null>;
  externalRbRef?: React.MutableRefObject<RapierRigidBody | null>;
}

const FIXED_DT = 1 / 60;
const WHEEL_MOUNTS: Array<{ x: number; y: number; z: number }> = [
  { x: 0, y: 0.55, z: 0.98 }, // Front
  { x: -0.68, y: 0.55, z: -0.78 }, // Rear Left
  { x: 0.68, y: 0.55, z: -0.78 }, // Rear Right
];
const REST_LENGTH = 0.67;

/** Realistic Bajaj RE CNG 3-wheeler torque curve (strong low-end launch, tapering top-end) */
function sampleTorqueCurve(speedRatio: number): number {
  const r = THREE.MathUtils.clamp(speedRatio, 0, 1.05);
  if (r < 0.22) return 1.18 - (0.22 - r) * 0.35;
  if (r < 0.55) return 1.18 - ((r - 0.22) / 0.33) * 0.22;
  if (r < 0.85) return 0.96 - ((r - 0.55) / 0.30) * 0.36;
  return Math.max(0.28, 0.60 - ((r - 0.85) / 0.20) * 0.32);
}

/** Pacejka-inspired lateral tire grip saturation curve (linear grip → smooth controllable drift) */
function sampleLateralGrip(slipAbsRad: number, peakSlipRad: number, peakGrip: number): number {
  const u = slipAbsRad / Math.max(0.05, peakSlipRad);
  if (u <= 1.0) return peakGrip * (1.0 - 0.08 * u * u);
  return peakGrip * Math.max(0.56, 0.92 - (u - 1.0) * 0.26);
}

function lerpAngle(a: number, b: number, t: number): number {
  const diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _vel = new THREE.Vector3();
const _worldPt = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, "YXZ");
const _uprightEuler = new THREE.Euler(0, 0, 0);
const _uprightQuat = new THREE.Quaternion();

export const PlayerRickshaw: React.FC<PlayerRickshawProps> = ({
  rickshawGroupRef,
  externalRbRef,
}) => {
  const rigidBodyRef = useRef<RapierRigidBody | null>(null);
  const { world, rapier } = useRapier();
  const reusableRayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);
  const bumperRayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);
  const wasMenuRef = useRef(true);

  const setRigidBodyRef = React.useCallback(
    (instance: RapierRigidBody | null) => {
      rigidBodyRef.current = instance;
      if (externalRbRef) {
        externalRbRef.current = instance;
      }
    },
    [externalRbRef]
  );

  const steerAngleRef = useRef(0);
  const wheelSpinRef = useRef(0);
  const wheelCompressionsRef = useRef<[number, number, number]>([0, 0, 0]);
  const bodyTiltRef = useRef({ pitch: 0, roll: 0 });
  const isBrakingRef = useRef(false);
  const isNitroRef = useRef(false);
  const nitroAmountRef = useRef(100);
  const brakeHoldTimerRef = useRef(0);
  const reverseWaitTimerRef = useRef(0);
  const impactCooldownRef = useRef(0);
  const smoothedPitchRef = useRef(0);
  const smoothedRollRef = useRef(0);
  const longAccelRef = useRef(0);
  const latGRef = useRef(0);
  const slipDegRef = useRef(0);
  const visualBumpRef = useRef(0);

  // Smooth interpolated visual state (decoupled from discrete physics ticks!)
  const visualPosRef = useRef(new THREE.Vector3(...VEHICLE_BASE_STATS.spawnPosition));
  const visualYawRef = useRef(VEHICLE_BASE_STATS.spawnRotationY);
  const physYawRef = useRef(VEHICLE_BASE_STATS.spawnRotationY);
  const physSpeedKmhRef = useRef(0);
  const physForwardSpeedRef = useRef(0);
  const physIsDriftingRef = useRef(false);
  const physGearRef = useRef<"R" | "N" | "1" | "2" | "3" | "4">("N");
  const physSurfaceRef = useRef<ReturnType<typeof detectRoadSurface>["surface"]>("asphalt");

  const lastHudSyncRef = useRef(0);
  const lastHudSigRef = useRef("");
  const lastCollisionSoundRef = useRef(0);
  const lastDamageTimeRef = useRef(0);
  const spawnGraceUntilRef = useRef(0);
  const lastTargetDistRef = useRef<number | null>(null);
  const wrongWayTimerRef = useRef(0);
  const lastSpeedBreakerRef = useRef(0);
  const lastCurbBumpRef = useRef(0);
  const wasHornRef = useRef(false);
  const lastImpactPulseRef = useRef(0);

  const screen = useGameStore((s) => s.screen);
  const mode = useGameStore((s) => s.mode);
  const isCompetitive = mode === "passenger_showdown" || mode === "dash_race";
  const mpCarrierPassenger = useMultiplayerStore((s) =>
    s.room?.mode === "passenger_showdown" &&
    s.match?.showdown?.passengerStatus === "onboard" &&
    s.match.showdown.carrierId === s.playerId
      ? s.match.showdown.passengerCharId
      : null
  );
  const compPassengerCharId = useGameStore((s) =>
    (s.mode === "passenger_showdown" &&
      s.competitiveSnapshot.passengerStatus === "onboard" &&
      s.competitiveSnapshot.carrierId === "player")
      ? s.competitiveSnapshot.passengerCharId
      : null
  );
  const compArenaId = useGameStore((s) => s.settings.competitiveArena ?? "south_hub");
  const compArena = getCachedArenaGraph(compArenaId);
  const mpSpawnAtMount = mpNetRef.roomCode ? mpNetRef.mySpawnSlot : null;
  const initialSpawnPos: [number, number, number] = mpSpawnAtMount
    ? mpSpawnAtMount.pos
    : isCompetitive
    ? compArena.spawnGrid[0].pos
    : VEHICLE_BASE_STATS.spawnPosition;
  const initialSpawnYaw = mpSpawnAtMount
    ? mpSpawnAtMount.yaw
    : isCompetitive
    ? compArena.spawnGrid[0].yaw
    : VEHICLE_BASE_STATS.spawnRotationY;
  const isOnFoot = useGameStore((s) => s.isOnFoot);
  const customization = useGameStore((s) => s.customization);
  const upgrades = useGameStore((s) => s.upgrades);
  const damage = useGameStore((s) => s.damage);
  const weather = useGameStore((s) => s.settings.weather);

  const updateTelemetry = useGameStore((s) => s.updateTelemetry);
  const triggerCollisionShake = useGameStore((s) => s.triggerCollisionShake);
  const applyVehicleDamage = useGameStore((s) => s.applyVehicleDamage);
  const penalizeRideRating = useGameStore((s) => s.penalizeRideRating);
  const addKalesh = useGameStore((s) => s.addKalesh);
  const decayKalesh = useGameStore((s) => s.decayKalesh);
  const registerRideCollision = useGameStore((s) => s.registerRideCollision);

  // Fair parity: in competitive modes player uses exact stock VEHICLE_BASE_STATS (matching AI bots 1:1)
  const healthFactor = isCompetitive ? 1.0 : 0.7 + (damage.health / 100) * 0.3;
  const maxSpeedKmh = isCompetitive
    ? VEHICLE_BASE_STATS.maxSpeedKmh
    : (VEHICLE_BASE_STATS.maxSpeedKmh + (upgrades.topSpeed - 1) * 8) * healthFactor;
  const nitroMaxSpeedKmh = isCompetitive
    ? VEHICLE_BASE_STATS.nitroMaxSpeedKmh
    : (VEHICLE_BASE_STATS.nitroMaxSpeedKmh + (upgrades.topSpeed - 1) * 10) * healthFactor;
  const accelFactor = isCompetitive
    ? 1.0
    : (1 + (upgrades.acceleration - 1) * 0.14) * healthFactor;
  const handlingFactor = isCompetitive ? 1.0 : 1 + (upgrades.handling - 1) * 0.12;
  const nitroBurnRate = isCompetitive ? 26 : Math.max(12, 26 - (upgrades.nitroCapacity - 1) * 3);

  // Keep latest upgrade & damage stats in a ref so useBeforePhysicsStep never reads stale values
  const statsRef = useRef({
    maxSpeedKmh,
    nitroMaxSpeedKmh,
    accelFactor,
    handlingFactor,
    nitroBurnRate,
  });
  statsRef.current.maxSpeedKmh = maxSpeedKmh;
  statsRef.current.nitroMaxSpeedKmh = nitroMaxSpeedKmh;
  statsRef.current.accelFactor = accelFactor;
  statsRef.current.handlingFactor = handlingFactor;
  statsRef.current.nitroBurnRate = nitroBurnRate;

  // FIXED-TIMESTEP PHYSICS STEP (identical, rock-steady handling at 28/30/60/120/144 Hz!)
  useBeforePhysicsStep(() => {
    const dt = FIXED_DT;
    const stats = statsRef.current;
    const rb = rigidBodyRef.current;
    if (!rb) return;

    const store = useGameStore.getState();
    const curScreen = store.screen;
    const curOnFoot = store.isOnFoot;

    if (curScreen === "menu") {
      wasMenuRef.current = true;
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      return;
    }

    if (curScreen !== "playing" || curOnFoot) {
      const curVy = curScreen === "playing" ? Math.min(0, rb.linvel().y) : 0;
      rb.setLinvel({ x: 0, y: curVy, z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      wheelCompressionsRef.current[0] = 0;
      wheelCompressionsRef.current[1] = 0;
      wheelCompressionsRef.current[2] = 0;
      bodyTiltRef.current.pitch = 0;
      bodyTiltRef.current.roll = 0;
      isBrakingRef.current = false;
      isNitroRef.current = false;
      physSpeedKmhRef.current = 0;
      physForwardSpeedRef.current = 0;
      physIsDriftingRef.current = false;
      return;
    }

    // Consume multiplayer match spawn slot cleanly on match start / late join (guarded by runId!)
    if (mpNetRef.pendingSpawn && mpNetRef.pendingSpawn.runId === store.runId) {
      const { pos: [mx, my, mz], yaw: mYaw } = mpNetRef.pendingSpawn;
      mpNetRef.pendingSpawn = null;
      rb.setTranslation({ x: mx, y: my + 0.08, z: mz }, true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      _uprightEuler.set(0, mYaw, 0);
      _uprightQuat.setFromEuler(_uprightEuler);
      rb.setRotation({ x: _uprightQuat.x, y: _uprightQuat.y, z: _uprightQuat.z, w: _uprightQuat.w }, true);
      visualPosRef.current.set(mx, my + 0.08, mz);
      visualYawRef.current = mYaw;
      physYawRef.current = mYaw;
      mpNetRef.localLive.x = mx;
      mpNetRef.localLive.y = my + 0.08;
      mpNetRef.localLive.z = mz;
      mpNetRef.localLive.yaw = mYaw;
      mpNetRef.localLive.vx = 0;
      mpNetRef.localLive.vz = 0;
      devTelemetryRef.current.playerPos = [mx, my + 0.08, mz];
      return;
    }

    // Consume server-authoritative reconciliation (anti-cheat / off-road correction)
    if (mpNetRef.reconcileTarget) {
      const rec = mpNetRef.reconcileTarget;
      mpNetRef.reconcileTarget = null;
      rb.setTranslation({ x: rec.x, y: Math.max(0.08, rec.y), z: rec.z }, true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      _uprightEuler.set(0, rec.yaw, 0);
      _uprightQuat.setFromEuler(_uprightEuler);
      rb.setRotation({ x: _uprightQuat.x, y: _uprightQuat.y, z: _uprightQuat.z, w: _uprightQuat.w }, true);
      visualPosRef.current.set(rec.x, Math.max(0.08, rec.y), rec.z);
      visualYawRef.current = rec.yaw;
      physYawRef.current = rec.yaw;
      return;
    }

    // Consume async arena spawn relocation cleanly if OSM arena JSON finished loading after mount
    if (competitiveRef.pendingPlayerSpawn) {
      const { pos: [sx, sy, sz], yaw: sYaw } = competitiveRef.pendingPlayerSpawn;
      competitiveRef.pendingPlayerSpawn = null;
      rb.setTranslation({ x: sx, y: sy + 0.08, z: sz }, true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      _uprightEuler.set(0, sYaw, 0);
      _uprightQuat.setFromEuler(_uprightEuler);
      rb.setRotation({ x: _uprightQuat.x, y: _uprightQuat.y, z: _uprightQuat.z, w: _uprightQuat.w }, true);
      visualPosRef.current.set(sx, sy + 0.08, sz);
      visualYawRef.current = sYaw;
      physYawRef.current = sYaw;
      competitiveRef.playerLive = { x: sx, y: sy + 0.08, z: sz, yaw: sYaw, speedMs: 0 };
      devTelemetryRef.current.playerPos = [sx, sy + 0.08, sz];
      return;
    }

    // Consume fast-travel teleport cleanly inside fixed physics step (zero shake, zero fall-through!)
    if (store.pendingTeleport) {
      const { pos: [tx, ty, tz], yaw: tYaw } = store.pendingTeleport;
      store.clearTeleport();
      rb.setTranslation({ x: tx, y: ty + 0.08, z: tz }, true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      _uprightEuler.set(0, tYaw, 0);
      _uprightQuat.setFromEuler(_uprightEuler);
      rb.setRotation(
        { x: _uprightQuat.x, y: _uprightQuat.y, z: _uprightQuat.z, w: _uprightQuat.w },
        true
      );
      visualPosRef.current.set(tx, ty + 0.08, tz);
      visualYawRef.current = tYaw;
      physYawRef.current = tYaw;
      physSpeedKmhRef.current = 0;
      physForwardSpeedRef.current = 0;
      spawnGraceUntilRef.current = performance.now() + 2000;
      devTelemetryRef.current.playerPos = [tx, ty + 0.08, tz];
      return;
    }

    const translation = rb.translation();
    if (translation.y < -5) {
      const [sx, sy, sz] = VEHICLE_BASE_STATS.spawnPosition;
      rb.setTranslation({ x: sx, y: sy + 0.2, z: sz }, true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      _uprightEuler.set(0, VEHICLE_BASE_STATS.spawnRotationY, 0);
      _uprightQuat.setFromEuler(_uprightEuler);
      rb.setRotation(
        { x: _uprightQuat.x, y: _uprightQuat.y, z: _uprightQuat.z, w: _uprightQuat.w },
        true
      );
      visualPosRef.current.set(sx, sy + 0.2, sz);
      visualYawRef.current = VEHICLE_BASE_STATS.spawnRotationY;
      return;
    }

    const rotation = rb.rotation();
    _quat.set(rotation.x, rotation.y, rotation.z, rotation.w);
    _euler.setFromQuaternion(_quat, "YXZ");
    const yaw = _euler.y;
    physYawRef.current = yaw;

    // Ensure spawn transition initializes cleanly with zero shake/pop
    if (wasMenuRef.current) {
      wasMenuRef.current = false;
      spawnGraceUntilRef.current = performance.now() + 2500;
      visualPosRef.current.set(translation.x, Math.max(0, translation.y), translation.z);
      visualYawRef.current = yaw;
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }

    // Publish live player transform for competitive arbiter & multiplayer sync (zero React overhead)
    const curMode = store.mode;
    const isMpActive = mpNetRef.roomCode !== null;
    const isCompStep = curMode === "passenger_showdown" || curMode === "dash_race";
    if (isCompStep) {
      const lv0 = rb.linvel();
      competitiveRef.playerLive = {
        x: translation.x,
        y: translation.y,
        z: translation.z,
        yaw,
        speedMs: Math.hypot(lv0.x, lv0.z),
      };
    }
    if ((isCompStep && !isMpActive && competitiveRef.countdownActive) || (isMpActive && mpNetRef.countdownActive)) {
      const lv0 = rb.linvel();
      rb.setLinvel({ x: 0, y: Math.min(0, lv0.y), z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      physSpeedKmhRef.current = 0;
      physForwardSpeedRef.current = 0;
      physGearRef.current = "N";
      isBrakingRef.current = false;
      isNitroRef.current = false;
      if (isMpActive) {
        mpNetRef.localLive.x = translation.x;
        mpNetRef.localLive.y = Math.max(0, translation.y);
        mpNetRef.localLive.z = translation.z;
        mpNetRef.localLive.yaw = yaw;
        mpNetRef.localLive.vx = 0;
        mpNetRef.localLive.vz = 0;
        mpNetRef.localLive.steer = 0;
        mpNetRef.localLive.brake = false;
        mpNetRef.localLive.horn = inputState.horn;
        mpNetRef.localLive.colliding = false;
      }
      return;
    }

    _forward.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
    _right.set(Math.cos(yaw), 0, -Math.sin(yaw)).normalize();

    // Manual [R] recover upright (never auto-teleports to spawn on collisions!)
    if (inputState.recover) {
      inputState.recover = false;
      _uprightEuler.set(0, yaw, 0);
      _uprightQuat.setFromEuler(_uprightEuler);
      rb.setTranslation({ x: translation.x, y: Math.max(0.12, translation.y + 0.12), z: translation.z }, true);
      rb.setRotation(
        { x: _uprightQuat.x, y: _uprightQuat.y, z: _uprightQuat.z, w: _uprightQuat.w },
        true
      );
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }

    // 1. Read-only Ground Raycast Detection (NO violent upward spring impulses fighting floor collider!)
    let groundedWheels = 0;
    let minGroundDist = REST_LENGTH;
    if (!reusableRayRef.current) {
      reusableRayRef.current = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    }
    const ray = reusableRayRef.current;
    ray.dir.x = 0;
    ray.dir.y = -1;
    ray.dir.z = 0;

    for (let i = 0; i < 3; i++) {
      const mount = WHEEL_MOUNTS[i];
      _worldPt.set(mount.x, mount.y, mount.z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
      ray.origin.x = translation.x + _worldPt.x;
      ray.origin.y = translation.y + _worldPt.y;
      ray.origin.z = translation.z + _worldPt.z;

      const hit = world.castRay(ray, REST_LENGTH, true, undefined, undefined, undefined, rb);
      if (hit && hit.timeOfImpact <= REST_LENGTH) {
        groundedWheels++;
        if (hit.timeOfImpact < minGroundDist) minGroundDist = hit.timeOfImpact;
        const targetComp = THREE.MathUtils.clamp((REST_LENGTH - hit.timeOfImpact) - 0.12, -0.05, 0.05);
        wheelCompressionsRef.current[i] = THREE.MathUtils.lerp(wheelCompressionsRef.current[i], targetComp, 0.25);
      } else {
        wheelCompressionsRef.current[i] = THREE.MathUtils.lerp(wheelCompressionsRef.current[i], 0, 0.25);
      }
    }

    // Also treat chassis resting right near road plane y=0 as cleanly grounded
    const isGrounded = groundedWheels > 0 || translation.y <= 0.12;
    const linvel = rb.linvel();
    // Kill tiny residual vertical bounce off flat seams (while preserving flyover ramp climb!)
    if (isGrounded && translation.y < 0.25 && linvel.y > 0.05 && linvel.y < 0.85) {
      rb.setLinvel({ x: linvel.x, y: 0, z: linvel.z }, true);
    }

    const actualMass = Math.max(1, rb.mass());
    _vel.set(linvel.x, 0, linvel.z);
    const forwardSpeed = _vel.dot(_forward);
    const lateralSpeed = _vel.dot(_right);
    const speedKmh = Math.abs(forwardSpeed) * 3.6;

    // 2. Dynamic Road Surface & Passenger Weight
    const curWeather = store.settings.weather;
    const surfaceProps = detectRoadSurface(translation.x, translation.z, curWeather);
    physSurfaceRef.current = surfaceProps.surface;
    const activeRide = store.activeRide;
    const passengerMass =
      activeRide && activeRide.status === "in_progress" ? activeRide.passengerWeightKg : 0;
    const weightPenalty = VEHICLE_BASE_STATS.mass / (VEHICLE_BASE_STATS.mass + passengerMass);

    if (impactCooldownRef.current > 0) {
      impactCooldownRef.current = Math.max(0, impactCooldownRef.current - dt);
    }

    // Nitro (disabled in competitive parity modes so bots & player obey identical speed envelope!)
    const wantsNitro =
      !isCompStep && inputState.nitro && inputState.forward && nitroAmountRef.current > 2;
    if (wantsNitro) {
      nitroAmountRef.current = Math.max(0, nitroAmountRef.current - stats.nitroBurnRate * dt);
    } else {
      nitroAmountRef.current = Math.min(100, nitroAmountRef.current + 10 * dt);
    }
    isNitroRef.current = wantsNitro;

    const activeMaxSpeedMs = (wantsNitro ? stats.nitroMaxSpeedKmh : stats.maxSpeedKmh) / 3.6;
    const speedRatio = Math.max(0, forwardSpeed) / Math.max(1, activeMaxSpeedMs);

    // 3. Torque-Curve Acceleration, Progressive Braking, Reverse & Aero Drag
    let targetAccel = 0;
    let braking = false;
    const aeroDrag = 0.011 * forwardSpeed * Math.abs(forwardSpeed);

    if (isGrounded) {
      const wheelTractionScale = groundedWheels > 0 ? Math.max(0.75, groundedWheels / 3) : 1;

      if (inputState.forward) {
        reverseWaitTimerRef.current = 0;
        if (forwardSpeed < -0.5) {
          braking = true;
          brakeHoldTimerRef.current = Math.min(0.6, brakeHoldTimerRef.current + dt);
          const prog = 0.65 + (brakeHoldTimerRef.current / 0.6) * 0.55;
          targetAccel = VEHICLE_BASE_STATS.brakeForce * prog * surfaceProps.grip;
        } else if (forwardSpeed < activeMaxSpeedMs) {
          brakeHoldTimerRef.current = 0;
          const torque = sampleTorqueCurve(speedRatio);
          const baseForce = wantsNitro
            ? VEHICLE_BASE_STATS.nitroForce
            : VEHICLE_BASE_STATS.engineForce;
          targetAccel =
            baseForce * torque * stats.accelFactor * weightPenalty * surfaceProps.grip * wheelTractionScale -
            aeroDrag;
        } else {
          targetAccel = -aeroDrag - surfaceProps.rollingDrag * forwardSpeed * 0.3;
        }
      } else if (inputState.backward) {
        if (forwardSpeed > 0.6) {
          braking = true;
          reverseWaitTimerRef.current = 0;
          brakeHoldTimerRef.current = Math.min(0.55, brakeHoldTimerRef.current + dt);
          const prog = 0.68 + (brakeHoldTimerRef.current / 0.55) * 0.52;
          targetAccel =
            -VEHICLE_BASE_STATS.brakeForce * prog * surfaceProps.grip * weightPenalty - aeroDrag;
          if (speedKmh > 52) {
            penalizeRideRating(0.15 * dt * 10);
          }
        } else if (forwardSpeed > -0.6 && reverseWaitTimerRef.current < 0.16) {
          braking = true;
          reverseWaitTimerRef.current += dt;
          targetAccel = -forwardSpeed * 12;
        } else if (forwardSpeed > -9.5) {
          brakeHoldTimerRef.current = 0;
          const revRatio = Math.abs(forwardSpeed) / 9.5;
          const revTorque = Math.max(0.35, 1.05 - revRatio * 0.65);
          targetAccel = -VEHICLE_BASE_STATS.reverseForce * revTorque * weightPenalty * wheelTractionScale;
        }
      } else {
        brakeHoldTimerRef.current = 0;
        reverseWaitTimerRef.current = 0;
        targetAccel = -forwardSpeed * (0.9 + surfaceProps.rollingDrag * 0.9) - aeroDrag;
      }

      if (inputState.handbrake) {
        braking = true;
        targetAccel -= forwardSpeed * 2.25 * surfaceProps.grip;
      }
    } else {
      brakeHoldTimerRef.current = 0;
      targetAccel = -aeroDrag * 0.3;
    }
    isBrakingRef.current = braking;

    // 4. Longitudinal / Lateral Weight Transfer & Tire Slip-Angle Grip
    const rawLongAccel = THREE.MathUtils.clamp(targetAccel, -28, 22);
    longAccelRef.current = THREE.MathUtils.lerp(longAccelRef.current, rawLongAccel, dt * 8);
    const loadShiftLong = THREE.MathUtils.clamp(longAccelRef.current * 0.012, -0.22, 0.22);

    const slipRad =
      Math.abs(forwardSpeed) > 0.8 || Math.abs(lateralSpeed) > 0.8
        ? Math.atan2(lateralSpeed, Math.max(2.0, Math.abs(forwardSpeed)))
        : 0;
    const slipAbs = Math.abs(slipRad);
    slipDegRef.current = THREE.MathUtils.lerp(
      slipDegRef.current,
      THREE.MathUtils.radToDeg(slipRad),
      dt * 10
    );

    const isDrifting =
      isGrounded &&
      ((inputState.handbrake && speedKmh > 18) || (slipAbs > 0.34 && speedKmh > 24));
    physIsDriftingRef.current = isDrifting;

    // Planted normal grip eliminates unintended sideways sliding/floating while keeping Space drift playful!
    const peakSlip = inputState.handbrake ? 0.14 : 0.28;
    const peakGrip = inputState.handbrake
      ? 2.65 * surfaceProps.grip
      : (11.8 + loadShiftLong * 0.8) * stats.handlingFactor * surfaceProps.grip;
    const effLateralGrip = sampleLateralGrip(slipAbs, peakSlip, peakGrip);

    // 5. Realistic Speed-Sensitive Handlebar Steering & 3-Wheeler Turning Arc (Bajaj RE wheelbase = 1.81m)
    const tyrePull = (store.damage.tyreWear / 100) * 0.035;
    const rawSteerInput = (inputState.left ? 1 : 0) - (inputState.right ? 1 : 0);
    const maxLock = THREE.MathUtils.lerp(1.0, 0.34, Math.min(1, speedKmh / 90));
    const targetSteer = rawSteerInput * maxLock + (Math.abs(forwardSpeed) > 3 ? tyrePull : 0);
    const steerRate =
      rawSteerInput !== 0 ? 6.4 : 8.2 + Math.min(1, speedKmh / 70) * 4.8;
    steerAngleRef.current = THREE.MathUtils.lerp(
      steerAngleRef.current,
      targetSteer,
      Math.min(1, dt * steerRate)
    );

    const WHEELBASE_M = 1.81;
    const MAX_FRONT_WHEEL_RAD = 0.59; // ~34° authentic tight auto-rickshaw U-turn radius (~3.1m)
    const frontWheelRad = steerAngleRef.current * MAX_FRONT_WHEEL_RAD;
    const kinematicYawRate =
      (forwardSpeed / WHEELBASE_M) * Math.tan(frontWheelRad) * (0.9 + 0.1 * stats.handlingFactor);
    const maxSafeYawRate =
      VEHICLE_BASE_STATS.turnSpeed *
      stats.handlingFactor *
      Math.max(0.6, surfaceProps.grip) *
      (inputState.handbrake && speedKmh > 16 ? 1.32 : 1.0);
    const targetYawRate = isGrounded
      ? THREE.MathUtils.clamp(kinematicYawRate, -maxSafeYawRate, maxSafeYawRate)
      : 0;

    // Realistic cornering tire scrub: sharp turns gently bleed excess speed instead of gliding sideways
    if (isGrounded && Math.abs(steerAngleRef.current) > 0.15 && Math.abs(forwardSpeed) > 4.0) {
      targetAccel -= Math.sign(forwardSpeed) * Math.abs(forwardSpeed) * Math.abs(steerAngleRef.current) * 0.42;
    }

    // 6. Clean Standstill Lock (ZERO creeping/vibration when stopped with no throttle!)
    const horizSpeed = Math.hypot(linvel.x, linvel.z);
    if (
      !inputState.forward &&
      !inputState.backward &&
      !inputState.left &&
      !inputState.right &&
      horizSpeed < 0.22
    ) {
      rb.setLinvel({ x: 0, y: Math.min(0, linvel.y), z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      longAccelRef.current = THREE.MathUtils.lerp(longAccelRef.current, 0, dt * 10);
      latGRef.current = THREE.MathUtils.lerp(latGRef.current, 0, dt * 10);
      smoothedPitchRef.current = THREE.MathUtils.lerp(smoothedPitchRef.current, 0, dt * 10);
      smoothedRollRef.current = THREE.MathUtils.lerp(smoothedRollRef.current, 0, dt * 10);
      physSpeedKmhRef.current = 0;
      physForwardSpeedRef.current = 0;
      physGearRef.current = "N";
    } else {
      // Swept Bumper Raycast Guard along travel direction (prevents pushing/tunneling into walls & cars!)
      let travelBlocked = false;
      const moveSign = inputState.forward ? 1 : inputState.backward ? -1 : Math.sign(forwardSpeed || 1);
      const wantsMoveIntoObstacle =
        (inputState.forward && forwardSpeed >= -0.2) ||
        (inputState.backward && forwardSpeed <= 0.2);

      if (wantsMoveIntoObstacle && isGrounded) {
        if (!bumperRayRef.current) {
          bumperRayRef.current = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
        }
        const bRay = bumperRayRef.current;
        const bumperZ = moveSign > 0 ? 1.14 : -1.26;
        const probeDist = Math.max(0.18, Math.abs(forwardSpeed) * dt * 1.6 + 0.10);
        let minHitDist = Infinity;
        for (const latOff of [-0.58, 0, 0.58]) {
          bRay.origin.x = translation.x + _forward.x * bumperZ + _right.x * latOff;
          bRay.origin.y = translation.y + 0.36;
          bRay.origin.z = translation.z + _forward.z * bumperZ + _right.z * latOff;
          bRay.dir.x = _forward.x * moveSign;
          bRay.dir.y = 0;
          bRay.dir.z = _forward.z * moveSign;
          const hit = world.castRay(bRay, probeDist, true, undefined, undefined, undefined, rb);
          if (hit && hit.timeOfImpact < minHitDist) {
            minHitDist = hit.timeOfImpact;
          }
        }
        if (minHitDist < probeDist) {
          travelBlocked = true;
          // Cancel only the forward velocity component INTO the obstacle; preserve wall sliding & reverse!
          if (forwardSpeed * moveSign > 0) {
            const slideX = _right.x * lateralSpeed * 0.72;
            const slideZ = _right.z * lateralSpeed * 0.72;
            rb.setLinvel({ x: slideX, y: Math.min(0, linvel.y), z: slideZ }, true);
          }
        }
      }

      const blendFactor = impactCooldownRef.current > 0 ? 0.35 : 1.0;
      const rawDv = targetAccel * dt;
      let deltaForward =
        forwardSpeed >= 0
          ? Math.max(-forwardSpeed - 10, Math.min(Math.max(0.2, activeMaxSpeedMs - forwardSpeed), rawDv))
          : Math.max(-9.8 - forwardSpeed, Math.min(activeMaxSpeedMs - forwardSpeed, rawDv));

      if (travelBlocked && deltaForward * moveSign > 0) {
        deltaForward = 0;
      }

      const clampedForwardDv =
        braking && !inputState.handbrake && Math.abs(forwardSpeed) < 0.65 && Math.abs(forwardSpeed + deltaForward) < 0.65
          ? -forwardSpeed
          : deltaForward;
      const lateralDamp = Math.min(1, effLateralGrip * dt);
      const deltaLateral = -lateralSpeed * lateralDamp;

      if (isGrounded) {
        const impX = (_forward.x * clampedForwardDv + _right.x * deltaLateral) * actualMass * blendFactor;
        const impZ = (_forward.z * clampedForwardDv + _right.z * deltaLateral) * actualMass * blendFactor;
        rb.applyImpulse({ x: impX, y: 0, z: impZ }, true);
      }

      // Smooth yaw angular inertia with zero physical pitch/roll wobble
      const angvel = rb.angvel();
      const nextYawRate = THREE.MathUtils.lerp(
        angvel.y,
        targetYawRate,
        Math.min(1, dt * (inputState.handbrake ? 7.2 : 9.5))
      );
      rb.setAngvel({ x: 0, y: nextYawRate, z: 0 }, true);

      // Swept Full-Footprint Road Boundary & Curb Sliding Enforcement (prevents driving onto footpaths/parks/plazas!)
      const curLv = rb.linvel();
      const bRes = enforceVehicleRoadBoundary(
        translation.x,
        translation.z,
        yaw,
        curLv.x,
        curLv.z,
        dt
      );
      if (bRes.hitCurb) {
        rb.setLinvel({ x: bRes.vx, y: Math.min(0, curLv.y), z: bRes.vz }, true);
        if (bRes.correctedX !== translation.x || bRes.correctedZ !== translation.z) {
          rb.setTranslation({ x: bRes.correctedX, y: translation.y, z: bRes.correctedZ }, true);
        }
        const nowCurb = performance.now();
        if (bRes.impactSpeed > 2.4 && nowCurb - lastCurbBumpRef.current > 450) {
          lastCurbBumpRef.current = nowCurb;
          const curbInt = Math.min(0.28, bRes.impactSpeed / 24);
          triggerCollisionShake(curbInt);
          soundEngine.playCollision(curbInt * 0.65);
          visualBumpRef.current = Math.min(0.032, bRes.impactSpeed * 0.0025);
        }
      }

      wheelSpinRef.current += (forwardSpeed * dt) / 0.242;

      const latG = (forwardSpeed * nextYawRate) / 9.81;
      latGRef.current = THREE.MathUtils.lerp(latGRef.current, latG, dt * 9);
      const targetPitch = THREE.MathUtils.clamp(-longAccelRef.current * 0.0024, -0.055, 0.055);
      const targetRoll = THREE.MathUtils.clamp(latGRef.current * 0.072, -0.115, 0.115);
      smoothedPitchRef.current = THREE.MathUtils.lerp(smoothedPitchRef.current, targetPitch, dt * 9);
      smoothedRollRef.current = THREE.MathUtils.lerp(smoothedRollRef.current, targetRoll, dt * 8);

      physSpeedKmhRef.current = speedKmh;
      physForwardSpeedRef.current = forwardSpeed;

      let curGear: "R" | "N" | "1" | "2" | "3" | "4" = "N";
      if (forwardSpeed < -0.5) curGear = "R";
      else if (speedKmh < 2) curGear = "N";
      else if (speedKmh < 25) curGear = "1";
      else if (speedKmh < 50) curGear = "2";
      else if (speedKmh < 78) curGear = "3";
      else curGear = "4";
      physGearRef.current = curGear;
    }

    // Smooth visual speed-breaker bump (decoupled from collider so zero violent floor bounce!)
    const nowMs = performance.now();
    if (speedKmh > 30 && nowMs - lastSpeedBreakerRef.current > 3200) {
      const onSpeedBreaker =
        (Math.abs(translation.z - 28) < 1.3 &&
          ROAD_COORDS.some((rc) => Math.abs(translation.x - rc) < 6.5)) ||
        (Math.abs(translation.x + 28) < 1.3 &&
          ROAD_COORDS.some((rc) => Math.abs(translation.z - rc) < 6.5));
      if (onSpeedBreaker) {
        lastSpeedBreakerRef.current = nowMs;
        visualBumpRef.current = 0.045;
        triggerCollisionShake(0.18);
        addKalesh(8);
        memeAudioEngine.trigger("speed_breaker");
      }
    }
    visualBumpRef.current = THREE.MathUtils.lerp(visualBumpRef.current, 0, dt * 8);
    bodyTiltRef.current.pitch = smoothedPitchRef.current + visualBumpRef.current;
    bodyTiltRef.current.roll = smoothedRollRef.current;

    // Live full-rate telemetry shared directly with GameCamera & DelhiTraffic (NO 12Hz lag!)
    const dtTelemetry = devTelemetryRef.current;
    dtTelemetry.playerMode = "DRIVING";
    dtTelemetry.playerPos = [translation.x, translation.y, translation.z];
    dtTelemetry.vehicleSpeedKmh = physSpeedKmhRef.current;
    dtTelemetry.vehicleHeadingDeg = (((-yaw * 180) / Math.PI) % 360 + 360) % 360;
    dtTelemetry.vehicleGroundedWheels = Math.max(groundedWheels, isGrounded ? 3 : 0);
    dtTelemetry.vehicleGroundDist = minGroundDist;
    dtTelemetry.vehicleForwardSpeed = physForwardSpeedRef.current;
    dtTelemetry.vehicleLongAccel = longAccelRef.current;
    dtTelemetry.vehicleLatG = latGRef.current;
    dtTelemetry.vehicleSlipDeg = slipDegRef.current;
    dtTelemetry.vehicleGear = physGearRef.current;
    dtTelemetry.vehicleSteerAngle = steerAngleRef.current;
    dtTelemetry.vehicleIsNitro = wantsNitro;
    dtTelemetry.vehicleIsDrifting = isDrifting;

    // Publish full-rate state for 20 Hz Socket.IO multiplayer delta sync
    if (isMpActive) {
      const pubLv = rb.linvel();
      const hornNow = inputState.horn;
      if (hornNow && !wasHornRef.current) {
        useMultiplayerStore.getState().emitHorn();
      }
      wasHornRef.current = hornNow;
      mpNetRef.localLive.x = translation.x;
      mpNetRef.localLive.y = Math.max(0, translation.y);
      mpNetRef.localLive.z = translation.z;
      mpNetRef.localLive.yaw = yaw;
      mpNetRef.localLive.vx = pubLv.x;
      mpNetRef.localLive.vz = pubLv.z;
      mpNetRef.localLive.steer = steerAngleRef.current;
      mpNetRef.localLive.brake = isBrakingRef.current;
      mpNetRef.localLive.horn = hornNow;
      mpNetRef.localLive.wheelSpin = wheelSpinRef.current;
      mpNetRef.localLive.colliding = performance.now() - lastImpactPulseRef.current < 350;
      const curRide = store.activeRide;
      const mpSd = mpNetRef.matchState?.showdown;
      mpNetRef.localLive.passengerCharId =
        curMode === "passenger_showdown"
          ? mpSd?.passengerStatus === "onboard" && mpSd.carrierId === mpNetRef.playerId
            ? mpSd.passengerCharId
            : null
          : curRide && curRide.status === "in_progress"
          ? curRide.passengerName.includes("Pinky") ||
            curRide.passengerName.includes("Sweety") ||
            curRide.passengerName.includes("Babita") ||
            curRide.passengerName.includes("Kiran")
            ? "priya"
            : "vikram"
          : null;
    }

    // Kalesh Meter & Meme Triggers
    if (wantsNitro) {
      addKalesh(12 * dt);
      memeAudioEngine.trigger("nitro");
    } else if (isDrifting) {
      addKalesh(9 * dt);
    } else if (inputState.horn) {
      addKalesh(5 * dt);
    } else {
      decayKalesh(dt);
    }

    // Wrong-turn detection
    if (activeRide && speedKmh > 18) {
      const targetPos =
        activeRide.status === "to_pickup" ? activeRide.pickupPos : activeRide.dropoffPos;
      const dist = Math.hypot(targetPos[0] - translation.x, targetPos[2] - translation.z);
      if (lastTargetDistRef.current !== null && dist > lastTargetDistRef.current + 0.15) {
        wrongWayTimerRef.current += dt;
        if (wrongWayTimerRef.current > 5.0) {
          wrongWayTimerRef.current = 0;
          addKalesh(7);
          memeAudioEngine.trigger("wrong_turn", activeRide.platform);
        }
      } else {
        wrongWayTimerRef.current = Math.max(0, wrongWayTimerRef.current - dt);
      }
      lastTargetDistRef.current = dist;
    } else {
      lastTargetDistRef.current = null;
      wrongWayTimerRef.current = 0;
    }
  });

  // SMOOTH RENDER-FRAME INTERPOLATION (silky smooth across 28/30/60/120/144 Hz!)
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const rb = rigidBodyRef.current;
    if (!rb) return;

    if (screen === "menu") {
      const pos = rb.translation();
      visualPosRef.current.set(pos.x, Math.max(0, pos.y), pos.z);
      visualYawRef.current += dt * 0.45;
      if (rickshawGroupRef.current) {
        rickshawGroupRef.current.position.copy(visualPosRef.current);
        rickshawGroupRef.current.rotation.set(0, visualYawRef.current, 0);
      }
      soundEngine.updateEngine(0, false, false);
      return;
    }

    const pos = rb.translation();
    const rot = rb.rotation();
    _quat.set(rot.x, rot.y, rot.z, rot.w);
    _euler.setFromQuaternion(_quat, "YXZ");

    if (screen !== "playing" || isOnFoot) {
      visualPosRef.current.set(pos.x, Math.max(0, pos.y), pos.z);
      visualYawRef.current = _euler.y;
      if (rickshawGroupRef.current) {
        rickshawGroupRef.current.position.copy(visualPosRef.current);
        rickshawGroupRef.current.rotation.set(0, visualYawRef.current, 0);
      }
      soundEngine.updateEngine(0, false, false);
      return;
    }

    // Crisp exponential interpolation absorbs multi-step physics ticks without delaying steering
    const distSnap = Math.hypot(pos.x - visualPosRef.current.x, pos.z - visualPosRef.current.z);
    if (distSnap > 4.0) {
      visualPosRef.current.set(pos.x, Math.max(0, pos.y), pos.z);
      visualYawRef.current = _euler.y;
    } else {
      const alpha = 1 - Math.exp(-34 * dt);
      visualPosRef.current.x = THREE.MathUtils.lerp(visualPosRef.current.x, pos.x, alpha);
      visualPosRef.current.y = THREE.MathUtils.lerp(visualPosRef.current.y, Math.max(0, pos.y), alpha);
      visualPosRef.current.z = THREE.MathUtils.lerp(visualPosRef.current.z, pos.z, alpha);
      visualYawRef.current = lerpAngle(visualYawRef.current, _euler.y, alpha);
    }

    if (rickshawGroupRef.current) {
      rickshawGroupRef.current.position.copy(visualPosRef.current);
      rickshawGroupRef.current.rotation.set(0, visualYawRef.current, 0);
    }

    soundEngine.updateEngine(physSpeedKmhRef.current, isNitroRef.current, true);
    soundEngine.updateAmbience(true, weather === "rain");
    soundEngine.updateSkid(physIsDriftingRef.current || (isBrakingRef.current && physSpeedKmhRef.current > 35));

    // Sync HUD React store at ~12Hz, skipping idle writes
    const elapsed = state.clock.elapsedTime;
    if (elapsed - lastHudSyncRef.current > 0.083) {
      lastHudSyncRef.current = elapsed;
      const spdInt = Math.round(physSpeedKmhRef.current);
      const nitInt = Math.round(nitroAmountRef.current);
      const curGear = physGearRef.current;
      const sig = `${spdInt}|${curGear}|${nitInt}|${isNitroRef.current ? 1 : 0}|${isBrakingRef.current ? 1 : 0}|${inputState.horn ? 1 : 0}|${physIsDriftingRef.current ? 1 : 0}|${Math.round(pos.x * 5)}|${Math.round(pos.z * 5)}|${Math.round(_euler.y * 20)}|${physSurfaceRef.current}`;
      if (sig !== lastHudSigRef.current) {
        lastHudSigRef.current = sig;
        updateTelemetry({
          speedKmh: spdInt,
          gear: curGear,
          nitro: nitInt,
          isNitroActive: isNitroRef.current,
          isBraking: isBrakingRef.current,
          isHonking: inputState.horn,
          steerAngle: steerAngleRef.current,
          position: [pos.x, pos.y, pos.z],
          rotationY: _euler.y,
          district: getDistrictAt(pos.x, pos.z),
          surface: physSurfaceRef.current,
          isDrifting: physIsDriftingRef.current,
          isTipped: false,
        });
      }
    }
  });

  const handleCollisionEnter = () => {
    if (screen !== "playing") return;
    const now = performance.now();
    if (now - lastCollisionSoundRef.current < 320) return;

    const rb = rigidBodyRef.current;
    const linvel = rb ? rb.linvel() : { x: 0, y: 0, z: 0 };
    const speed = Math.hypot(linvel.x, linvel.z);
    const intensity = Math.min(1, speed / 20);
    if (intensity > 0.24) {
      lastCollisionSoundRef.current = now;
      lastImpactPulseRef.current = now;
      impactCooldownRef.current = Math.min(0.22, 0.08 + intensity * 0.14);
      triggerCollisionShake(Math.min(0.55, intensity * 0.65));
      soundEngine.playCollision(intensity);
      addKalesh(Math.round(intensity * 22));
      memeAudioEngine.trigger("collision");
      if (now >= spawnGraceUntilRef.current && now - lastDamageTimeRef.current >= 1200) {
        lastDamageTimeRef.current = now;
        applyVehicleDamage(speed);
        registerRideCollision();
      }
    }
  };

  const activeRide = useGameStore((s) => s.activeRide);
  const passengerCharId = mpCarrierPassenger
    ? mpCarrierPassenger
    : compPassengerCharId
    ? compPassengerCharId
    : activeRide && activeRide.status === "in_progress"
    ? activeRide.passengerName.includes("Pinky") ||
      activeRide.passengerName.includes("Sweety") ||
      activeRide.passengerName.includes("Babita") ||
      activeRide.passengerName.includes("Kiran")
      ? "priya"
      : "vikram"
    : null;

  return (
    <>
      <RigidBody
        ref={setRigidBodyRef}
        position={initialSpawnPos}
        rotation={[0, initialSpawnYaw, 0]}
        colliders={false}
        ccd
        linearDamping={0.18}
        angularDamping={3.6}
        enabledRotations={[false, true, false]}
        onCollisionEnter={handleCollisionEnter}
        name="player-rickshaw"
      >
        {/* Solid dead-flat low-CoG chassis collider aligned flush at y=0 (zero bounce / zero tunneling!) */}
        <CuboidCollider
          args={[0.66, 0.45, 1.24]}
          position={[0, 0.45, -0.06]}
          mass={VEHICLE_BASE_STATS.mass}
          friction={0.0}
          frictionCombineRule={rapier.CoefficientCombineRule.Min}
          restitution={0.04}
        />
      </RigidBody>

      {/* Interpolated visual auto-rickshaw (single source of truth shared with GameCamera!) */}
      <group
        ref={rickshawGroupRef}
        position={initialSpawnPos}
        rotation={[0, initialSpawnYaw, 0]}
      >
        <AutoRickshawModel
          customization={customization}
          damage={damage}
          steerAngleRef={steerAngleRef}
          wheelSpinRef={wheelSpinRef}
          wheelCompressionsRef={wheelCompressionsRef}
          bodyTiltRef={bodyTiltRef}
          isBrakingRef={isBrakingRef}
          isNitroRef={isNitroRef}
          hideDriver={isOnFoot}
          passengerCharacterId={passengerCharId}
        />
      </group>
    </>
  );
};
