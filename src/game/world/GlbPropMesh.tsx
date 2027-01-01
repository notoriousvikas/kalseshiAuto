"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";

export type GlbPropType =
  | "casual_man"
  | "casual_woman"
  | "streetwear_man"
  | "sitting_man"
  | "market_stall"
  | "food_cart"
  | "chai_stall_indian"
  | "kirana_shop"
  | "food_kiosk"
  | "bus_stand"
  | "auto_stand"
  | "indian_house"
  | "indian_apartment"
  | "indian_market_row"
  | "indian_railway_station"
  | "stone_fountain"
  | "white_gazebo"
  | "traffic_light"
  | "bougainvillea"
  | "neem_tree"
  | "banyan_tree"
  | "peepal_tree"
  | "palm_tree"
  | "park_bench"
  | "brahman_cow"
  | "zebu_cow";

const PROP_SPECS: Record<
  GlbPropType,
  { path: string; scale: number; offsetY: number; rotY?: number; isTree?: boolean; envIntensity?: number }
> = {
  casual_man: { path: "/assets/models/casual-man.glb", scale: 0.9, offsetY: 0.86 },
  casual_woman: { path: "/assets/models/casual-woman.glb", scale: 0.88, offsetY: 0.84 },
  streetwear_man: { path: "/assets/models/man-in-streetwear.glb", scale: 0.92, offsetY: 0.874 },
  sitting_man: { path: "/assets/models/sitting-man.glb", scale: 0.68, offsetY: 0.646 },
  market_stall: { path: "/assets/models/market-stall.glb", scale: 1.45, offsetY: 1.36 },
  food_cart: { path: "/assets/models/food-cart.glb", scale: 1.25, offsetY: 1.19 },
  chai_stall_indian: { path: "/assets/models/indian-tea-stall.glb", scale: 1.52, offsetY: 1.456 },
  kirana_shop: { path: "/assets/models/indian-kirana-grocery-shop.glb", scale: 2.55, offsetY: 2.351 },
  food_kiosk: { path: "/assets/models/street-food-kiosk.glb", scale: 1.72, offsetY: 1.576, rotY: Math.PI / 2 },
  bus_stand: { path: "/assets/models/indian-bus-stand.glb", scale: 3.3, offsetY: 1.214 },
  auto_stand: { path: "/assets/models/auto-rickshaw-stand.glb", scale: 5.4, offsetY: 3.04 },
  indian_house: { path: "/assets/models/indian-house.glb", scale: 4.9, offsetY: 4.645 },
  indian_apartment: { path: "/assets/models/indian-apartment-building.glb", scale: 8.2, offsetY: 7.782 },
  indian_market_row: { path: "/assets/models/indian-market-shop-row.glb", scale: 5.8, offsetY: 4.24, rotY: Math.PI / 2 },
  indian_railway_station: { path: "/assets/models/indian-railway-station.glb", scale: 14.5, offsetY: 5.322 },
  stone_fountain: { path: "/assets/models/stone-garden-fountain.glb", scale: 1.95, offsetY: 1.847, envIntensity: 1.1 },
  white_gazebo: { path: "/assets/models/white-wooden-gazebo.glb", scale: 3.25, offsetY: 3.049 },
  traffic_light: { path: "/assets/models/street-traffic-light.glb", scale: 2.45, offsetY: 0.0 },
  bougainvillea: { path: "/assets/models/bougainvillea-bush.glb", scale: 1.1, offsetY: 0.963 },
  neem_tree: { path: "/assets/models/neem-tree.glb", scale: 3.4, offsetY: 3.114, isTree: true },
  banyan_tree: { path: "/assets/models/banyan-tree.glb", scale: 3.8, offsetY: 2.618, isTree: true },
  peepal_tree: { path: "/assets/models/peepal-tree.glb", scale: 4.4, offsetY: 3.802, isTree: true },
  palm_tree: { path: "/assets/models/palm-tree.glb", scale: 3.6, offsetY: 3.452, isTree: true },
  park_bench: { path: "/assets/models/park-bench.glb", scale: 1.0, offsetY: 0.597 },
  brahman_cow: { path: "/assets/models/brahman-cow.glb", scale: 1.05, offsetY: 0.81 },
  zebu_cow: { path: "/assets/models/zebu-cattle.glb", scale: 1.0, offsetY: 0.806 },
};

export const GlbPropMesh: React.FC<{
  type: GlbPropType;
  castShadow?: boolean;
  windPhase?: number;
  emissiveTint?: string;
  emissiveIntensity?: number;
}> = ({ type, castShadow = true, windPhase = 0, emissiveTint, emissiveIntensity = 0 }) => {
  const spec = PROP_SPECS[type];
  const gltf = useGLTF(spec.path);
  const groupRef = useRef<THREE.Group>(null);

  const { sceneClone, clonedMats } = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    const mats: THREE.MeshStandardMaterial[] = [];
    const needsCustomEmissive = Boolean(emissiveTint && emissiveIntensity > 0);
    cloned.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = castShadow;
        obj.receiveShadow = true;
        if (obj.material instanceof THREE.MeshStandardMaterial) {
          if (needsCustomEmissive) {
            const m = obj.material.clone();
            m.envMapIntensity = spec.envIntensity ?? 0.95;
            m.emissive.set(emissiveTint!);
            m.emissiveIntensity = emissiveIntensity;
            m.needsUpdate = true;
            obj.material = m;
            mats.push(m);
          } else {
            obj.material.envMapIntensity = spec.envIntensity ?? 0.95;
          }
        }
      }
    });
    return { sceneClone: cloned, clonedMats: mats };
  }, [gltf.scene, castShadow, spec.envIntensity, emissiveTint, emissiveIntensity]);

  useEffect(() => {
    return () => {
      clonedMats.forEach((m) => m.dispose());
    };
  }, [clonedMats]);

  useFrame((state) => {
    if (!spec.isTree || !groupRef.current) return;
    const p = groupRef.current.parent;
    const px = p ? p.position.x : 0;
    const pz = p ? p.position.z : 0;
    const cp = state.camera.position;
    if ((px - cp.x) * (px - cp.x) + (pz - cp.z) * (pz - cp.z) > 4225) return; // skip >65m
    const t = state.clock.elapsedTime + windPhase;
    groupRef.current.rotation.z = Math.sin(t * 0.9) * 0.012;
    groupRef.current.rotation.x = Math.cos(t * 0.7) * 0.008;
  });

  return (
    <group ref={groupRef}>
      <primitive
        object={sceneClone}
        position={[0, spec.offsetY, 0]}
        rotation={[0, spec.rotY ?? 0, 0]}
        scale={[spec.scale, spec.scale, spec.scale]}
      />
    </group>
  );
};

const ACTIVE_PROP_TYPES: GlbPropType[] = [
  "casual_woman",
  "streetwear_man",
  "sitting_man",
  "market_stall",
  "food_cart",
  "chai_stall_indian",
  "kirana_shop",
  "food_kiosk",
  "bus_stand",
  "auto_stand",
  "indian_house",
  "indian_apartment",
  "indian_market_row",
  "indian_railway_station",
  "stone_fountain",
  "white_gazebo",
  "traffic_light",
  "park_bench",
  "brahman_cow",
  "zebu_cow",
];
ACTIVE_PROP_TYPES.forEach((k) => useGLTF.preload(PROP_SPECS[k].path));
