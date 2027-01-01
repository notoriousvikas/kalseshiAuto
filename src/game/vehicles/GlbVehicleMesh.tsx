"use client";

import React, { useEffect, useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { getPbrTextures } from "@/game/world/pbrTextures";
import { CharacterSeatedPose, RiggedCharacter } from "@/game/vehicles/RiggedCharacter";
import { CharacterId } from "@/game/characters/characterCatalog";

export type GlbVehicleType =
  | "city_bus"
  | "school_bus"
  | "ambulance"
  | "delivery_van"
  | "suv"
  | "sedan"
  | "hatchback"
  | "erickshaw"
  | "auto"
  | "scooter"
  | "motorcycle"
  | "bicycle";

interface VehicleSpec {
  path: string;
  scale: number;
  offsetY: number;
  shadowW: number;
  shadowL: number;
  lightZ: number;
  lightY: number;
  singleHeadlight?: boolean;
  rotY?: number;
}

export const VEHICLE_SPECS: Record<GlbVehicleType, VehicleSpec> = {
  city_bus: {
    path: "/assets/models/city-bus.glb",
    scale: 4.6,
    offsetY: 1.61,
    shadowW: 2.6,
    shadowL: 8.8,
    lightZ: 4.3,
    lightY: 0.75,
  },
  school_bus: {
    path: "/assets/models/school-bus.glb",
    scale: 4.4,
    offsetY: 1.58,
    shadowW: 2.5,
    shadowL: 8.4,
    lightZ: 4.1,
    lightY: 0.75,
  },
  ambulance: {
    path: "/assets/models/ambulance.glb",
    scale: 2.55,
    offsetY: 1.35,
    shadowW: 2.2,
    shadowL: 5.0,
    lightZ: 2.42,
    lightY: 0.7,
  },
  delivery_van: {
    path: "/assets/models/electric-delivery-van.glb",
    scale: 2.4,
    offsetY: 1.42,
    shadowW: 2.2,
    shadowL: 4.7,
    lightZ: 2.28,
    lightY: 0.7,
  },
  suv: {
    path: "/assets/models/modern-suv.glb",
    scale: 2.35,
    offsetY: 0.99,
    shadowW: 2.1,
    shadowL: 4.5,
    lightZ: 2.2,
    lightY: 0.65,
  },
  sedan: {
    path: "/assets/models/sedan.glb",
    scale: 2.3,
    offsetY: 0.71,
    shadowW: 2.0,
    shadowL: 4.4,
    lightZ: 2.15,
    lightY: 0.55,
  },
  hatchback: {
    path: "/assets/models/compact-hatchback.glb",
    scale: 2.05,
    offsetY: 0.86,
    shadowW: 1.9,
    shadowL: 3.9,
    lightZ: 1.92,
    lightY: 0.55,
  },
  erickshaw: {
    path: "/assets/models/electric-rickshaw.glb",
    scale: 1.4,
    offsetY: 1.01,
    shadowW: 1.3,
    shadowL: 2.7,
    lightZ: 1.32,
    lightY: 0.55,
    singleHeadlight: true,
  },
  auto: {
    path: "/assets/models/indian-auto-rickshaw.glb",
    scale: 1.28,
    offsetY: 1.13,
    shadowW: 1.5,
    shadowL: 2.5,
    lightZ: 1.2,
    lightY: 0.6,
    singleHeadlight: true,
  },
  scooter: {
    path: "/assets/models/retro-scooter.glb",
    scale: 1.0,
    offsetY: 0.75,
    shadowW: 0.9,
    shadowL: 1.9,
    lightZ: 0.9,
    lightY: 0.65,
    singleHeadlight: true,
  },
  motorcycle: {
    path: "/assets/models/street-motorcycle.glb",
    scale: 1.05,
    offsetY: 0.72,
    shadowW: 0.95,
    shadowL: 2.0,
    lightZ: 0.95,
    lightY: 0.65,
    singleHeadlight: true,
  },
  bicycle: {
    path: "/assets/models/classic-roadster-bicycle.glb",
    scale: 0.96,
    offsetY: 0.591,
    shadowW: 0.55,
    shadowL: 1.75,
    lightZ: 0.86,
    lightY: 0.64,
    singleHeadlight: true,
    rotY: 0, // Verified via side ruler: model natively faces +Z!
  },
};

interface OpenRiderMount {
  pos: [number, number, number];
  scale: number;
  pose: CharacterSeatedPose;
  defaultChar: CharacterId;
  helmetColor?: string | null;
  helmetFullFace?: boolean;
  passPos?: [number, number, number];
  passScale?: number;
}

/** Exact visually measured rider & driver mounts for all open-body traffic vehicles */
const OPEN_VEHICLE_RIDERS: Partial<Record<GlbVehicleType, OpenRiderMount>> = {
  scooter: {
    pos: [0, 0.26, -0.24],
    scale: 0.82,
    pose: "scooter_rider",
    defaultChar: "priya",
    helmetColor: "#991B1B",
    helmetFullFace: false,
  },
  motorcycle: {
    pos: [0, 0.28, -0.20],
    scale: 0.84,
    pose: "motorcycle_rider",
    defaultChar: "vikram",
    helmetColor: "#1E293B",
    helmetFullFace: true,
  },
  bicycle: {
    pos: [0, 0.32, -0.32],
    scale: 0.82,
    pose: "bicycle_rider",
    defaultChar: "raju",
  },
  auto: {
    pos: [0, 0.28, 0.08],
    scale: 0.82,
    pose: "auto_driver",
    defaultChar: "babu",
  },
  erickshaw: {
    pos: [0, 0.25, -0.05],
    scale: 0.78,
    pose: "auto_driver",
    defaultChar: "raju",
    passPos: [0.14, 0.24, -0.58],
    passScale: 0.76,
  },
};

interface GlbVehicleMeshProps {
  type: GlbVehicleType;
  isNight?: boolean;
  isBraking?: boolean;
  castShadow?: boolean;
  hasDriver?: boolean;
  driverCharId?: CharacterId;
  passengerCharId?: CharacterId | null;
  helmetColor?: string | null;
  turnLean?: number;
  isMoving?: boolean;
}

export const GlbVehicleMesh: React.FC<GlbVehicleMeshProps> = ({
  type,
  isNight = false,
  isBraking = false,
  castShadow = true,
  hasDriver = false,
  driverCharId,
  passengerCharId = null,
  helmetColor,
  turnLean = 0,
  isMoving = true,
}) => {
  const spec = VEHICLE_SPECS[type];
  const riderMount = hasDriver ? OPEN_VEHICLE_RIDERS[type] : undefined;
  const gltf = useGLTF(spec.path);
  const textures = useMemo(() => getPbrTextures(), []);
  const isBus = type === "city_bus" || type === "school_bus";

  const sceneClone = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    cloned.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = castShadow;
        obj.receiveShadow = true;
        if (obj.material instanceof THREE.MeshStandardMaterial) {
          obj.material = obj.material.clone();
          obj.material.envMapIntensity = 1.6;
          obj.material.metalness = type === "auto" ? 0.16 : Math.min(0.28, obj.material.metalness);
          obj.material.roughness =
            type === "auto" ? 0.42 : Math.min(0.62, Math.max(0.2, obj.material.roughness));
          obj.material.needsUpdate = true;
        }
      }
    });
    return cloned;
  }, [gltf.scene, castShadow, type]);

  useEffect(() => {
    return () => {
      sceneClone.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
          obj.material.dispose();
        }
      });
    };
  }, [sceneClone]);

  const lightOffsets = spec.singleHeadlight ? [0] : [-spec.shadowW * 0.28, spec.shadowW * 0.28];

  return (
    <group>
      {/* Grounded Contact Shadow */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <planeGeometry args={[spec.shadowW, spec.shadowL]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.42} depthWrite={false} />
      </mesh>

      <primitive
        object={sceneClone}
        position={[0, spec.offsetY, 0]}
        rotation={[0, spec.rotY ?? 0, 0]}
        scale={[spec.scale, spec.scale, spec.scale]}
      />

      {/* Visible Rigged Rider / Driver on all moving open-body vehicles (scooters, bikes, cycles, autos, e-rickshaws) */}
      {riderMount && (
        <group position={riderMount.pos} scale={[riderMount.scale, riderMount.scale, riderMount.scale]}>
          <RiggedCharacter
            mode="seated"
            seatedPose={riderMount.pose}
            characterId={driverCharId ?? riderMount.defaultChar}
            helmetColor={helmetColor !== undefined ? helmetColor : riderMount.helmetColor ?? null}
            helmetFullFace={riderMount.helmetFullFace ?? false}
            turnLean={turnLean}
            isPedaling={isMoving}
            castShadow={false}
          />
        </group>
      )}
      {riderMount?.passPos && passengerCharId && (
        <group
          position={riderMount.passPos}
          scale={[
            riderMount.passScale ?? 0.76,
            riderMount.passScale ?? 0.76,
            riderMount.passScale ?? 0.76,
          ]}
        >
          <RiggedCharacter
            mode="seated"
            seatedPose="passenger"
            characterId={passengerCharId}
            castShadow={false}
          />
        </group>
      )}

      {/* Realistic Headlamp Lenses + Soft Radial Road Glow Pools at Night */}
      {isNight && (
        <group>
          {lightOffsets.map((lx, idx) => (
            <React.Fragment key={`hl-${idx}`}>
              <mesh position={[lx, spec.lightY, spec.lightZ]}>
                <sphereGeometry args={[0.085, 10, 10]} />
                <meshBasicMaterial color="#FEF9C3" />
              </mesh>
              <mesh
                rotation={[-Math.PI / 2, 0, 0]}
                position={[lx, 0.042, spec.lightZ + 3.4]}
              >
                <planeGeometry args={[2.6, 7.2]} />
                <meshBasicMaterial
                  map={textures?.lightPoolMap ?? null}
                  color="#FEF08A"
                  transparent
                  opacity={0.32}
                  depthWrite={false}
                  blending={THREE.AdditiveBlending}
                />
              </mesh>
            </React.Fragment>
          ))}
        </group>
      )}

      {/* Bus Interior Cabin Warm Illumination at Night */}
      {isNight && isBus && (
        <mesh position={[0, 1.95, 0]}>
          <boxGeometry args={[spec.shadowW * 0.78, 0.12, spec.shadowL * 0.7]} />
          <meshStandardMaterial
            color="#FDE68A"
            emissive="#FDE68A"
            emissiveIntensity={0.85}
            transparent
            opacity={0.55}
          />
        </mesh>
      )}

      {/* Dual Tail / Brake Lights */}
      {(isBraking || isNight) && (
        <group>
          {[-spec.shadowW * 0.28, spec.shadowW * 0.28].map((lx, idx) => (
            <mesh key={`tl-${idx}`} position={[lx, spec.lightY, -spec.lightZ]}>
              <sphereGeometry args={[isBraking ? 0.095 : 0.07, 8, 8]} />
              <meshBasicMaterial color={isBraking ? "#EF4444" : "#991B1B"} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
};

// Preload all traffic GLBs
Object.values(VEHICLE_SPECS).forEach((s) => {
  useGLTF.preload(s.path);
});
