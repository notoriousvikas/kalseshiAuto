"use client";

import React, { useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { CapsuleCollider, RapierRigidBody, RigidBody, useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { useGameStore } from "@/stores/useGameStore";
import { inputState } from "@/game/controls/inputState";
import { CharacterAnimMode, RiggedCharacter } from "@/game/vehicles/RiggedCharacter";
import { soundEngine } from "@/game/audio/soundEngine";
import { detectRoadSurface } from "@/game/physics/surfaceDetector";
import { devTelemetryRef } from "@/game/optimization/devTelemetry";

interface PlayerOnFootProps {
  footGroupRef: React.MutableRefObject<THREE.Group | null>;
  externalRbRef?: React.MutableRefObject<RapierRigidBody | null>;
}

const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _velXZ = new THREE.Vector2();

export const PlayerOnFoot: React.FC<PlayerOnFootProps> = ({
  footGroupRef,
  externalRbRef,
}) => {
  const rbRef = useRef<RapierRigidBody | null>(null);
  const visualRef = useRef<THREE.Group>(null);
  const rotYRef = useRef(Math.PI);
  const wasOnFootRef = useRef(false);
  const lastSyncRef = useRef(0);
  const stepTimerRef = useRef(0);
  const jumpCooldownRef = useRef(0);
  const wasGroundedRef = useRef(true);
  const landTimerRef = useRef(0);
  const exitAnimTimerRef = useRef(0);
  const stopTimerRef = useRef(0);
  const prevHorizSpeedRef = useRef(0);
  const staminaRef = useRef(100);
  const [animMode, setAnimMode] = useState<CharacterAnimMode>("idle");
  const [speedRatio, setSpeedRatio] = useState(1);
  const [turnRate, setTurnRate] = useState(0);

  const { camera } = useThree();
  const { world, rapier } = useRapier();
  const reusableRayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);

  const setRbRef = React.useCallback(
    (instance: RapierRigidBody | null) => {
      rbRef.current = instance;
      if (externalRbRef) {
        externalRbRef.current = instance;
      }
    },
    [externalRbRef]
  );

  const isOnFoot = useGameStore((s) => s.isOnFoot);
  const screen = useGameStore((s) => s.screen);
  const selectedCharacter = useGameStore((s) => s.selectedCharacter);
  const weather = useGameStore((s) => s.settings.weather);
  const setOnFoot = useGameStore((s) => s.setOnFoot);
  const setOnFootStamina = useGameStore((s) => s.setOnFootStamina);
  const setCrouching = useGameStore((s) => s.setCrouching);

  // Capture initial spawn position only when entering on-foot mode so RigidBody never re-snaps
  const initialSpawnPos = React.useMemo<[number, number, number]>(() => {
    if (!isOnFoot) return [0, 0.9, 0];
    const p = useGameStore.getState().footPosition;
    return [p[0], 0.9, p[2]];
  }, [isOnFoot]);

  useFrame((state, delta) => {
    const rb = rbRef.current;
    if (!isOnFoot) {
      wasOnFootRef.current = false;
      return;
    }
    if (screen !== "playing") {
      if (rb) rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      return;
    }
    if (!rb) return;

    if (!wasOnFootRef.current) {
      wasOnFootRef.current = true;
      rotYRef.current = useGameStore.getState().telemetry.rotationY;
      exitAnimTimerRef.current = 0.36;
    }

    const dt = Math.min(delta, 0.05);
    const pos = rb.translation();
    if (pos.y < -5) {
      rb.setTranslation({ x: initialSpawnPos[0], y: 1.5, z: initialSpawnPos[2] }, true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      return;
    }
    const linvel = rb.linvel();

    // Ground detection via downward Rapier raycast excluding player capsule
    if (!reusableRayRef.current) {
      reusableRayRef.current = new rapier.Ray(
        { x: pos.x, y: pos.y - 0.5, z: pos.z },
        { x: 0, y: -1, z: 0 }
      );
    } else {
      reusableRayRef.current.origin.x = pos.x;
      reusableRayRef.current.origin.y = pos.y - 0.5;
      reusableRayRef.current.origin.z = pos.z;
    }
    const groundHit = world.castRay(
      reusableRayRef.current,
      0.45,
      true,
      undefined,
      undefined,
      undefined,
      rb
    );
    const isGrounded = Boolean(groundHit && groundHit.timeOfImpact < 0.36) || (pos.y <= 0.88 && Math.abs(linvel.y) < 0.4);

    if (!wasGroundedRef.current && isGrounded && linvel.y <= 0.5) {
      soundEngine.playLand();
      landTimerRef.current = 0.16;
    }
    wasGroundedRef.current = isGrounded;
    if (landTimerRef.current > 0) landTimerRef.current -= dt;
    if (jumpCooldownRef.current > 0) jumpCooldownRef.current -= dt;
    if (exitAnimTimerRef.current > 0) exitAnimTimerRef.current -= dt;
    if (stopTimerRef.current > 0) stopTimerRef.current -= dt;

    // Camera-relative movement direction
    camera.getWorldDirection(_camForward);
    _camForward.y = 0;
    if (_camForward.lengthSq() < 0.0001) _camForward.set(0, 0, -1);
    _camForward.normalize();
    _camRight.crossVectors(_camForward, THREE.Object3D.DEFAULT_UP).normalize();

    const forwardInput = (inputState.forward ? 1 : 0) - (inputState.backward ? 1 : 0);
    const strafeInput = (inputState.right ? 1 : 0) - (inputState.left ? 1 : 0);

    _moveDir.set(0, 0, 0);
    _moveDir.addScaledVector(_camForward, forwardInput);
    _moveDir.addScaledVector(_camRight, strafeInput);
    const isMoving = _moveDir.lengthSq() > 0.01;
    if (isMoving) _moveDir.normalize();

    const isCrouching = inputState.crouch && isGrounded;
    const wantsSprint = isMoving && inputState.nitro && !isCrouching;
    const canSprint = wantsSprint && staminaRef.current > 2;
    const isRunning = canSprint;

    // Stamina drain / regeneration
    if (isRunning) {
      staminaRef.current = Math.max(0, staminaRef.current - dt * 24);
    } else {
      staminaRef.current = Math.min(100, staminaRef.current + dt * (isMoving ? 10 : 20));
    }

    const targetSpeed = isCrouching ? 2.4 : isRunning ? 7.6 : isMoving ? 4.3 : 0;
    const accel = isMoving ? 14 : 16;

    _velXZ.set(linvel.x, linvel.z);
    const desiredVx = _moveDir.x * targetSpeed;
    const desiredVz = _moveDir.z * targetSpeed;
    _velXZ.x = THREE.MathUtils.lerp(_velXZ.x, desiredVx, Math.min(1, dt * accel));
    _velXZ.y = THREE.MathUtils.lerp(_velXZ.y, desiredVz, Math.min(1, dt * accel));

    // Jump impulse (edge-triggered consumption avoids buffered bunny-hops)
    let nextVy = linvel.y;
    if (inputState.jump && isGrounded && jumpCooldownRef.current <= 0 && !isCrouching) {
      inputState.jump = false;
      nextVy = 7.4;
      jumpCooldownRef.current = 0.45;
      soundEngine.playJump();
    }

    rb.setLinvel({ x: _velXZ.x, y: nextVy, z: _velXZ.y }, true);

    // Smooth character rotation toward movement direction + track turnRate for lean
    let curTurnRate = 0;
    if (isMoving) {
      const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
      let diff = targetYaw - rotYRef.current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const step = diff * Math.min(1, dt * 12);
      rotYRef.current += step;
      curTurnRate = dt > 0.001 ? step / dt : 0;
    }
    if (Math.abs(curTurnRate - turnRate) > 0.25) setTurnRate(curTurnRate);

    // Full Locomotion Animation State Machine
    const horizSpeed = _velXZ.length();
    if (prevHorizSpeedRef.current > 2.2 && horizSpeed < 1.2 && isGrounded) {
      stopTimerRef.current = 0.22;
    }
    prevHorizSpeedRef.current = horizSpeed;

    let nextMode: CharacterAnimMode = "idle";
    if (!isGrounded) {
      nextMode = nextVy > 0.5 ? "jump" : "fall";
    } else if (exitAnimTimerRef.current > 0 && !isMoving) {
      nextMode = "exit_vehicle";
    } else if (landTimerRef.current > 0 && horizSpeed < 0.8) {
      nextMode = "land";
    } else if (stopTimerRef.current > 0 && !isMoving) {
      nextMode = "stop";
    } else if (isCrouching) {
      nextMode = horizSpeed > 0.4 ? "crouch_walk" : "crouch";
    } else if (isRunning && horizSpeed > 6.3) {
      nextMode = "sprint";
    } else if (horizSpeed > 4.9) {
      nextMode = "run";
    } else if (horizSpeed > 0.45 && Math.abs(curTurnRate) > 3.2 && horizSpeed < 3.6) {
      nextMode = "turn";
    } else if (horizSpeed > 0.45) {
      nextMode = "walk";
    }

    if (nextMode !== animMode) setAnimMode(nextMode);
    const ratio = isRunning ? horizSpeed / 6.8 : horizSpeed / 4.3;
    if (Math.abs(ratio - speedRatio) > 0.08) setSpeedRatio(Math.max(0.65, ratio));

    // Surface-specific footsteps
    if (isGrounded && horizSpeed > 0.8) {
      const interval = isRunning ? 0.31 : isCrouching ? 0.52 : 0.44;
      stepTimerRef.current += dt;
      if (stepTimerRef.current >= interval) {
        stepTimerRef.current = 0;
        const surface = detectRoadSurface(pos.x, pos.z, weather);
        soundEngine.playFootstep(surface.surface, isRunning);
      }
    } else {
      stepTimerRef.current = 0.25;
    }

    if (visualRef.current) {
      visualRef.current.position.y = -0.78;
      visualRef.current.rotation.y = rotYRef.current;
    }

    if (footGroupRef.current) {
      footGroupRef.current.position.set(pos.x, pos.y - 0.78, pos.z);
      footGroupRef.current.rotation.set(0, rotYRef.current, 0);
    }

    const dtTelemetry = devTelemetryRef.current;
    dtTelemetry.playerMode = "ON_FOOT";
    dtTelemetry.playerPos = [pos.x, pos.y, pos.z];
    dtTelemetry.footGrounded = isGrounded;
    dtTelemetry.footGroundDist = groundHit ? groundHit.timeOfImpact : Math.max(0, pos.y - 0.5);

    if (state.clock.elapsedTime - lastSyncRef.current > 0.08) {
      lastSyncRef.current = state.clock.elapsedTime;
      setOnFoot(true, [pos.x, pos.y, pos.z]);
      setOnFootStamina(Math.round(staminaRef.current));
      setCrouching(isCrouching);
    }
  });

  if (!isOnFoot) return <group ref={footGroupRef} />;

  return (
    <>
      <RigidBody
        ref={setRbRef}
        position={initialSpawnPos}
        enabledRotations={[false, false, false]}
        colliders={false}
        mass={70}
        linearDamping={0.2}
      >
        <CapsuleCollider args={[0.45, 0.32]} />
        <group ref={visualRef} position={[0, -0.78, 0]}>
          <RiggedCharacter
            mode={animMode}
            characterId={selectedCharacter}
            speedRatio={speedRatio}
            turnRate={turnRate}
          />
        </group>
      </RigidBody>
      <group
        ref={footGroupRef}
        position={[initialSpawnPos[0], 0.12, initialSpawnPos[2]]}
      />
    </>
  );
};
