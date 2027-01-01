"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { TreeData } from "./cityGenerator";
import { GraphicsQuality } from "@/types/game";

const TREE_ASSETS = {
  neem: "/assets/models/trees/neem-real.glb",
  banyan: "/assets/models/trees/banyan-real.glb",
  peepal: "/assets/models/trees/peepal-real.glb",
  bougainvillea: "/assets/models/trees/bougainvillea-real.glb",
  shrub: "/assets/models/trees/roadside-shrub.glb",
  palm: "/assets/models/trees/palm-real.glb",
  grassTex: "/assets/textures/trees/grass-tuft.png",
} as const;

Object.values(TREE_ASSETS).forEach((p) => {
  if (p.endsWith(".glb")) useGLTF.preload(p);
});

const ROUNDABOUT_BOUGAINVILLEAS = [0, Math.PI / 2, Math.PI, Math.PI * 1.5].map((a) => ({
  x: Math.cos(a + 0.4) * 3.15,
  y: 0.42,
  z: Math.sin(a + 0.4) * 3.15,
  scale: 0.88,
  rotY: a + 0.6,
}));

interface ExtractedTreeParts {
  barkGeo: THREE.BufferGeometry;
  barkMat: THREE.MeshStandardMaterial;
  leafGeo: THREE.BufferGeometry;
  leafMat: THREE.MeshStandardMaterial;
}

function extractTwoPartTree(
  gltfScene: THREE.Object3D,
  leafEmissive: string,
  leafEmissiveIntensity: number
): ExtractedTreeParts {
  let barkGeo: THREE.BufferGeometry | null = null;
  let barkMat: THREE.MeshStandardMaterial | null = null;
  let leafGeo: THREE.BufferGeometry | null = null;
  let leafMat: THREE.MeshStandardMaterial | null = null;

  gltfScene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mat = obj.material as THREE.MeshStandardMaterial;
    const isLeaves = obj.name.toLowerCase().includes("leaves") || mat.name === "Leaves";
    if (isLeaves) {
      leafGeo = obj.geometry;
      const lm = mat.clone();
      lm.alphaTest = 0.42;
      lm.transparent = false;
      lm.side = THREE.DoubleSide;
      lm.roughness = 0.78;
      lm.metalness = 0.0;
      lm.envMapIntensity = 0.85;
      lm.emissive.set(leafEmissive);
      lm.emissiveIntensity = leafEmissiveIntensity;
      lm.depthWrite = true;
      leafMat = lm;
    } else {
      barkGeo = obj.geometry;
      const bm = mat.clone();
      bm.roughness = 0.94;
      bm.metalness = 0.0;
      bm.envMapIntensity = 0.7;
      barkMat = bm;
    }
  });

  if (!barkGeo || !barkMat || !leafGeo || !leafMat) {
    throw new Error("Expected Branches + Leaves meshes in baked tree GLB");
  }
  return { barkGeo, barkMat, leafGeo, leafMat };
}

function buildGrassCrossGeometry(): THREE.BufferGeometry {
  // 2 intersecting tilted cards = 4 triangles per lush grass tuft
  const g = new THREE.BufferGeometry();
  const s = 0.34;
  const h = 0.48;
  const verts = new Float32Array([
    -s, 0, 0,   s, 0, 0,   s, h, 0.03,
    -s, 0, 0,   s, h, 0.03, -s, h, -0.02,
    0, 0, -s,   0, 0, s,   -0.03, h, s,
    0, 0, -s,  -0.03, h, s, 0.02, h, -s,
  ]);
  const norms = new Float32Array([
    0, 1, 0, 0, 1, 0, 0, 1, 0,
    0, 1, 0, 0, 1, 0, 0, 1, 0,
    0, 1, 0, 0, 1, 0, 0, 1, 0,
    0, 1, 0, 0, 1, 0, 0, 1, 0,
  ]);
  const uvs = new Float32Array([
    0, 0, 1, 0, 1, 1,
    0, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1,
    0, 0, 1, 1, 0, 1,
  ]);
  g.setAttribute("position", new THREE.BufferAttribute(verts, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(norms, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  return g;
}

const LEAF_VARIATIONS = [
  new THREE.Color("#f3f8eb"),
  new THREE.Color("#ddebd0"),
  new THREE.Color("#eaf0dc"),
  new THREE.Color("#d5e3c6"),
  new THREE.Color("#f8f4e2"),
];

const BOUG_VARIATIONS = [
  new THREE.Color("#ffffff"),
  new THREE.Color("#f7dfec"),
  new THREE.Color("#ffeaf2"),
  new THREE.Color("#f0cfe2"),
];

interface InstancedTwoPartGroupProps {
  parts: ExtractedTreeParts;
  instances: Array<{ x: number; y: number; z: number; scale: number; rotY: number }>;
  castShadows: boolean;
  swayAmp?: number;
  tints: THREE.Color[];
  scaleYBoost?: number;
}

const InstancedTwoPartGroup: React.FC<InstancedTwoPartGroupProps> = ({
  parts,
  instances,
  castShadows,
  swayAmp = 0.032,
  tints,
  scaleYBoost = 1.0,
}) => {
  const barkRef = useRef<THREE.InstancedMesh>(null);
  const leafRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const bm = barkRef.current;
    const lm = leafRef.current;
    if (!bm || !lm) return;
    const dummy = new THREE.Object3D();
    instances.forEach((inst, i) => {
      dummy.position.set(inst.x, inst.y, inst.z);
      dummy.rotation.set(0, inst.rotY, 0);
      dummy.scale.set(inst.scale, inst.scale * scaleYBoost, inst.scale);
      dummy.updateMatrix();
      bm.setMatrixAt(i, dummy.matrix);
      lm.setMatrixAt(i, dummy.matrix);
      lm.setColorAt(i, tints[i % tints.length]);
    });
    bm.count = instances.length;
    lm.count = instances.length;
    bm.instanceMatrix.needsUpdate = true;
    lm.instanceMatrix.needsUpdate = true;
    if (lm.instanceColor) lm.instanceColor.needsUpdate = true;
  }, [instances, tints, scaleYBoost]);

  useFrame((state) => {
    if (!leafRef.current || swayAmp <= 0) return;
    const t = state.clock.elapsedTime;
    // Ultra-cheap foliage breeze sway (0 matrix rebuilds, trunks remain locked to ground!)
    leafRef.current.position.x = Math.sin(t * 0.95) * swayAmp;
    leafRef.current.position.z = Math.cos(t * 0.72) * swayAmp * 0.65;
  });

  if (instances.length === 0) return null;

  return (
    <group>
      <instancedMesh
        ref={barkRef}
        args={[parts.barkGeo, parts.barkMat, instances.length]}
        castShadow={castShadows}
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={leafRef}
        args={[parts.leafGeo, parts.leafMat, instances.length]}
        castShadow={castShadows}
        receiveShadow
        frustumCulled={false}
      />
    </group>
  );
};

interface RealisticFoliageProps {
  trees: TreeData[];
  bougainvilleas: Array<{ x: number; z: number; scale: number; rotY: number }>;
  isNight: boolean;
  graphics: GraphicsQuality;
  castShadows: boolean;
}

export const RealisticFoliage: React.FC<RealisticFoliageProps> = ({
  trees,
  bougainvilleas,
  isNight,
  graphics,
  castShadows,
}) => {
  const neemGltf = useGLTF(TREE_ASSETS.neem);
  const banyanGltf = useGLTF(TREE_ASSETS.banyan);
  const peepalGltf = useGLTF(TREE_ASSETS.peepal);
  const bougGltf = useGLTF(TREE_ASSETS.bougainvillea);
  const shrubGltf = useGLTF(TREE_ASSETS.shrub);
  const palmGltf = useGLTF(TREE_ASSETS.palm);
  const grassTex = useTexture(TREE_ASSETS.grassTex);

  const leafBounce = isNight ? 0.0 : 0.14;
  const neemParts = useMemo(() => extractTwoPartTree(neemGltf.scene, "#28401a", leafBounce), [neemGltf.scene, leafBounce]);
  const banyanParts = useMemo(() => extractTwoPartTree(banyanGltf.scene, "#223916", leafBounce), [banyanGltf.scene, leafBounce]);
  const peepalParts = useMemo(() => extractTwoPartTree(peepalGltf.scene, "#2a451a", leafBounce), [peepalGltf.scene, leafBounce]);
  const bougParts = useMemo(() => extractTwoPartTree(bougGltf.scene, "#3c1a2a", isNight ? 0 : 0.08), [bougGltf.scene, isNight]);
  const shrubParts = useMemo(() => extractTwoPartTree(shrubGltf.scene, "#223816", leafBounce), [shrubGltf.scene, leafBounce]);
  const palmParts = useMemo(() => extractTwoPartTree(palmGltf.scene, "#253b16", leafBounce), [palmGltf.scene, leafBounce]);

  useEffect(() => {
    return () => {
      [neemParts, banyanParts, peepalParts, bougParts, shrubParts, palmParts].forEach((p) => {
        p.barkMat.dispose();
        p.leafMat.dispose();
      });
    };
  }, [neemParts, banyanParts, peepalParts, bougParts, shrubParts, palmParts]);

  const grassGeo = useMemo(() => buildGrassCrossGeometry(), []);
  const grassMat = useMemo(() => {
    grassTex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({
      map: grassTex,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.9,
      emissive: "#1f3414",
      emissiveIntensity: isNight ? 0 : 0.1,
    });
  }, [grassTex, isNight]);
  useEffect(() => {
    return () => {
      grassGeo.dispose();
      grassMat.dispose();
    };
  }, [grassGeo, grassMat]);

  // Group streamed trees cleanly by species (normalized ground minY=0)
  const { neemList, banyanList, peepalList, palmList, shrubList, bougList, grassList } = useMemo(() => {
    const neemList: Array<{ x: number; y: number; z: number; scale: number; rotY: number }> = [];
    const banyanList: Array<{ x: number; y: number; z: number; scale: number; rotY: number }> = [];
    const peepalList: Array<{ x: number; y: number; z: number; scale: number; rotY: number }> = [];
    const palmList: Array<{ x: number; y: number; z: number; scale: number; rotY: number }> = [];
    const shrubList: Array<{ x: number; y: number; z: number; scale: number; rotY: number }> = [];
    const grassList: Array<{ x: number; y: number; z: number; scale: number; rotY: number }> = [];

    trees.forEach((t, idx) => {
      const entry = { x: t.x, y: 0, z: t.z, scale: t.scale, rotY: t.rotY };
      if (t.species === "neem_tree") neemList.push(entry);
      else if (t.species === "banyan_tree") banyanList.push(entry);
      else if (t.species === "peepal_tree") peepalList.push(entry);
      else palmList.push(entry);

      // Replace old primitive dodecahedron balls with real branching alpha-card roadside shrubs!
      if (idx % 2 === 0 || t.species === "banyan_tree" || t.species === "peepal_tree") {
        shrubList.push({
          x: t.x + (idx % 2 === 0 ? 1.15 : -1.15),
          y: 0,
          z: t.z + 0.9,
          scale: 0.92 + (idx % 3) * 0.22,
          rotY: idx * 1.4,
        });
      }

      // Natural grass tufts around roadside tree pits
      for (let k = 0; k < 2; k++) {
        const ang = idx * 1.7 + k * 2.9;
        grassList.push({
          x: t.x + Math.cos(ang) * (0.95 + k * 0.35),
          y: 0,
          z: t.z + Math.sin(ang) * (0.95 + k * 0.35),
          scale: 0.72 + ((idx + k) % 3) * 0.22,
          rotY: ang,
        });
      }
    });

    // Lush grass tufts on CP Roundabout lawn & Shanti Vatika Public Park edges
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = 2.6 + (i % 3) * 0.55;
      grassList.push({
        x: Math.cos(a) * r,
        y: 0.43,
        z: Math.sin(a) * r,
        scale: 0.75 + (i % 2) * 0.2,
        rotY: a * 1.5,
      });
    }
    for (let i = 0; i < 36; i++) {
      const gx = -45 + ((i * 7) % 34);
      const gz = 11 + ((i * 11) % 34);
      // Avoid central sandstone cross-paths & gazebo
      if (Math.abs(gx + 28) < 4.5 || Math.abs(gz - 28) < 4.5) continue;
      grassList.push({ x: gx, y: 0.02, z: gz, scale: 0.9 + (i % 3) * 0.25, rotY: i * 1.1 });
    }

    const bougList = [
      ...ROUNDABOUT_BOUGAINVILLEAS,
      ...bougainvilleas.map((b) => ({ x: b.x, y: 0, z: b.z, scale: b.scale * 1.12, rotY: b.rotY })),
    ];

    return { neemList, banyanList, peepalList, palmList, shrubList, bougList, grassList };
  }, [trees, bougainvilleas]);

  const grassRef = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const gm = grassRef.current;
    if (!gm) return;
    const dummy = new THREE.Object3D();
    grassList.forEach((g, i) => {
      dummy.position.set(g.x, g.y, g.z);
      dummy.rotation.set(0, g.rotY, 0);
      dummy.scale.setScalar(g.scale);
      dummy.updateMatrix();
      gm.setMatrixAt(i, dummy.matrix);
      gm.setColorAt(i, LEAF_VARIATIONS[i % LEAF_VARIATIONS.length]);
    });
    gm.count = grassList.length;
    gm.instanceMatrix.needsUpdate = true;
    if (gm.instanceColor) gm.instanceColor.needsUpdate = true;
  }, [grassList]);

  const treeShadows = castShadows && graphics !== "low";

  return (
    <group name="realistic-delhi-foliage">
      <InstancedTwoPartGroup
        parts={neemParts}
        instances={neemList}
        castShadows={treeShadows}
        swayAmp={0.036}
        tints={LEAF_VARIATIONS}
      />
      <InstancedTwoPartGroup
        parts={banyanParts}
        instances={banyanList}
        castShadows={treeShadows}
        swayAmp={0.028}
        tints={LEAF_VARIATIONS}
      />
      <InstancedTwoPartGroup
        parts={peepalParts}
        instances={peepalList}
        castShadows={treeShadows}
        swayAmp={0.034}
        tints={LEAF_VARIATIONS}
      />
      <InstancedTwoPartGroup
        parts={palmParts}
        instances={palmList}
        castShadows={treeShadows}
        swayAmp={0.045}
        tints={LEAF_VARIATIONS}
      />
      {graphics !== "low" && (
        <>
          <InstancedTwoPartGroup
            parts={bougParts}
            instances={bougList}
            castShadows={false}
            swayAmp={0.02}
            tints={BOUG_VARIATIONS}
          />
          <InstancedTwoPartGroup
            parts={shrubParts}
            instances={shrubList}
            castShadows={false}
            swayAmp={0.015}
            tints={LEAF_VARIATIONS}
            scaleYBoost={1.15}
          />
          <instancedMesh
            ref={grassRef}
            args={[grassGeo, grassMat, grassList.length]}
            receiveShadow
            frustumCulled={false}
          />
        </>
      )}
    </group>
  );
};
