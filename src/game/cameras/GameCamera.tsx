"use client";

import React, { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { RapierRigidBody, useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { useGameStore } from "@/stores/useGameStore";
import { inputState } from "@/game/controls/inputState";
import { EXPANSION_WORLD_BOUNDS } from "@/game/config/constants";
import { devTelemetryRef } from "@/game/optimization/devTelemetry";

interface GameCameraProps {
  targetRef: React.MutableRefObject<THREE.Group | null>;
  footRef: React.MutableRefObject<THREE.Group | null>;
  rickshawRbRef?: React.MutableRefObject<RapierRigidBody | null>;
  footRbRef?: React.MutableRefObject<RapierRigidBody | null>;
}

const _desiredPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _currentLook = new THREE.Vector3(0, 1.4, 0);
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _camVel = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();

function lerpAngle(a: number, b: number, t: number): number {
  const diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

export const GameCamera: React.FC<GameCameraProps> = ({
  targetRef,
  footRef,
  rickshawRbRef,
  footRbRef,
}) => {
  const { camera } = useThree();
  const { world, rapier } = useRapier();
  const menuAngleRef = useRef(0);
  const orbitYawRef = useRef(0);
  const orbitPitchRef = useRef(0.28);
  const zoomDistRef = useRef(5.3);
  const footZoomDistRef = useRef(3.9);
  const lastOrbitTimeRef = useRef(0);
  const reverseBlendRef = useRef(0);
  const accelLagRef = useRef(0);
  const camYawRef = useRef(Math.PI);
  const prevStateKeyRef = useRef("");
  const prevTargetPosRef = useRef<[number, number, number] | null>(null);
  const reusableRayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);

  const screen = useGameStore((s) => s.screen);
  const isOnFoot = useGameStore((s) => s.isOnFoot);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const collisionShake = useGameStore((s) => s.collisionShake);
  const decayCollisionShake = useGameStore((s) => s.decayCollisionShake);
  const sensitivity = useGameStore((s) => s.settings.cameraSensitivity);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const dtTel = devTelemetryRef.current;
    const speedKmh = dtTel.vehicleSpeedKmh;
    const isNitroActive = dtTel.vehicleIsNitro;
    const isDrifting = dtTel.vehicleIsDrifting;
    const steerAngle = dtTel.vehicleSteerAngle;
    const target = isOnFoot && screen === "playing" ? footRef.current : targetRef.current;
    if (!target) return;

    const tx = target.position.x;
    const ty = target.position.y;
    const tz = target.position.z;

    const prevPos = prevTargetPosRef.current;
    const jumpedFar = prevPos
      ? Math.hypot(tx - prevPos[0], ty - prevPos[1], tz - prevPos[2]) > 12
      : true;
    prevTargetPosRef.current = [tx, ty, tz];

    const stateKey = `${screen}:${isOnFoot ? 1 : 0}:${cameraMode}`;
    const justTransitioned = stateKey !== prevStateKeyRef.current || jumpedFar;
    if (justTransitioned) {
      prevStateKeyRef.current = stateKey;
      _camVel.set(0, 0, 0);
      orbitYawRef.current = 0;
      orbitPitchRef.current = isOnFoot ? 0.24 : 0.28;
      reverseBlendRef.current = 0;
      accelLagRef.current = 0;
      camYawRef.current = target.rotation.y;
      inputState.cameraOrbitDeltaX = 0;
      inputState.cameraOrbitDeltaY = 0;
      inputState.cameraZoomDelta = 0;
    }

    if (screen === "menu" || cameraMode === "menu") {
      menuAngleRef.current += dt * 0.14;
      const radius = 4.6;
      const angle = Math.PI + 0.85 + Math.sin(menuAngleRef.current) * 0.25;
      _desiredPos.set(
        tx + Math.sin(angle) * radius,
        ty + 1.48,
        tz + Math.cos(angle) * radius
      );
      _desiredLook.set(tx, ty + 0.82, tz);

      camera.position.lerp(_desiredPos, Math.min(1, dt * 4));
      _currentLook.lerp(_desiredLook, Math.min(1, dt * 5));
      camera.lookAt(_currentLook);
      devTelemetryRef.current.cameraPos = [camera.position.x, camera.position.y, camera.position.z];
      return;
    }

    // Consume mouse orbit & zoom deltas
    if (
      Math.abs(inputState.cameraOrbitDeltaX) > 0.01 ||
      Math.abs(inputState.cameraOrbitDeltaY) > 0.01
    ) {
      orbitYawRef.current -= inputState.cameraOrbitDeltaX * 0.0045 * sensitivity;
      orbitPitchRef.current = THREE.MathUtils.clamp(
        orbitPitchRef.current + inputState.cameraOrbitDeltaY * 0.0035 * sensitivity,
        0.06,
        1.15
      );
      inputState.cameraOrbitDeltaX = 0;
      inputState.cameraOrbitDeltaY = 0;
      lastOrbitTimeRef.current = t;
    }

    if (Math.abs(inputState.cameraZoomDelta) > 0.001) {
      if (isOnFoot) {
        footZoomDistRef.current = THREE.MathUtils.clamp(
          footZoomDistRef.current + inputState.cameraZoomDelta,
          2.2,
          7.5
        );
      } else {
        zoomDistRef.current = THREE.MathUtils.clamp(
          zoomDistRef.current + inputState.cameraZoomDelta,
          3.4,
          10.0
        );
      }
      inputState.cameraZoomDelta = 0;
    }

    if (camera instanceof THREE.PerspectiveCamera) {
      const sprintBonus = isOnFoot && inputState.nitro ? 4 : 0;
      const baseFov =
        cameraMode === "first_person"
          ? 72
          : cameraMode === "wide_chase"
          ? 66
          : cameraMode === "close_chase"
          ? 56
          : cameraMode === "front_view"
          ? 54
          : isOnFoot
          ? 56
          : 58;
      const targetFov =
        cameraMode === "first_person" || cameraMode === "front_view"
          ? baseFov
          : baseFov +
            (isOnFoot ? sprintBonus : Math.min(12, (speedKmh / 105) * 10) + (isNitroActive ? 5 : 0));
      const nextFov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 6));
      if (Math.abs(nextFov - camera.fov) > 0.04) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }
    }

    const yawOnly = target.rotation.y;
    _forward.set(Math.sin(yawOnly), 0, Math.cos(yawOnly)).normalize();
    _right.set(Math.cos(yawOnly), 0, -Math.sin(yawOnly)).normalize();

    if (cameraMode === "first_person") {
      // In auto-rickshaw, sit right at the front windshield/visor edge looking cleanly over the nose onto the road
      const eyeHeight = isOnFoot ? (inputState.crouch ? 1.05 : 1.55) : 1.38;
      const fwdOff = isOnFoot ? 0.22 : 1.18;
      const lookDrop = isOnFoot ? 0.08 : 0.16;
      _desiredPos.set(tx + _forward.x * fwdOff, ty + eyeHeight, tz + _forward.z * fwdOff);
      _desiredLook.set(tx + _forward.x * 18, ty + eyeHeight - lookDrop, tz + _forward.z * 18);
      if (justTransitioned) {
        camera.position.copy(_desiredPos);
        _currentLook.copy(_desiredLook);
      } else {
        camera.position.lerp(_desiredPos, 1 - Math.exp(-20 * dt));
        _currentLook.lerp(_desiredLook, 1 - Math.exp(-18 * dt));
      }
    } else if (cameraMode === "front_view" && !isOnFoot) {
      // Front bumper showcase view looking back at windshield & driver
      _desiredPos.set(tx + _forward.x * 3.85, ty + 1.52, tz + _forward.z * 3.85);
      _desiredLook.set(tx, ty + 1.02, tz);
      if (justTransitioned) {
        camera.position.copy(_desiredPos);
        _currentLook.copy(_desiredLook);
      } else {
        camera.position.lerp(_desiredPos, 1 - Math.exp(-14 * dt));
        _currentLook.lerp(_desiredLook, 1 - Math.exp(-14 * dt));
      }
    } else {
      const timeSinceOrbit = t - lastOrbitTimeRef.current;

      // Smooth auto-recenter after manual orbit override while driving
      if (!isOnFoot && timeSinceOrbit > 2.2 && speedKmh > 5) {
        const recenterAlpha = 1 - Math.exp(-2.8 * dt);
        orbitYawRef.current = THREE.MathUtils.lerp(orbitYawRef.current, 0, recenterAlpha);
        orbitPitchRef.current = THREE.MathUtils.lerp(orbitPitchRef.current, 0.28, 1 - Math.exp(-1.5 * dt));
      }

      // Smooth reverse look-back framing when reversing without active manual orbit
      const wantsReverseLook =
        !isOnFoot && dtTel.vehicleForwardSpeed < -1.8 && timeSinceOrbit > 1.2;
      reverseBlendRef.current = THREE.MathUtils.lerp(
        reverseBlendRef.current,
        wantsReverseLook ? 1 : 0,
        1 - Math.exp(-4.8 * dt)
      );

      // Gentle acceleration lag (pull back under hard throttle/nitro, tuck forward under braking)
      const targetLag = isOnFoot
        ? 0
        : THREE.MathUtils.clamp(dtTel.vehicleLongAccel * 0.02 + (isNitroActive ? 0.36 : 0), -0.28, 0.6);
      accelLagRef.current = THREE.MathUtils.lerp(accelLagRef.current, targetLag, 1 - Math.exp(-5.0 * dt));

      // Smooth damped camera follow yaw (zero abrupt whip during sharp turns or U-turns!)
      const turnSharpness = Math.abs(steerAngle);
      const yawFollowRate = isOnFoot ? 12 : THREE.MathUtils.lerp(6.8, 4.8, Math.min(1, turnSharpness));
      camYawRef.current = justTransitioned
        ? yawOnly
        : lerpAngle(camYawRef.current, yawOnly, 1 - Math.exp(-yawFollowRate * dt));

      const baseYaw = isOnFoot
        ? orbitYawRef.current
        : camYawRef.current + orbitYawRef.current + reverseBlendRef.current * Math.PI;
      const pitch =
        cameraMode === "wide_chase"
          ? orbitPitchRef.current + 0.08
          : cameraMode === "close_chase"
          ? Math.max(0.14, orbitPitchRef.current - 0.06)
          : orbitPitchRef.current;
      const speedPullback = isOnFoot ? 0 : Math.min(2.0, (speedKmh / 100) * 1.8);
      const modeBaseDist =
        cameraMode === "close_chase" ? 3.85 : cameraMode === "wide_chase" ? 7.6 : zoomDistRef.current;
      const distance =
        (isOnFoot ? footZoomDistRef.current : modeBaseDist) +
        speedPullback +
        accelLagRef.current;
      const driftSwing = !isOnFoot && isDrifting ? -steerAngle * 0.65 : 0;

      const horizDist = Math.cos(pitch) * distance;
      const vertDist = Math.sin(pitch) * distance + (isOnFoot ? 1.1 : 1.16);

      _desiredPos.set(
        tx - Math.sin(baseYaw) * horizDist + _right.x * driftSwing,
        ty + vertDist,
        tz - Math.cos(baseYaw) * horizDist + _right.z * driftSwing
      );

      // 3-ray fan camera collision avoidance (prevents building corner clipping on sharp turns!)
      _rayOrigin.set(tx, ty + 1.15, tz);
      _rayDir.copy(_desiredPos).sub(_rayOrigin);
      const maxDist = _rayDir.length();
      if (maxDist > 0.5) {
        _rayDir.normalize();
        if (!reusableRayRef.current) {
          reusableRayRef.current = new rapier.Ray(
            { x: _rayOrigin.x, y: _rayOrigin.y, z: _rayOrigin.z },
            { x: _rayDir.x, y: _rayDir.y, z: _rayDir.z }
          );
        }
        const excludeRb = isOnFoot ? footRbRef?.current ?? undefined : rickshawRbRef?.current ?? undefined;
        let closestHitDist = maxDist;
        for (const sideOff of [0, -0.45, 0.45]) {
          reusableRayRef.current.origin.x = _rayOrigin.x + _right.x * sideOff;
          reusableRayRef.current.origin.y = _rayOrigin.y;
          reusableRayRef.current.origin.z = _rayOrigin.z + _right.z * sideOff;
          reusableRayRef.current.dir.x = _rayDir.x;
          reusableRayRef.current.dir.y = _rayDir.y;
          reusableRayRef.current.dir.z = _rayDir.z;
          const hit = world.castRay(
            reusableRayRef.current,
            maxDist,
            true,
            undefined,
            undefined,
            undefined,
            excludeRb
          );
          if (hit && hit.timeOfImpact > 0.75 && hit.timeOfImpact < closestHitDist) {
            closestHitDist = hit.timeOfImpact;
          }
        }
        if (closestHitDist < maxDist) {
          _desiredPos.copy(_rayOrigin).addScaledVector(_rayDir, Math.max(0.7, closestHitDist - 0.52));
        }
      }

      _desiredPos.y = Math.max(0.95, _desiredPos.y);
      _desiredPos.x = THREE.MathUtils.clamp(
        _desiredPos.x,
        EXPANSION_WORLD_BOUNDS.minX + 2,
        EXPANSION_WORLD_BOUNDS.maxX - 2
      );
      _desiredPos.z = THREE.MathUtils.clamp(
        _desiredPos.z,
        EXPANSION_WORLD_BOUNDS.minZ + 2,
        EXPANSION_WORLD_BOUNDS.maxZ - 2
      );

      const lookAhead = isOnFoot ? 0.6 : 4.8 * (1 - reverseBlendRef.current * 1.6);
      const lookHeight = isOnFoot ? (inputState.crouch ? 0.9 : 1.28) : 1.05;
      _desiredLook.set(
        tx + (isOnFoot ? 0 : _forward.x * lookAhead),
        ty + lookHeight,
        tz + (isOnFoot ? 0 : _forward.z * lookAhead)
      );

      if (justTransitioned) {
        // Snap cleanly on menu->play or vehicle enter/exit transition (no side-drift whiplash)
        camera.position.copy(_desiredPos);
        _currentLook.copy(_desiredLook);
        _camVel.set(0, 0, 0);
      } else {
        // Critically damped spring (zeta = 1.0 -> mathematically zero overshoot or oscillation at any Hz!)
        const stiffness = isOnFoot ? 110 : 96;
        const damping = 2.0 * Math.sqrt(stiffness);
        const steps = Math.max(1, Math.min(4, Math.ceil(dt / 0.016)));
        const h = dt / steps;
        for (let s = 0; s < steps; s++) {
          const fx = (_desiredPos.x - camera.position.x) * stiffness - _camVel.x * damping;
          const fy = (_desiredPos.y - camera.position.y) * stiffness - _camVel.y * damping;
          const fz = (_desiredPos.z - camera.position.z) * stiffness - _camVel.z * damping;
          _camVel.x += fx * h;
          _camVel.y += fy * h;
          _camVel.z += fz * h;
          camera.position.x += _camVel.x * h;
          camera.position.y += _camVel.y * h;
          camera.position.z += _camVel.z * h;
        }

        const lookAlpha = 1 - Math.exp(-16 * dt);
        _currentLook.lerp(_desiredLook, lookAlpha);

        // Safety leash: prevent excessive camera trail during heavy frame spikes or low-FPS software WebGL
        const lagX = camera.position.x - _desiredPos.x;
        const lagY = camera.position.y - _desiredPos.y;
        const lagZ = camera.position.z - _desiredPos.z;
        const lagDist = Math.hypot(lagX, lagY, lagZ);
        const maxLag = isOnFoot ? 1.4 : 2.0;
        if (lagDist > maxLag) {
          const s = maxLag / lagDist;
          camera.position.set(
            _desiredPos.x + lagX * s,
            _desiredPos.y + lagY * s,
            _desiredPos.z + lagZ * s
          );
        }
      }
    }

    // Subtle harmonic impact-only trauma shake (zero shake during normal driving/stopped!)
    let shakeRoll = 0;
    if (collisionShake > 0.015) {
      const traumaSq = collisionShake * collisionShake;
      const shakeMag = traumaSq * 0.14;
      camera.position.x += Math.sin(t * 42.0) * shakeMag;
      camera.position.y += Math.cos(t * 48.0) * shakeMag * 0.6;
      shakeRoll = Math.sin(t * 36.0) * traumaSq * 0.02;
      decayCollisionShake(dt);
    }

    devTelemetryRef.current.cameraPos = [camera.position.x, camera.position.y, camera.position.z];
    camera.lookAt(_currentLook);
    if (Math.abs(shakeRoll) > 0.0001) {
      camera.rotateZ(shakeRoll);
    }
  });

  return null;
};
