"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import {
  CHARACTER_CATALOG,
  CharacterId,
  getCharacterProfile,
} from "@/game/characters/characterCatalog";

export type CharacterAnimMode =
  | "idle"
  | "walk"
  | "run"
  | "sprint"
  | "turn"
  | "stop"
  | "enter_vehicle"
  | "exit_vehicle"
  | "crouch"
  | "crouch_walk"
  | "jump"
  | "fall"
  | "land"
  | "interact"
  | "celebrate"
  | "sad"
  | "seated";

export type CharacterSeatedPose =
  | "auto_driver"
  | "passenger"
  | "scooter_rider"
  | "motorcycle_rider"
  | "bicycle_rider"
  | "bench_seat";

interface RiggedCharacterProps {
  mode: CharacterAnimMode;
  characterId?: CharacterId;
  seatedPose?: CharacterSeatedPose;
  helmetColor?: string | null;
  helmetFullFace?: boolean;
  turnLean?: number;
  isPedaling?: boolean;
  steerAngle?: number;
  turnRate?: number;
  speedRatio?: number;
  castShadow?: boolean;
  /** Skip CPU AnimationMixer updates when distant/off-screen */
  cullDistance?: number;
}

/** Smoothly sculpted ISI-style commuter / full-face helmet attached to Head bone */
function buildHelmetGroup(color: string, fullFace: boolean): THREE.Group {
  const g = new THREE.Group();
  g.name = "rider-helmet";
  const pts = [
    new THREE.Vector2(0.0, 0.145),
    new THREE.Vector2(0.075, 0.141),
    new THREE.Vector2(0.125, 0.112),
    new THREE.Vector2(0.148, 0.055),
    new THREE.Vector2(0.152, -0.015),
    new THREE.Vector2(0.144, -0.075),
    new THREE.Vector2(0.124, -0.108),
  ];
  const shellGeo = new THREE.LatheGeometry(pts, 18);
  const shellMat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.34,
    metalness: 0.2,
    side: THREE.DoubleSide,
  });
  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.position.set(0, 0.12, -0.005);
  shell.scale.set(0.96, 1.05, 1.12);
  g.add(shell);

  const rimGeo = new THREE.TorusGeometry(0.142, 0.012, 8, 18, Math.PI * 1.15);
  const rimMat = new THREE.MeshStandardMaterial({ color: "#0F172A", roughness: 0.55, metalness: 0.1 });
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.rotation.set(Math.PI / 2, 0, Math.PI * 0.925);
  rim.position.set(0, 0.11, 0.018);
  g.add(rim);

  const visorGeo = new THREE.CylinderGeometry(
    0.162,
    0.154,
    fullFace ? 0.095 : 0.072,
    16,
    1,
    true,
    -Math.PI * 0.34,
    Math.PI * 0.68
  );
  const visorMat = new THREE.MeshStandardMaterial({
    color: "#111827",
    roughness: 0.1,
    metalness: 0.72,
    transparent: true,
    opacity: 0.84,
    side: THREE.DoubleSide,
  });
  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.set(0, 0.11, 0.012);
  g.add(visor);

  if (fullFace) {
    const chinGeo = new THREE.CylinderGeometry(
      0.148,
      0.124,
      0.078,
      16,
      1,
      true,
      -Math.PI * 0.36,
      Math.PI * 0.72
    );
    const chin = new THREE.Mesh(chinGeo, shellMat);
    chin.position.set(0, 0.025, 0.025);
    g.add(chin);
  }
  return g;
}

function disposeGroup(g: THREE.Group) {
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      if (!seenGeo.has(o.geometry)) {
        seenGeo.add(o.geometry);
        o.geometry.dispose();
      }
      if (o.material instanceof THREE.Material && !seenMat.has(o.material)) {
        seenMat.add(o.material);
        o.material.dispose();
      }
    }
  });
}

const LOOP_ONCE_CLIPS = new Set(["jump-2", "greeting"]);
const _charWorldPos = new THREE.Vector3();

function findClip(clips: THREE.AnimationClip[], names: string[]): THREE.AnimationClip | null {
  for (const name of names) {
    const found = clips.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (found) return found;
  }
  return null;
}

export const RiggedCharacter: React.FC<RiggedCharacterProps> = ({
  mode,
  characterId = "priya",
  seatedPose = "auto_driver",
  helmetColor = null,
  helmetFullFace = false,
  turnLean = 0,
  isPedaling = true,
  steerAngle = 0,
  turnRate = 0,
  speedRatio = 1,
  castShadow = true,
  cullDistance = 52,
}) => {
  const profile = getCharacterProfile(characterId);
  const gltf = useGLTF(profile.modelPath);
  const hasPosedSeatedRef = useRef(false);

  const { sceneClone, bones, bindRots } = useMemo(() => {
    const cloned = cloneSkinned(gltf.scene);
    const boneMap: Record<string, THREE.Bone> = {};
    const bindMap: Record<string, THREE.Euler> = {};

    cloned.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = castShadow;
        obj.receiveShadow = true;
        obj.frustumCulled = false;

        if (obj.material instanceof THREE.MeshStandardMaterial) {
          const mat = obj.material.clone();
          mat.roughness = Math.max(0.68, mat.roughness);
          mat.metalness = 0.0;
          mat.envMapIntensity = 0.9;
          mat.needsUpdate = true;
          obj.material = mat;
        }
      }
      if (obj instanceof THREE.Bone) {
        boneMap[obj.name] = obj;
        bindMap[obj.name] = obj.rotation.clone();
      }
    });

    return { sceneClone: cloned, bones: boneMap, bindRots: bindMap };
  }, [gltf.scene, castShadow]);

  // Dispose cloned PBR materials cleanly when replaced or unmounted
  useEffect(() => {
    return () => {
      sceneClone.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
          obj.material.dispose();
        }
      });
    };
  }, [sceneClone]);

  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = useRef<Record<string, THREE.AnimationAction>>({});
  const currentKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const mixer = new THREE.AnimationMixer(sceneClone);
    mixerRef.current = mixer;

    const clips = gltf.animations || [];
    const mapped: Record<string, THREE.AnimationClip | null> = {
      idle: findClip(clips, ["idle-a", "idle"]),
      walk: findClip(clips, ["walk"]),
      jog: findClip(clips, ["jog", "run"]),
      jump: findClip(clips, ["jump-2", "jump"]),
      greet: findClip(clips, ["greeting"]),
      cheer: findClip(clips, ["cheer-two-arms", "celebrate"]),
    };

    const actions: Record<string, THREE.AnimationAction> = {};
    for (const [k, clip] of Object.entries(mapped)) {
      if (clip) {
        actions[k] = mixer.clipAction(clip);
      }
    }
    actionsRef.current = actions;
    currentKeyRef.current = null;

    if (mode !== "seated" && actions.idle) {
      actions.idle.reset();
      actions.idle.enabled = true;
      actions.idle.setEffectiveWeight(1);
      actions.idle.setLoop(THREE.LoopRepeat, Infinity);
      actions.idle.play();
      mixer.update(0.016);
      currentKeyRef.current = "idle";
    }

    return () => {
      mixer.stopAllAction();
      mixerRef.current = null;
      actionsRef.current = {};
    };
  }, [sceneClone, gltf.animations]);

  // Attach/dispose optional commuter or full-face helmet cleanly on Head bone
  useEffect(() => {
    const headBone = bones.Head;
    if (!headBone || !helmetColor) return;
    const helmet = buildHelmetGroup(helmetColor, helmetFullFace);
    headBone.add(helmet);
    return () => {
      headBone.remove(helmet);
      disposeGroup(helmet);
    };
  }, [bones, helmetColor, helmetFullFace]);

  // Crossfade FSM transitions
  useEffect(() => {
    const actions = actionsRef.current;
    if (!mixerRef.current) return;

    if (mode === "seated") {
      Object.values(actions).forEach((a) => a.fadeOut(0.12));
      currentKeyRef.current = null;
      hasPosedSeatedRef.current = false;
      // Reset hips & limb rotations to clean seated baseline immediately (no snap from walk/T-pose)
      for (const [name, bone] of Object.entries(bones)) {
        const bind = bindRots[name];
        if (bind) bone.rotation.copy(bind);
      }
      return;
    }

    let targetKey = "idle";
    if (mode === "walk" || mode === "crouch_walk" || mode === "turn") targetKey = "walk";
    else if (mode === "run" || mode === "sprint") targetKey = "jog";
    else if (mode === "jump" || mode === "fall") targetKey = actions.jump ? "jump" : "jog";
    else if (mode === "interact" || mode === "enter_vehicle" || mode === "exit_vehicle") {
      targetKey = actions.greet ? "greet" : "idle";
    } else if (mode === "celebrate") targetKey = actions.cheer ? "cheer" : "idle";
    else targetKey = "idle"; // idle, stop, land, crouch, sad

    const next = actions[targetKey] || actions.idle;
    if (!next) return;

    const prevKey = currentKeyRef.current;
    if (prevKey === targetKey) return;

    const prev = prevKey ? actions[prevKey] : null;
    const isOnce = LOOP_ONCE_CLIPS.has(next.getClip().name);

    next.reset();
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.clampWhenFinished = isOnce;
    next.setLoop(isOnce ? THREE.LoopOnce : THREE.LoopRepeat, isOnce ? 1 : Infinity);
    next.play();

    if (prev && prev !== next) {
      prev.crossFadeTo(next, mode === "stop" || mode === "land" ? 0.28 : 0.20, true);
    }
    currentKeyRef.current = targetKey;
  }, [mode, sceneClone, bones, bindRots]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const mixer = mixerRef.current;
    const activeKey = currentKeyRef.current;

    const leftUpperArm = bones.LeftUpperArm;
    const rightUpperArm = bones.RightUpperArm;
    const leftLowerArm = bones.LeftLowerArm;
    const rightLowerArm = bones.RightLowerArm;
    const leftUpperLeg = bones.LeftUpperLeg;
    const rightUpperLeg = bones.RightUpperLeg;
    const leftLowerLeg = bones.LeftLowerLeg;
    const rightLowerLeg = bones.RightLowerLeg;
    const leftFoot = bones.LeftFoot;
    const rightFoot = bones.RightFoot;
    const spine = bones.Spine;
    const chest = bones.Chest;
    const head = bones.Head;

    // 1. Multi-pose seated & riding procedural poses (auto, passenger, scooter, motorcycle, bicycle, bench)
    if (mode === "seated") {
      // Distance cull steady seated riders after first pose apply to save CPU
      if (hasPosedSeatedRef.current) {
        const camPos = state.camera.position;
        sceneClone.getWorldPosition(_charWorldPos);
        if (Math.hypot(_charWorldPos.x - camPos.x, _charWorldPos.z - camPos.z) > cullDistance + 16) {
          return;
        }
      }

      const k = hasPosedSeatedRef.current ? Math.min(1, dt * 14) : 1;
      hasPosedSeatedRef.current = true;
      const breath = Math.sin(t * 2.1) * 0.015;
      const steerPush = steerAngle * 0.16;

      if (seatedPose === "passenger" || seatedPose === "bench_seat") {
        // Relaxed upright seating — hands resting naturally on lap/thighs
        if (leftUpperLeg) leftUpperLeg.rotation.set(-1.36, 0.06, -0.04);
        if (rightUpperLeg) rightUpperLeg.rotation.set(-1.36, -0.06, 0.04);
        if (leftLowerLeg) leftLowerLeg.rotation.set(1.32, 0, 0);
        if (rightLowerLeg) rightLowerLeg.rotation.set(1.32, 0, 0);
        if (leftFoot) leftFoot.rotation.set(-0.08, 0, 0);
        if (rightFoot) rightFoot.rotation.set(-0.08, 0, 0);
        if (leftUpperArm) {
          leftUpperArm.rotation.x = THREE.MathUtils.lerp(leftUpperArm.rotation.x, -0.28, k);
          leftUpperArm.rotation.y = THREE.MathUtils.lerp(leftUpperArm.rotation.y, 0.0, k);
          leftUpperArm.rotation.z = THREE.MathUtils.lerp(leftUpperArm.rotation.z, 0.18, k);
        }
        if (rightUpperArm) {
          rightUpperArm.rotation.x = THREE.MathUtils.lerp(rightUpperArm.rotation.x, -0.28, k);
          rightUpperArm.rotation.y = THREE.MathUtils.lerp(rightUpperArm.rotation.y, 0.0, k);
          rightUpperArm.rotation.z = THREE.MathUtils.lerp(rightUpperArm.rotation.z, -0.18, k);
        }
        if (leftLowerArm) {
          leftLowerArm.rotation.x = THREE.MathUtils.lerp(leftLowerArm.rotation.x, -0.68, k);
          leftLowerArm.rotation.z = THREE.MathUtils.lerp(leftLowerArm.rotation.z, -0.16, k);
        }
        if (rightLowerArm) {
          rightLowerArm.rotation.x = THREE.MathUtils.lerp(rightLowerArm.rotation.x, -0.68, k);
          rightLowerArm.rotation.z = THREE.MathUtils.lerp(rightLowerArm.rotation.z, 0.16, k);
        }
        if (spine) spine.rotation.set(0.04 + breath, 0, 0);
        if (chest) chest.rotation.set(0.02 + breath, 0, 0);
        if (head) head.rotation.set(-0.02, Math.sin(t * 0.55) * 0.09, 0);
        return;
      }

      if (seatedPose === "scooter_rider") {
        // Upright Indian scooter rider: feet on floorboard, hands on tan grips, slight lean in turns
        if (leftUpperLeg) leftUpperLeg.rotation.set(-1.38, 0.08, -0.06);
        if (rightUpperLeg) rightUpperLeg.rotation.set(-1.38, -0.08, 0.06);
        if (leftLowerLeg) leftLowerLeg.rotation.set(1.18, 0, 0);
        if (rightLowerLeg) rightLowerLeg.rotation.set(1.18, 0, 0);
        if (leftFoot) leftFoot.rotation.set(0.14, 0, 0);
        if (rightFoot) rightFoot.rotation.set(0.14, 0, 0);
        if (leftUpperArm) leftUpperArm.rotation.set(-1.26, -0.12, 0.16);
        if (rightUpperArm) rightUpperArm.rotation.set(-1.26, 0.12, -0.16);
        if (leftLowerArm) leftLowerArm.rotation.set(-0.28, 0, -0.1);
        if (rightLowerArm) rightLowerArm.rotation.set(-0.28, 0, 0.1);
        if (spine) {
          spine.rotation.x = THREE.MathUtils.lerp(spine.rotation.x, 0.14 + breath, k);
          spine.rotation.z = THREE.MathUtils.lerp(spine.rotation.z, -turnLean * 0.5, k);
        }
        if (chest) {
          chest.rotation.x = THREE.MathUtils.lerp(chest.rotation.x, 0.06 + breath, k);
          chest.rotation.z = THREE.MathUtils.lerp(chest.rotation.z, -turnLean * 0.5, k);
        }
        if (head) head.rotation.set(-0.16, -turnLean * 0.6, 0);
        return;
      }

      if (seatedPose === "motorcycle_rider") {
        // Forward-leaning sport/commuter motorcyclist gripping clip-on handlebars, knees hugging tank
        if (leftUpperLeg) leftUpperLeg.rotation.set(-1.26, 0.32, -0.26);
        if (rightUpperLeg) rightUpperLeg.rotation.set(-1.26, -0.32, 0.26);
        if (leftLowerLeg) leftLowerLeg.rotation.set(1.48, 0, 0);
        if (rightLowerLeg) rightLowerLeg.rotation.set(1.48, 0, 0);
        if (leftFoot) leftFoot.rotation.set(-0.14, 0, 0);
        if (rightFoot) rightFoot.rotation.set(-0.14, 0, 0);
        if (leftUpperArm) leftUpperArm.rotation.set(-1.26, -0.14, 0.22);
        if (rightUpperArm) rightUpperArm.rotation.set(-1.26, 0.14, -0.22);
        if (leftLowerArm) leftLowerArm.rotation.set(-0.34, 0, -0.12);
        if (rightLowerArm) rightLowerArm.rotation.set(-0.34, 0, 0.12);
        if (spine) {
          spine.rotation.x = THREE.MathUtils.lerp(spine.rotation.x, 0.32 + breath, k);
          spine.rotation.z = THREE.MathUtils.lerp(spine.rotation.z, -turnLean * 0.65, k);
        }
        if (chest) {
          chest.rotation.x = THREE.MathUtils.lerp(chest.rotation.x, 0.16 + breath, k);
          chest.rotation.z = THREE.MathUtils.lerp(chest.rotation.z, -turnLean * 0.65, k);
        }
        if (head) head.rotation.set(-0.4, -turnLean * 0.8, 0);
        return;
      }

      if (seatedPose === "bicycle_rider") {
        // Live crank pedaling synced to movement state
        const phase = isPedaling ? t * 5.2 : 0.4;
        const pSin = Math.sin(phase);
        if (leftUpperLeg) leftUpperLeg.rotation.set(-0.98 + pSin * 0.24, 0.08, -0.06);
        if (rightUpperLeg) rightUpperLeg.rotation.set(-0.98 - pSin * 0.24, -0.08, 0.06);
        if (leftLowerLeg) leftLowerLeg.rotation.set(0.95 - pSin * 0.28, 0, 0);
        if (rightLowerLeg) rightLowerLeg.rotation.set(0.95 + pSin * 0.28, 0, 0);
        if (leftFoot) leftFoot.rotation.set(pSin * 0.08, 0, 0);
        if (rightFoot) rightFoot.rotation.set(-pSin * 0.08, 0, 0);
        if (leftUpperArm) leftUpperArm.rotation.set(-1.04, -0.1, 0.14);
        if (rightUpperArm) rightUpperArm.rotation.set(-1.04, 0.1, -0.14);
        if (leftLowerArm) leftLowerArm.rotation.set(-0.32, 0, -0.1);
        if (rightLowerArm) rightLowerArm.rotation.set(-0.32, 0, 0.1);
        if (spine) spine.rotation.set(0.24 + breath, pSin * 0.025, 0);
        if (chest) chest.rotation.set(0.08 + breath, 0, 0);
        if (head) head.rotation.set(-0.24, 0, 0);
        return;
      }

      // Default: auto_driver (auto-rickshaw & e-rickshaw handlebar grip)
      if (leftUpperLeg) leftUpperLeg.rotation.set(-1.32, 0.06, -0.05);
      if (rightUpperLeg) rightUpperLeg.rotation.set(-1.32, -0.06, 0.05);
      if (leftLowerLeg) leftLowerLeg.rotation.set(1.30, 0, 0);
      if (rightLowerLeg) rightLowerLeg.rotation.set(1.30, 0, 0);
      if (leftFoot) leftFoot.rotation.set(-0.10, 0, 0);
      if (rightFoot) rightFoot.rotation.set(-0.10, 0, 0);

      if (leftUpperArm) {
        leftUpperArm.rotation.x = THREE.MathUtils.lerp(leftUpperArm.rotation.x, -1.14 - steerPush, k);
        leftUpperArm.rotation.y = THREE.MathUtils.lerp(leftUpperArm.rotation.y, -0.16, k);
        leftUpperArm.rotation.z = THREE.MathUtils.lerp(leftUpperArm.rotation.z, 0.22, k);
      }
      if (rightUpperArm) {
        rightUpperArm.rotation.x = THREE.MathUtils.lerp(rightUpperArm.rotation.x, -1.14 + steerPush, k);
        rightUpperArm.rotation.y = THREE.MathUtils.lerp(rightUpperArm.rotation.y, 0.16, k);
        rightUpperArm.rotation.z = THREE.MathUtils.lerp(rightUpperArm.rotation.z, -0.22, k);
      }
      if (leftLowerArm) {
        leftLowerArm.rotation.x = THREE.MathUtils.lerp(leftLowerArm.rotation.x, -0.36 + steerPush * 0.5, k);
        leftLowerArm.rotation.z = THREE.MathUtils.lerp(leftLowerArm.rotation.z, -0.12, k);
      }
      if (rightLowerArm) {
        rightLowerArm.rotation.x = THREE.MathUtils.lerp(rightLowerArm.rotation.x, -0.36 - steerPush * 0.5, k);
        rightLowerArm.rotation.z = THREE.MathUtils.lerp(rightLowerArm.rotation.z, 0.12, k);
      }

      if (spine) {
        spine.rotation.x = THREE.MathUtils.lerp(spine.rotation.x, 0.12 + breath, k);
        spine.rotation.z = THREE.MathUtils.lerp(spine.rotation.z, -steerAngle * 0.05, k);
      }
      if (chest) {
        chest.rotation.x = THREE.MathUtils.lerp(chest.rotation.x, 0.06 + breath, k);
        chest.rotation.z = THREE.MathUtils.lerp(chest.rotation.z, -steerAngle * 0.06, k);
      }
      if (head) {
        head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, steerAngle * 0.30, k);
        head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, -0.06 + Math.sin(t * 1.1) * 0.015, k);
      }
      return;
    }

    // 2. Skeletal AnimationMixer playback synced to real ground velocity (culled >cullDistance from camera!)
    if (mixer && activeKey && actionsRef.current[activeKey]) {
      const camPos = state.camera.position;
      sceneClone.getWorldPosition(_charWorldPos);
      if (Math.hypot(_charWorldPos.x - camPos.x, _charWorldPos.z - camPos.z) > cullDistance) {
        return;
      }
      const action = actionsRef.current[activeKey];
      if (mode === "walk") {
        action.timeScale = THREE.MathUtils.clamp(speedRatio * 1.05, 0.65, 1.45);
      } else if (mode === "run") {
        action.timeScale = THREE.MathUtils.clamp(speedRatio * 0.96, 0.78, 1.22);
      } else if (mode === "sprint") {
        action.timeScale = THREE.MathUtils.clamp(speedRatio * 1.18, 1.05, 1.48);
      } else if (mode === "turn") {
        action.timeScale = 0.85;
      } else if (mode === "crouch_walk") {
        action.timeScale = 0.65;
      } else if (mode === "enter_vehicle" || mode === "exit_vehicle") {
        action.timeScale = 1.6;
      } else if (mode === "fall") {
        action.timeScale = 0.45;
      } else {
        action.timeScale = 1.0;
      }
      mixer.update(dt);
    }

    // 3. Subtle additive FSM polish (crouch compression, turn lean, breathing idle)
    const k = Math.min(1, dt * 10);
    if (mode === "crouch" || mode === "crouch_walk") {
      if (spine) spine.rotation.x += 0.28;
      if (leftUpperLeg) leftUpperLeg.rotation.x -= 0.42;
      if (rightUpperLeg) rightUpperLeg.rotation.x -= 0.42;
      if (leftLowerLeg) leftLowerLeg.rotation.x += 0.72;
      if (rightLowerLeg) rightLowerLeg.rotation.x += 0.72;
    } else if ((mode === "walk" || mode === "run" || mode === "sprint" || mode === "turn") && chest) {
      chest.rotation.z = THREE.MathUtils.lerp(chest.rotation.z, THREE.MathUtils.clamp(-turnRate * 0.08, -0.14, 0.14), k);
    } else if (mode === "idle" && head) {
      head.rotation.y += Math.sin(t * 0.7) * 0.05;
    }
  });

  // All 4 CC0 17-bone characters natively face +Z with soles grounded at y = 0.00!
  return (
    <primitive
      object={sceneClone}
      scale={[profile.scale, profile.scale, profile.scale]}
    />
  );
};

CHARACTER_CATALOG.forEach((c) => useGLTF.preload(c.modelPath));
