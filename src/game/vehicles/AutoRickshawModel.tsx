"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { VehicleCustomization, VehicleDamage } from "@/types/game";
import { useGameStore } from "@/stores/useGameStore";
import { inputState } from "@/game/controls/inputState";
import { soundEngine } from "@/game/audio/soundEngine";
import { RiggedCharacter } from "@/game/vehicles/RiggedCharacter";
import { CharacterId } from "@/game/characters/characterCatalog";

const HERO_AUTO_PATH = "/assets/models/hero-auto-rickshaw.glb";

// Exact wheel mount coordinates matched to hero-auto-rickshaw.glb cut wheel wells
const FRONT_WHEEL_POS: [number, number, number] = [0, 0.245, 1.035];
const REAR_WHEEL_L_POS: [number, number, number] = [-0.502, 0.24, -0.772];
const REAR_WHEEL_R_POS: [number, number, number] = [0.502, 0.24, -0.772];

interface AutoRickshawModelProps {
  customization: VehicleCustomization;
  damage?: VehicleDamage;
  steerAngleRef?: React.MutableRefObject<number>;
  wheelSpinRef?: React.MutableRefObject<number>;
  wheelCompressionsRef?: React.MutableRefObject<[number, number, number]>;
  bodyTiltRef?: React.MutableRefObject<{ pitch: number; roll: number }>;
  isBrakingRef?: React.MutableRefObject<boolean>;
  isNitroRef?: React.MutableRefObject<boolean>;
  castShadow?: boolean;
  hideDriver?: boolean;
  driverCharacterId?: CharacterId | null;
  passengerCharacterId?: CharacterId | null;
}

function createFlushDecalTexture(
  text: string,
  bg: string,
  fg: string,
  border: string,
  fontSize = 24
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = border;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 120);

  ctx.fillStyle = fg;
  ctx.font = `bold ${fontSize}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Cut out the baked opaque cream windshield triangles inside hero-auto-rickshaw.glb's cloned geometry
 * by sampling each front-window candidate triangle's UV color on the atlas.
 * Preserves the exact black rubber gasket, yellow canopy rim, and all other body geometry!
 */
function carveOpenWindshieldGeometry(
  geom: THREE.BufferGeometry,
  sourceImg: HTMLImageElement | ImageBitmap | HTMLCanvasElement | undefined
): THREE.BufferGeometry {
  if (typeof document === "undefined" || !sourceImg) return geom;
  const idxAttr = geom.getIndex();
  const posAttr = geom.getAttribute("position") as THREE.BufferAttribute | undefined;
  const normAttr = geom.getAttribute("normal") as THREE.BufferAttribute | undefined;
  const uvAttr = geom.getAttribute("uv") as THREE.BufferAttribute | undefined;
  if (!idxAttr || !posAttr || !normAttr || !uvAttr) return geom;

  const w = (sourceImg as HTMLImageElement).width || 512;
  const h = (sourceImg as HTMLImageElement).height || 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return geom;
  ctx.drawImage(sourceImg as CanvasImageSource, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h).data;

  const sampleIsOpaqueGlass = (u: number, v: number): boolean => {
    const px = Math.max(0, Math.min(w - 1, Math.floor((((u % 1) + 1) % 1) * w)));
    // GLB textures use flipY = false so v=0 is top row
    const py = Math.max(0, Math.min(h - 1, Math.floor((((v % 1) + 1) % 1) * h)));
    const p = (py * w + px) * 4;
    const r = pixels[p];
    const g = pixels[p + 1];
    const b = pixels[p + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    // Neutral light grey / off-white glass texels (strictly ignores yellow canopy, green body & black rubber frame!)
    return sat < 0.28 && lum > 0.44;
  };

  const outIndices: number[] = [];
  const src = idxAttr.array;
  let removed = 0;

  for (let i = 0; i < src.length; i += 3) {
    const a = src[i];
    const b = src[i + 1];
    const c = src[i + 2];
    const cx = (posAttr.getX(a) + posAttr.getX(b) + posAttr.getX(c)) / 3;
    const cy = (posAttr.getY(a) + posAttr.getY(b) + posAttr.getY(c)) / 3;
    const cz = (posAttr.getZ(a) + posAttr.getZ(b) + posAttr.getZ(c)) / 3;
    const cnz = (normAttr.getZ(a) + normAttr.getZ(b) + normAttr.getZ(c)) / 3;

    // Remove outer (+Z) cream glass triangles (matched strictly by atlas color so black gasket & yellow canopy stay intact!)
    if (
      Math.abs(cx) < 0.42 &&
      cy > 1.19 &&
      cy < 1.69 &&
      cz > 0.7 &&
      cz < 1.0 &&
      cnz > 0.55
    ) {
      const cu = (uvAttr.getX(a) + uvAttr.getX(b) + uvAttr.getX(c)) / 3;
      const cv = (uvAttr.getY(a) + uvAttr.getY(b) + uvAttr.getY(c)) / 3;
      const glassHits =
        (sampleIsOpaqueGlass(cu, cv) ? 1 : 0) +
        (sampleIsOpaqueGlass(uvAttr.getX(a), uvAttr.getY(a)) ? 1 : 0) +
        (sampleIsOpaqueGlass(uvAttr.getX(b), uvAttr.getY(b)) ? 1 : 0) +
        (sampleIsOpaqueGlass(uvAttr.getX(c), uvAttr.getY(c)) ? 1 : 0);
      if (glassHits >= 1) {
        removed++;
        continue;
      }
    }
    // Remove matching inner (-Z) solid green windshield backing wall right behind the outer cream pane!
    if (
      Math.abs(cx) < 0.37 &&
      cy > 1.21 &&
      cy < 1.635 &&
      cz > 0.56 &&
      cz < 0.99 &&
      cnz < -0.5
    ) {
      removed++;
      continue;
    }
    outIndices.push(a, b, c);
  }

  if (removed === 0) return geom;
  const carved = geom.clone();
  carved.setIndex(outIndices);
  return carved;
}

const RECOLOR_TEX_CACHE = new Map<string, THREE.CanvasTexture>();

/** Recolor green body sheet-metal / yellow canopy texels on a cached CanvasTexture preserving AO, seams & wear */
function buildRecoloredAutoMap(
  sourceImg: HTMLImageElement | ImageBitmap | HTMLCanvasElement,
  bodyHex: string,
  roofHex: string
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const isDefaultBody =
    bodyHex.toLowerCase() === "#16a34a" || bodyHex.toLowerCase() === "#0e8a3e";
  const isDefaultRoof = roofHex.toLowerCase() === "#facc15";
  if (isDefaultBody && isDefaultRoof) return null;

  const cacheKey = `${bodyHex.toLowerCase()}|${roofHex.toLowerCase()}`;
  const cached = RECOLOR_TEX_CACHE.get(cacheKey);
  if (cached) return cached;

  const w = (sourceImg as HTMLImageElement).width || 512;
  const h = (sourceImg as HTMLImageElement).height || 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(sourceImg as CanvasImageSource, 0, 0, w, h);

  const bodyCol = new THREE.Color(bodyHex);
  const roofCol = new THREE.Color(roofHex);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    const r = d[p];
    const g = d[p + 1];
    const b = d[p + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

    if (!isDefaultBody && g > r * 1.25 && g > b * 1.25 && sat > 0.28) {
      const shade = Math.min(1.25, lum / 0.34);
      d[p] = Math.min(255, Math.round(bodyCol.r * 255 * shade));
      d[p + 1] = Math.min(255, Math.round(bodyCol.g * 255 * shade));
      d[p + 2] = Math.min(255, Math.round(bodyCol.b * 255 * shade));
    } else if (!isDefaultRoof && r > 130 && g > 105 && b < 110 && sat > 0.35) {
      const shade = Math.min(1.18, lum / 0.72);
      d[p] = Math.min(255, Math.round(roofCol.r * 255 * shade));
      d[p + 1] = Math.min(255, Math.round(roofCol.g * 255 * shade));
      d[p + 2] = Math.min(255, Math.round(roofCol.b * 255 * shade));
    }
  }
  ctx.putImageData(imgData, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.needsUpdate = true;
  RECOLOR_TEX_CACHE.set(cacheKey, tex);
  return tex;
}

interface WheelProps {
  radius: number;
  width: number;
  spinRef: React.MutableRefObject<number>;
  castShadow: boolean;
  wheelStyle?: VehicleCustomization["wheelStyle"];
  detailed?: boolean;
}

/** Realistic Bajaj RE 3-wheeler tire with tread ribs, sidewall bulge, brake drum, steel rim & lug bolts */
const AutoWheel: React.FC<WheelProps> = ({
  radius,
  width,
  spinRef,
  castShadow,
  wheelStyle = "classic",
  detailed = true,
}) => {
  const wheelMeshRef = useRef<THREE.Group>(null);

  useFrame(() => {
    if (wheelMeshRef.current) {
      wheelMeshRef.current.rotation.x = spinRef.current;
    }
  });

  const rimRadius = radius * 0.56;
  const hubRadius = radius * 0.25;
  const rimColor =
    wheelStyle === "desi_gold" ? "#EAB308" : wheelStyle === "sport" ? "#334155" : "#CBD5E1";

  return (
    <group ref={wheelMeshRef}>
      {/* Matte Rubber Tread Tire */}
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow={castShadow} receiveShadow>
        <cylinderGeometry args={[radius, radius, width, 28]} />
        <meshStandardMaterial color="#181B20" roughness={0.9} metalness={0.04} />
      </mesh>
      {/* Rounded Tire Sidewall Bulge */}
      <mesh rotation={[0, Math.PI / 2, 0]} castShadow={castShadow}>
        <torusGeometry args={[radius * 0.77, width * 0.36, 12, 28]} />
        <meshStandardMaterial color="#1F242C" roughness={0.86} metalness={0.05} />
      </mesh>
      {/* Molded Tire Tread Shoulder Blocks (hero auto only — saves ~150+ draw calls across AI bots!) */}
      {detailed && Array.from({ length: 12 }).map((_, i) => {
        const a = (i * Math.PI * 2) / 12;
        return (
          <mesh
            key={i}
            position={[0, Math.cos(a) * (radius - 0.004), Math.sin(a) * (radius - 0.004)]}
            rotation={[a, 0, 0]}
          >
            <boxGeometry args={[width * 0.92, 0.014, 0.032]} />
            <meshStandardMaterial color="#111318" roughness={0.95} />
          </mesh>
        );
      })}
      {/* Steel Dish Rim */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[rimRadius, rimRadius, width + 0.012, detailed ? 22 : 14]} />
        <meshStandardMaterial
          color={rimColor}
          roughness={wheelStyle === "desi_gold" ? 0.25 : 0.32}
          metalness={0.82}
        />
      </mesh>
      {/* Recessed Dark Inner Brake Drum */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[rimRadius * 0.80, rimRadius * 0.80, width + 0.016, detailed ? 18 : 12]} />
        <meshStandardMaterial color="#1E293B" roughness={0.65} metalness={0.55} />
      </mesh>
      {/* Center Hubcap */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[hubRadius, hubRadius, width + 0.028, detailed ? 16 : 10]} />
        <meshStandardMaterial color="#E2E8F0" roughness={0.22} metalness={0.9} />
      </mesh>
      {/* 4 Lug Bolts (hero auto only) */}
      {detailed && [0, 1, 2, 3].map((i) => {
        const a = (i * Math.PI) / 2;
        const r = rimRadius * 0.56;
        return (
          <mesh
            key={i}
            position={[0, Math.cos(a) * r, Math.sin(a) * r]}
            rotation={[0, 0, Math.PI / 2]}
          >
            <cylinderGeometry args={[0.014, 0.014, width + 0.026, 8]} />
            <meshStandardMaterial color="#475569" roughness={0.38} metalness={0.85} />
          </mesh>
        );
      })}
    </group>
  );
};

export const AutoRickshawModel: React.FC<AutoRickshawModelProps> = ({
  customization,
  damage,
  steerAngleRef,
  wheelSpinRef,
  wheelCompressionsRef,
  bodyTiltRef,
  isBrakingRef,
  isNitroRef,
  castShadow = true,
  hideDriver = false,
  driverCharacterId = null,
  passengerCharacterId = null,
}) => {
  const gltf = useGLTF(HERO_AUTO_PATH);
  const tiltGroupRef = useRef<THREE.Group>(null);
  const frontSteerRef = useRef<THREE.Group>(null);
  const handlebarSteerRef = useRef<THREE.Group>(null);
  const driverGroupRef = useRef<THREE.Group>(null);
  const fallbackSpinRef = useRef(0);
  const activeSpinRef = wheelSpinRef ?? fallbackSpinRef;

  const brakeLeftMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const brakeRightMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const indFLMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const indFRMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const indRLMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const indRRMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const prevBlinkRef = useRef(false);
  const headlightTargetRef = useRef<THREE.Object3D>(new THREE.Object3D());
  const spotLightRef = useRef<THREE.SpotLight>(null);
  const nitroLeftRef = useRef<THREE.Mesh>(null);
  const nitroRightRef = useRef<THREE.Mesh>(null);

  const selectedCharacter = useGameStore((s) => s.selectedCharacter);
  const timeOfDay = useGameStore((s) => s.settings.timeOfDay);
  const weather = useGameStore((s) => s.settings.weather);
  const graphics = useGameStore((s) => s.settings.graphics);
  const headlightsActive =
    !damage?.headlightBroken &&
    (timeOfDay === "night" || timeOfDay === "sunset" || weather === "rain");

  const bodyHex = customization.bodyColor || "#16A34A";
  const roofHex = customization.roofColor || "#FACC15";

  // Extract original baseColor map image once + carve open transparent front windshield cutout!
  const { sceneClone, origMap, carvedGeos } = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    const createdGeos: THREE.BufferGeometry[] = [];
    let foundMap: THREE.Texture | null = null;
    cloned.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = castShadow;
        obj.receiveShadow = true;
        const srcMat = obj.material as THREE.MeshStandardMaterial;
        foundMap = srcMat.map ?? foundMap;
        const carved = carveOpenWindshieldGeometry(obj.geometry, srcMat.map?.image);
        if (carved !== obj.geometry) {
          obj.geometry = carved;
          createdGeos.push(carved);
        }
        const mat = castShadow
          ? new THREE.MeshPhysicalMaterial({
              map: srcMat.map,
              normalMap: srcMat.normalMap,
              roughnessMap: srcMat.roughnessMap,
              metalnessMap: srcMat.metalnessMap,
              roughness: 0.38,
              metalness: 0.28,
              clearcoat: 0.58,
              clearcoatRoughness: 0.24,
              envMapIntensity: 1.55,
              side: THREE.DoubleSide,
            })
          : new THREE.MeshStandardMaterial({
              map: srcMat.map,
              normalMap: srcMat.normalMap,
              roughnessMap: srcMat.roughnessMap,
              metalnessMap: srcMat.metalnessMap,
              roughness: 0.46,
              metalness: 0.24,
              envMapIntensity: 1.1,
              side: THREE.DoubleSide,
            });
        obj.material = mat;
      }
    });
    return { sceneClone: cloned, origMap: foundMap, carvedGeos: createdGeos };
  }, [gltf.scene, castShadow]);

  // Apply custom Garage paint/roof recolor dynamically while preserving wear, seams & AO
  const customTex = useMemo(() => {
    const img = (origMap as THREE.Texture | null)?.image;
    if (!img) return null;
    return buildRecoloredAutoMap(img, bodyHex, roofHex);
  }, [origMap, bodyHex, roofHex]);

  useEffect(() => {
    sceneClone.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
        obj.material.map = customTex ?? origMap;
        obj.material.needsUpdate = true;
      }
    });
  }, [sceneClone, customTex, origMap]);

  useEffect(() => {
    return () => {
      sceneClone.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
          obj.material.dispose();
        }
      });
      carvedGeos.forEach((g) => g.dispose());
    };
  }, [sceneClone, carvedGeos]);

  const handlebarGeo = useMemo(() => {
    const hbCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.30, 1.00, 0.56),
      new THREE.Vector3(-0.18, 1.02, 0.66),
      new THREE.Vector3(0, 1.00, 0.70),
      new THREE.Vector3(0.18, 1.02, 0.66),
      new THREE.Vector3(0.30, 1.00, 0.56),
    ]);
    return new THREE.TubeGeometry(hbCurve, 16, 0.017, 10, false);
  }, []);

  useEffect(() => {
    return () => handlebarGeo.dispose();
  }, [handlebarGeo]);

  const plateTex = useMemo(
    () => createFlushDecalTexture("DL 1R AK 2026", "#FACC15", "#0F172A", "#0F172A", 42),
    []
  );
  useEffect(() => () => plateTex?.dispose(), [plateTex]);
  // Zero-pass radial contact shadow decal (replaces expensive per-frame <ContactShadows>!)
  const contactShadowTex = useMemo(() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
    g.addColorStop(0, "rgba(8, 12, 20, 0.58)");
    g.addColorStop(0.55, "rgba(8, 12, 20, 0.28)");
    g.addColorStop(1, "rgba(8, 12, 20, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.needsUpdate = true;
    return t;
  }, []);
  useEffect(() => () => contactShadowTex?.dispose(), [contactShadowTex]);
  const hornOkTex = useMemo(() => {
    if (customization.sticker === "none") return null;
    const label =
      customization.sticker === "mera_bharat"
        ? "MERA BHARAT MAHAAN"
        : customization.sticker === "boss_no_1"
        ? "BOSS NO. 1"
        : "HORN  OK  PLEASE";
    return createFlushDecalTexture(label, "#0F172A", "#FACC15", "#FACC15", 38);
  }, [customization.sticker]);
  useEffect(() => () => hornOkTex?.dispose(), [hornOkTex]);

  useEffect(() => {
    if (spotLightRef.current && headlightTargetRef.current) {
      spotLightRef.current.target = headlightTargetRef.current;
    }
  }, [headlightsActive]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const steer = steerAngleRef?.current ?? 0;

    if (frontSteerRef.current) {
      frontSteerRef.current.rotation.y = THREE.MathUtils.lerp(
        frontSteerRef.current.rotation.y,
        steer * 0.65,
        Math.min(1, dt * 14)
      );
    }
    if (handlebarSteerRef.current) {
      handlebarSteerRef.current.rotation.y = THREE.MathUtils.lerp(
        handlebarSteerRef.current.rotation.y,
        steer * 0.65,
        Math.min(1, dt * 14)
      );
    }

    if (tiltGroupRef.current) {
      const compAvg = wheelCompressionsRef
        ? (wheelCompressionsRef.current[0] +
            wheelCompressionsRef.current[1] +
            wheelCompressionsRef.current[2]) /
          3
        : 0;
      const targetY = Math.max(-0.025, Math.min(0.025, compAvg * 0.05));
      tiltGroupRef.current.position.y = THREE.MathUtils.lerp(
        tiltGroupRef.current.position.y,
        targetY,
        1 - Math.exp(-10 * dt)
      );

      if (bodyTiltRef) {
        const tiltAlpha = 1 - Math.exp(-9 * dt);
        tiltGroupRef.current.rotation.x = THREE.MathUtils.lerp(
          tiltGroupRef.current.rotation.x,
          bodyTiltRef.current.pitch,
          tiltAlpha
        );
        tiltGroupRef.current.rotation.z = THREE.MathUtils.lerp(
          tiltGroupRef.current.rotation.z,
          bodyTiltRef.current.roll + steer * 0.045,
          tiltAlpha
        );
      }
      if (driverGroupRef.current) {
        driverGroupRef.current.rotation.z = THREE.MathUtils.lerp(
          driverGroupRef.current.rotation.z,
          steer * 0.06,
          1 - Math.exp(-8 * dt)
        );
      }
    }

    const braking = isBrakingRef?.current ?? false;
    const brakeIntensity = braking ? 3.8 : 0.65;
    if (brakeLeftMatRef.current) brakeLeftMatRef.current.emissiveIntensity = brakeIntensity;
    if (brakeRightMatRef.current) brakeRightMatRef.current.emissiveIntensity = brakeIntensity;

    // Live blinking amber turn indicators (steering left/right or [J] hazards + relay click for hero auto!)
    const isHero = castShadow && !driverCharacterId;
    const hazardsOn = isHero && inputState.hazards;
    const wantLeft = hazardsOn || steer > 0.24;
    const wantRight = hazardsOn || steer < -0.24;
    const blinkPhase = Math.floor((performance.now() / 360)) % 2 === 0;
    const leftGlow = wantLeft && blinkPhase ? 3.4 : headlightsActive ? 0.9 : 0.35;
    const rightGlow = wantRight && blinkPhase ? 3.4 : headlightsActive ? 0.9 : 0.35;
    if (indFLMatRef.current) indFLMatRef.current.emissiveIntensity = leftGlow;
    if (indRLMatRef.current) indRLMatRef.current.emissiveIntensity = leftGlow;
    if (indFRMatRef.current) indFRMatRef.current.emissiveIntensity = rightGlow;
    if (indRRMatRef.current) indRRMatRef.current.emissiveIntensity = rightGlow;
    if (isHero && (wantLeft || wantRight) && useGameStore.getState().screen === "playing") {
      if (blinkPhase !== prevBlinkRef.current) {
        prevBlinkRef.current = blinkPhase;
        soundEngine.playIndicatorTick(blinkPhase);
      }
    }

    const nitro = isNitroRef?.current ?? false;
    const flameScale = nitro ? 0.9 + Math.random() * 0.45 : 0.001;
    if (nitroLeftRef.current) {
      nitroLeftRef.current.visible = nitro;
      nitroLeftRef.current.scale.set(1, flameScale, 1);
    }
    if (nitroRightRef.current) {
      nitroRightRef.current.visible = nitro;
      nitroRightRef.current.scale.set(1, flameScale, 1);
    }
  });

  const chromeMat = (
    <meshStandardMaterial color="#E2E8F0" roughness={0.18} metalness={0.92} />
  );

  return (
    <group>
      {/* Zero-pass radial contact shadow beneath the 3-wheeler (eliminates 2x full-scene render lag!) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.024, -0.02]}>
        <planeGeometry args={[2.1, 3.3]} />
        <meshBasicMaterial
          map={contactShadowTex}
          color="#050810"
          transparent
          opacity={contactShadowTex ? 0.92 : 0.42}
          depthWrite={false}
        />
      </mesh>

      {/* 1. TRUE 3-WHEEL RIG (1 steerable front wheel + fork, 2 spinning rear wheels + coil shocks) */}
      <group position={FRONT_WHEEL_POS} ref={frontSteerRef}>
        <AutoWheel
          radius={0.245}
          width={0.135}
          spinRef={activeSpinRef}
          castShadow={castShadow}
          wheelStyle={customization.wheelStyle}
          detailed={castShadow}
        />
        {/* Front Telescopic Fork Legs & Visible Coil Spring */}
        {[-0.088, 0.088].map((fx) => (
          <group key={fx}>
            <mesh position={[fx, 0.22, -0.04]} rotation={[0.24, 0, 0]} castShadow={castShadow}>
              <cylinderGeometry args={[0.02, 0.022, 0.46, 10]} />
              {chromeMat}
            </mesh>
            <mesh position={[fx, 0.14, -0.02]} rotation={[0.24, 0, 0]}>
              <cylinderGeometry args={[0.028, 0.028, 0.14, 10]} />
              <meshStandardMaterial color="#1E293B" roughness={0.6} metalness={0.5} />
            </mesh>
          </group>
        ))}
      </group>

      {[REAR_WHEEL_L_POS, REAR_WHEEL_R_POS].map((pos, idx) => (
        <group key={idx} position={pos}>
          <AutoWheel
            radius={0.24}
            width={0.145}
            spinRef={activeSpinRef}
            castShadow={castShadow}
            wheelStyle={customization.wheelStyle}
            detailed={castShadow}
          />
          {/* Rear Trailing Swingarm + Visible Coil-Spring Shock Absorber */}
          <mesh position={[idx === 0 ? 0.095 : -0.095, 0.03, 0.16]} rotation={[0, 0, Math.PI / 2]}>
            <boxGeometry args={[0.055, 0.04, 0.36]} />
            <meshStandardMaterial color="#1E293B" roughness={0.65} metalness={0.5} />
          </mesh>
          <mesh position={[idx === 0 ? 0.1 : -0.1, 0.19, 0.02]} rotation={[0.2, 0, 0]}>
            <cylinderGeometry args={[0.022, 0.022, 0.34, 10]} />
            <meshStandardMaterial color="#94A3B8" roughness={0.35} metalness={0.8} />
          </mesh>
          {/* Coil spring ribs (hero auto only) */}
          {castShadow && [0.12, 0.17, 0.22, 0.27].map((sy) => (
            <mesh key={sy} position={[idx === 0 ? 0.1 : -0.1, sy, 0.02]} rotation={[Math.PI / 2 + 0.2, 0, 0]}>
              <torusGeometry args={[0.027, 0.006, 6, 12]} />
              <meshStandardMaterial color="#0F172A" roughness={0.55} metalness={0.6} />
            </mesh>
          ))}
        </group>
      ))}

      {/* 2. SCULPTED CC0 GLB BODY, CANOPY & INTERACTIVE ATTACHMENTS (Suspension / Tilt Group) */}
      <group ref={tiltGroupRef}>
        <primitive object={headlightTargetRef.current} position={[0, 0.22, 13]} />
        {castShadow && headlightsActive && graphics !== "low" && (
          <spotLight
            ref={spotLightRef}
            position={[0, 0.72, 1.24]}
            angle={0.58}
            penumbra={0.65}
            intensity={timeOfDay === "night" ? 28 : 10}
            distance={38}
            color="#FEF3C7"
          />
        )}

        {/* Processed CC0 Bajaj RE auto-rickshaw body (green metal + yellow woven canopy + open cab + seats) */}
        <primitive object={sceneClone} />

        {/* Glossy Reflective See-Through Front Glass Windshield + Wiper Blade (seated cleanly over carved cutout!) */}
        <group position={[0, 1.43, 0.85]} rotation={[-0.36, 0, 0]}>
          <mesh>
            <planeGeometry args={[0.74, 0.48]} />
            <meshPhysicalMaterial
              color="#BAE6FD"
              transparent
              opacity={0.2}
              roughness={0.04}
              metalness={0.18}
              clearcoat={1}
              clearcoatRoughness={0.06}
              envMapIntensity={1.6}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh position={[0.06, -0.07, 0.015]} rotation={[0, 0, -0.58]}>
            <boxGeometry args={[0.014, 0.30, 0.012]} />
            <meshStandardMaterial color="#0F172A" roughness={0.5} />
          </mesh>
        </group>

        {/* Dual Side-View Mirrors on A-Pillars */}
        {[-0.48, 0.48].map((x) => (
          <group key={x} position={[x, 1.32, 0.82]}>
            <mesh position={[Math.sign(x) * 0.055, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.009, 0.009, 0.13, 8]} />
              <meshStandardMaterial color="#111827" roughness={0.5} />
            </mesh>
            <mesh position={[Math.sign(x) * 0.125, 0.018, 0]} rotation={[0, 0.25 * Math.sign(x), 0]}>
              <boxGeometry args={[0.025, 0.105, 0.068]} />
              <meshStandardMaterial color="#111827" roughness={0.35} metalness={0.3} />
            </mesh>
          </group>
        ))}

        {/* Front Headlamp Lenses Glow flush inside GLB chrome rings (right lens cracks/dims when damaged) */}
        {[-0.37, 0.37].map((x) => {
          const isCracked = Boolean(damage?.headlightBroken && x > 0);
          return (
            <group key={x} position={[x, 0.948, 1.022]}>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.056, 0.06, 0.018, 16]} />
                <meshStandardMaterial
                  color={isCracked ? "#475569" : "#FEF9C3"}
                  emissive={isCracked ? "#1E293B" : "#FDE68A"}
                  emissiveIntensity={isCracked ? 0.05 : headlightsActive ? 2.8 : 0.28}
                  roughness={isCracked ? 0.72 : 0.14}
                />
              </mesh>
              {/* Soft Road-Hugging Volumetric Headlight Beam Cone (zero roof bleed!) */}
              {castShadow && headlightsActive && !isCracked && (
                <mesh position={[0, -0.44, 3.05]} rotation={[-Math.PI / 2 + 0.14, 0, 0]}>
                  <coneGeometry args={[0.58, 6.0, 14, 1, true]} />
                  <meshBasicMaterial
                    color="#FEF3C7"
                    transparent
                    opacity={timeOfDay === "night" ? 0.1 : 0.04}
                    depthWrite={false}
                    blending={THREE.AdditiveBlending}
                    side={THREE.DoubleSide}
                  />
                </mesh>
              )}
            </group>
          );
        })}

        {/* Garage Customizable Accessories (Marigold Garland / Taxi Light / Racing Spoiler) */}
        {customization.accessory === "marigold_garland" && (
          <group position={[0, 1.68, 0.865]}>
            {[-0.33, -0.24, -0.15, -0.06, 0.03, 0.12, 0.21, 0.30].map((mx, i) => (
              <mesh
                key={mx}
                position={[mx, -Math.sin(((i + 0.5) / 8) * Math.PI) * 0.075, 0]}
              >
                <sphereGeometry args={[0.044, 8, 8]} />
                <meshStandardMaterial
                  color={i % 2 === 0 ? "#F97316" : "#FACC15"}
                  roughness={0.85}
                />
              </mesh>
            ))}
          </group>
        )}
        {customization.accessory === "taxi_top" && (
          <group position={[0, 2.02, 0.28]}>
            <mesh castShadow={castShadow}>
              <boxGeometry args={[0.42, 0.12, 0.16]} />
              <meshStandardMaterial
                color="#FEF08A"
                emissive="#F59E0B"
                emissiveIntensity={timeOfDay === "night" ? 1.8 : 0.55}
                roughness={0.28}
              />
            </mesh>
            <mesh position={[0, -0.075, 0]}>
              <boxGeometry args={[0.46, 0.03, 0.19]} />
              <meshStandardMaterial color="#0F172A" roughness={0.6} metalness={0.4} />
            </mesh>
          </group>
        )}
        {customization.accessory === "spoiler" && (
          <group position={[0, 2.09, -1.04]}>
            <mesh castShadow={castShadow} rotation={[0.14, 0, 0]}>
              <boxGeometry args={[1.12, 0.042, 0.24]} />
              <meshStandardMaterial color="#0F172A" roughness={0.32} metalness={0.68} />
            </mesh>
            {[-0.38, 0.38].map((sx) => (
              <mesh key={sx} position={[sx, -0.09, 0.02]}>
                <boxGeometry args={[0.042, 0.18, 0.12]} />
                <meshStandardMaterial color="#1E293B" roughness={0.42} metalness={0.6} />
              </mesh>
            ))}
            {[-0.56, 0.56].map((ex) => (
              <mesh key={ex} position={[ex, 0.005, 0]}>
                <boxGeometry args={[0.026, 0.10, 0.28]} />
                <meshStandardMaterial color="#FACC15" roughness={0.38} metalness={0.4} />
              </mesh>
            ))}
          </group>
        )}
        {/* Front Amber Turn Indicators (blink on steer / [J] hazards!) */}
        {[-0.39, 0.39].map((x) => (
          <mesh key={`ind-${x}`} position={[x, 1.045, 0.985]}>
            <boxGeometry args={[0.078, 0.04, 0.028]} />
            <meshStandardMaterial
              ref={x < 0 ? indFLMatRef : indFRMatRef}
              color="#F59E0B"
              emissive="#F59E0B"
              emissiveIntensity={headlightsActive ? 0.9 : 0.35}
              roughness={0.22}
            />
          </mesh>
        ))}

        {/* Steering Handlebar + Grips + Analog Speedometer Pod (steers with front wheel!) */}
        <group ref={handlebarSteerRef} position={[0, 0, 0]}>
          <mesh geometry={handlebarGeo} castShadow={castShadow}>
            {chromeMat}
          </mesh>
          {[-0.28, 0.28].map((x) => (
            <mesh
              key={x}
              position={[x, 1.00, 0.57]}
              rotation={[0.25, x > 0 ? -0.4 : 0.4, Math.PI / 2]}
            >
              <cylinderGeometry args={[0.022, 0.022, 0.11, 10]} />
              <meshStandardMaterial color="#111827" roughness={0.85} />
            </mesh>
          ))}
          <mesh position={[0, 1.03, 0.72]} rotation={[-0.4, 0, 0]}>
            <cylinderGeometry args={[0.044, 0.044, 0.036, 14]} />
            <meshStandardMaterial color="#0F172A" roughness={0.4} />
          </mesh>
        </group>

        {/* Rigged 17-bone Realistic Driver anchored cleanly on GLB driver seat & handlebar */}
        {!hideDriver && (
          <group ref={driverGroupRef} position={[0, 0.19, 0.16]} scale={[0.78, 0.78, 0.78]}>
            <RiggedCharacter
              mode="seated"
              seatedPose="auto_driver"
              characterId={driverCharacterId ?? selectedCharacter}
              steerAngle={steerAngleRef?.current ?? 0}
              castShadow={castShadow}
            />
          </group>
        )}

        {/* Boarded Passenger Sitting on the Rear Bench During Active Ride */}
        {passengerCharacterId && (
          <group position={[0.14, 0.24, -0.66]} scale={[0.74, 0.74, 0.74]}>
            <RiggedCharacter
              mode="seated"
              seatedPose="passenger"
              characterId={passengerCharacterId}
              castShadow={false}
            />
          </group>
        )}

        {/* Rear Tail / Brake Lights positioned cleanly above the bumper edge */}
        <mesh position={[-0.44, 0.64, -1.316]}>
          <boxGeometry args={[0.16, 0.072, 0.022]} />
          <meshStandardMaterial
            ref={brakeLeftMatRef}
            color="#EF4444"
            emissive="#DC2626"
            emissiveIntensity={0.75}
            roughness={0.2}
          />
        </mesh>
        <mesh position={[0.44, 0.64, -1.316]}>
          <boxGeometry args={[0.16, 0.072, 0.022]} />
          <meshStandardMaterial
            ref={brakeRightMatRef}
            color="#EF4444"
            emissive="#DC2626"
            emissiveIntensity={0.75}
            roughness={0.2}
          />
        </mesh>
        {/* Rear Amber Turn Indicators */}
        <mesh position={[-0.57, 0.64, -1.316]}>
          <boxGeometry args={[0.075, 0.068, 0.022]} />
          <meshStandardMaterial
            ref={indRLMatRef}
            color="#F59E0B"
            emissive="#F59E0B"
            emissiveIntensity={0.4}
            roughness={0.22}
          />
        </mesh>
        <mesh position={[0.57, 0.64, -1.316]}>
          <boxGeometry args={[0.075, 0.068, 0.022]} />
          <meshStandardMaterial
            ref={indRRMatRef}
            color="#F59E0B"
            emissive="#F59E0B"
            emissiveIntensity={0.4}
            roughness={0.22}
          />
        </mesh>

        {/* Flush Delhi Yellow License Plate & Customizable Rear Bumper Decal */}
        {plateTex && (
          <mesh position={[0, 0.44, -1.316]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.44, 0.11]} />
            <meshStandardMaterial map={plateTex} roughness={0.4} />
          </mesh>
        )}
        {hornOkTex && (
          <mesh position={[0, 0.70, -1.316]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.74, 0.16]} />
            <meshStandardMaterial map={hornOkTex} roughness={0.45} />
          </mesh>
        )}

        {/* Twin Nitro Exhaust Flames */}
        <mesh
          ref={nitroLeftRef}
          position={[-0.28, 0.24, -1.42]}
          rotation={[Math.PI / 2, 0, 0]}
          visible={false}
        >
          <coneGeometry args={[0.09, 0.5, 8]} />
          <meshBasicMaterial color="#38BDF8" transparent opacity={0.85} />
        </mesh>
        <mesh
          ref={nitroRightRef}
          position={[0.28, 0.24, -1.42]}
          rotation={[Math.PI / 2, 0, 0]}
          visible={false}
        >
          <coneGeometry args={[0.09, 0.5, 8]} />
          <meshBasicMaterial color="#F97316" transparent opacity={0.85} />
        </mesh>
      </group>
    </group>
  );
};

useGLTF.preload(HERO_AUTO_PATH);
