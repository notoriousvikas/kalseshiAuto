"use client";

import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { LANDMARK_STOPS } from "@/game/config/platforms";
import { useGameStore } from "@/stores/useGameStore";
import { getPbrTextures } from "./pbrTextures";

function createBannerTex(text: string, bg: string, fg = "#F8FAFC"): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 504, 88);
  ctx.fillStyle = fg;
  ctx.font = "bold 33px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 48);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export const DelhiLandmarks: React.FC<{ castShadows: boolean; isNight: boolean }> = ({
  castShadows,
  isNight,
}) => {
  const beaconRef = useRef<THREE.Mesh>(null);
  const lastCheckRef = useRef(0);
  const textures = useMemo(() => getPbrTextures(), []);

  const airportTex = useMemo(() => createBannerTex("IGI AIRPORT • T3", "#0F172A", "#FACC15"), []);
  const noidaTex = useMemo(() => createBannerTex("NOIDA BORDER • DND", "#1E3A8A", "#FACC15"), []);
  const indiaGateTex = useMemo(() => createBannerTex("INDIA GATE • अमर जवान", "#7C2D12", "#FEF3C7"), []);
  const cpShopTex = useMemo(() => createBannerTex("CONNAUGHT PLACE • ब्लॉक A", "#1B2430", "#F4C420"), []);
  const cpAltTex = useMemo(() => createBannerTex("राजीव चौक बाज़ार • BLOCK B", "#1B2430", "#F4C420"), []);

  // Sculpted India Gate Archway Geometry (real central arch cutout)
  const indiaGateArchGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-7.2, 0);
    shape.lineTo(-2.6, 0);
    shape.lineTo(-2.6, 6.2);
    shape.absarc(0, 6.2, 2.6, Math.PI, 0, true);
    shape.lineTo(2.6, 0);
    shape.lineTo(7.2, 0);
    shape.lineTo(7.2, 12.2);
    shape.lineTo(-7.2, 12.2);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 4.4,
      bevelEnabled: true,
      bevelThickness: 0.16,
      bevelSize: 0.14,
      bevelSegments: 2,
    });
    geo.translate(0, 0, -2.2);
    return geo;
  }, []);

  useFrame((state) => {
    if (beaconRef.current) {
      beaconRef.current.rotation.y += 0.04;
    }

    const elapsed = state.clock.elapsedTime;
    if (elapsed - lastCheckRef.current > 0.5) {
      lastCheckRef.current = elapsed;
      const store = useGameStore.getState();
      if (store.screen !== "playing") return;
      const [px, , pz] = store.telemetry.position;
      for (const stop of LANDMARK_STOPS) {
        if (store.discoveredLandmarks.includes(stop.id)) continue;
        const d = Math.hypot(stop.pos[0] - px, stop.pos[2] - pz);
        if (d < 28) {
          store.discoverLandmark(stop.id, stop.label);
        }
      }
    }
  });

  return (
    <group>
      {/* 1. CONNAUGHT PLACE COLONIAL COLONNADE (Carved clean of block buildings: x = ±12.8, z = -26) */}
      {[-12.8, 12.8].map((cx, sideIdx) => {
        const sign = sideIdx === 0 ? 1 : -1; // faces inward toward x=0 boulevard
        return (
          <group key={`cp-col-${sideIdx}`} position={[cx, 0, -26]}>
            <RigidBody type="fixed" colliders={false}>
              {/* Covers full veranda core AND outer Tuscan columns (up to sign * 3.1m) */}
              <CuboidCollider args={[4.2, 3.8, 20.6]} position={[-sign * 1.1, 3.8, 0]} />
              {/* Sandstone-trimmed Walkable Veranda Platform */}
              <mesh position={[0, 0.11, 0]} receiveShadow>
                <boxGeometry args={[7.8, 0.22, 41.5]} />
                <meshStandardMaterial
                  map={textures?.sidewalkMap ?? null}
                  color="#D6CFC2"
                  roughness={0.86}
                />
              </mesh>
              {/* Recessed Plastered Shopfront Core (NO dark garage box!) */}
              <mesh position={[-sign * 2.2, 3.65, 0]} castShadow={castShadows} receiveShadow>
                <boxGeometry args={[3.4, 7.1, 40]} />
                <meshStandardMaterial
                  map={textures?.plasterWallMap ?? null}
                  color="#EFEADF"
                  roughness={0.82}
                />
              </mesh>
            </RigidBody>

            {/* Classical Cream Tuscan Columns along Veranda */}
            {[-17, -11.3, -5.6, 0, 5.6, 11.3, 17].map((cz, colIdx) => (
              <group key={`col-${colIdx}`} position={[sign * 2.55, 0.22, cz]}>
                <mesh position={[0, 0.28, 0]} receiveShadow>
                  <boxGeometry args={[0.72, 0.56, 0.72]} />
                  <meshStandardMaterial color="#DCD5C6" roughness={0.78} />
                </mesh>
                <mesh position={[0, 2.25, 0]} castShadow={castShadows}>
                  <cylinderGeometry args={[0.24, 0.29, 3.45, 12]} />
                  <meshStandardMaterial color="#F2EDE3" roughness={0.72} />
                </mesh>
                <mesh position={[0, 4.08, 0]}>
                  <boxGeometry args={[0.78, 0.28, 0.78]} />
                  <meshStandardMaterial color="#DCD5C6" roughness={0.78} />
                </mesh>
              </group>
            ))}

            {/* Molded Cornice, Upper Entablature & Rooftop Balustrade */}
            <mesh position={[sign * 0.25, 4.46, 0]} castShadow={castShadows} receiveShadow>
              <boxGeometry args={[6.4, 0.58, 41.2]} />
              <meshStandardMaterial color="#EAE3D5" roughness={0.78} />
            </mesh>
            <mesh position={[sign * 0.35, 7.35, 0]} castShadow={castShadows}>
              <boxGeometry args={[6.6, 0.56, 41.4]} />
              <meshStandardMaterial color="#DCD4C4" roughness={0.82} />
            </mesh>
            {/* Upper Floor Recessed Arched-Feel Facade Band */}
            <mesh position={[sign * 0.1, 5.95, 0]} receiveShadow>
              <boxGeometry args={[5.9, 2.4, 40.2]} />
              <meshStandardMaterial
                map={textures?.facadeMap ?? null}
                color="#E8E1D2"
                roughness={0.8}
                emissive={isNight ? "#FFFFFF" : "#000000"}
                emissiveMap={isNight ? textures?.facadeEmissiveMap ?? null : null}
                emissiveIntensity={isNight ? 0.95 : 0}
              />
            </mesh>

            {/* Warm Glowing Ground-Floor Shopfront Windows & Striped Awnings */}
            {[-14, -4.5, 5, 14].map((wz, wIdx) => (
              <group key={`shopwin-${wIdx}`} position={[-sign * 0.48, 0, wz]}>
                {/* Wooden storefront frame */}
                <mesh position={[0, 1.85, 0]}>
                  <boxGeometry args={[0.14, 2.8, 6.2]} />
                  <meshStandardMaterial color="#2C2622" roughness={0.7} />
                </mesh>
                {/* Lit Shop Interior Boutique Glass (mullions, shelves, sky glare) */}
                <mesh position={[sign * 0.05, 1.88, 0]}>
                  <boxGeometry args={[0.08, 2.35, 5.65]} />
                  <meshStandardMaterial
                    map={textures?.cpShopfrontMap ?? null}
                    emissive={isNight ? "#FFFFFF" : "#000000"}
                    emissiveMap={isNight ? textures?.cpShopfrontEmissiveMap ?? null : null}
                    emissiveIntensity={isNight ? 1.25 : 0}
                    roughness={0.22}
                    metalness={0.32}
                  />
                </mesh>
                {/* Striped Shopfront Awning */}
                <mesh position={[sign * 0.85, 3.25, 0]} rotation={[0, 0, -sign * 0.34]}>
                  <boxGeometry args={[1.65, 0.08, 6.1]} />
                  <meshStandardMaterial
                    map={wIdx % 2 === 0 ? textures?.awningStripTex ?? null : textures?.awningTealTex ?? null}
                    roughness={0.85}
                  />
                </mesh>
              </group>
            ))}

            {/* Heritage Black-and-Gold CP Fascia Signboard */}
            {(sideIdx === 0 ? cpShopTex : cpAltTex) && (
              <mesh
                position={[sign * 3.48, 4.95, 0]}
                rotation={[0, (sign * Math.PI) / 2, 0]}
              >
                <planeGeometry args={[15.5, 1.7]} />
                <meshBasicMaterial map={sideIdx === 0 ? cpShopTex : cpAltTex} />
              </mesh>
            )}
          </group>
        );
      })}

      {/* 2. INDIA GATE MEMORIAL LAWNS & KARTAVYA PATH (Dedicated block x: 9..47, z: 65..103) */}
      <group position={[28, 0, 84]}>
        {/* Manicured Memorial Grass Lawn */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
          <planeGeometry args={[38, 38]} />
          <meshStandardMaterial
            map={textures?.parkLawnMap ?? null}
            roughness={0.94}
          />
        </mesh>
        {/* Red Agra Sandstone Ceremonial Pathway */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-6, 0.032, 0]} receiveShadow>
          <planeGeometry args={[26, 9.5]} />
          <meshStandardMaterial
            map={textures?.sandstoneMap ?? null}
            color="#C98A63"
            roughness={0.88}
          />
        </mesh>
        {/* Shallow Reflecting Pool along Kartavya Path */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-11, 0.042, 0]} receiveShadow>
          <planeGeometry args={[12, 4.8]} />
          <meshStandardMaterial
            color="#2E6B8A"
            roughness={0.14}
            metalness={0.35}
            envMapIntensity={1.5}
          />
        </mesh>
        {/* Low Sandstone Perimeter Border (solid colliders, west entrance stays open!) */}
        <RigidBody type="fixed" colliders={false}>
          {[
            [0, 0.25, -18.8, 38, 0.5, 0.5],
            [0, 0.25, 18.8, 38, 0.5, 0.5],
            [18.8, 0.25, 0, 0.5, 0.5, 38],
          ].map(([bx, by, bz, bw, bh, bd], i) => (
            <React.Fragment key={`ig-wall-${i}`}>
              <CuboidCollider args={[bw / 2, bh / 2, bd / 2]} position={[bx, by, bz]} />
              <mesh position={[bx, by, bz]} receiveShadow>
                <boxGeometry args={[bw, bh, bd]} />
                <meshStandardMaterial map={textures?.sandstoneMap ?? null} roughness={0.88} />
              </mesh>
            </React.Fragment>
          ))}
        </RigidBody>

        {/* Sculpted India Gate Sandstone Archway */}
        <group position={[6, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <RigidBody type="fixed" colliders={false}>
            <CuboidCollider args={[8.4, 0.5, 4.0]} position={[0, 0.45, 0]} />
            <CuboidCollider args={[2.3, 6.8, 2.5]} position={[-4.9, 6.8, 0]} />
            <CuboidCollider args={[2.3, 6.8, 2.5]} position={[4.9, 6.8, 0]} />
            <mesh position={[0, 0.45, 0]} receiveShadow>
              <boxGeometry args={[16.8, 0.9, 8.0]} />
              <meshStandardMaterial map={textures?.sandstoneMap ?? null} color="#A66238" roughness={0.88} />
            </mesh>
            <mesh geometry={indiaGateArchGeo} position={[0, 0.9, 0]} castShadow={castShadows} receiveShadow>
              <meshStandardMaterial map={textures?.sandstoneMap ?? null} color="#D49558" roughness={0.82} />
            </mesh>
            <mesh position={[0, 13.7, 0]} castShadow={castShadows}>
              <boxGeometry args={[15.6, 1.35, 5.4]} />
              <meshStandardMaterial map={textures?.sandstoneMap ?? null} color="#9E572C" roughness={0.86} />
            </mesh>
          </RigidBody>
          {/* Amar Jawan Jyoti Eternal Flame */}
          <mesh position={[0, 1.35, 0]}>
            <boxGeometry args={[1.6, 0.4, 1.6]} />
            <meshStandardMaterial color="#1F2937" roughness={0.8} />
          </mesh>
          <mesh position={[0, 1.95, 0]}>
            <coneGeometry args={[0.32, 0.95, 8]} />
            <meshBasicMaterial color="#FB923C" />
          </mesh>
          {isNight && (
            <pointLight position={[0, 3.2, 2.5]} color="#FDBA74" intensity={18} distance={24} />
          )}
          {indiaGateTex && (
            <mesh position={[0, 13.7, 2.75]}>
              <planeGeometry args={[9.2, 1.25]} />
              <meshBasicMaterial map={indiaGateTex} />
            </mesh>
          )}
        </group>
      </group>

      {/* 3. IGI AIRPORT TERMINAL & ATC TOWER ([-158, 0, 122]) */}
      <group position={[-158, 0, 122]}>
        <RigidBody type="fixed" colliders={false}>
          <CuboidCollider args={[7, 4.5, 13]} position={[0, 4.5, 0]} />
          <CuboidCollider args={[2.2, 12, 2.2]} position={[0, 12, -16]} />
          <mesh position={[0, 4.5, 0]} castShadow={castShadows} receiveShadow>
            <boxGeometry args={[14, 9, 26]} />
            <meshStandardMaterial
              map={textures?.commercialFacadeMap ?? null}
              color="#CBD5E1"
              metalness={0.45}
              roughness={0.32}
              emissive={isNight ? "#FFFFFF" : "#000000"}
              emissiveMap={isNight ? textures?.commercialEmissiveMap ?? null : null}
              emissiveIntensity={isNight ? 0.9 : 0}
            />
          </mesh>
          <mesh position={[0, 9.4, 0]}>
            <boxGeometry args={[16.5, 0.85, 28.5]} />
            <meshStandardMaterial color="#E2E8F0" metalness={0.55} roughness={0.28} />
          </mesh>
          <mesh position={[0, 12, -16]} castShadow={castShadows}>
            <cylinderGeometry args={[1.4, 2.2, 24, 10]} />
            <meshStandardMaterial color="#E2E8F0" roughness={0.52} />
          </mesh>
        </RigidBody>
        <mesh position={[0, 24.5, -16]}>
          <cylinderGeometry args={[3.2, 2.0, 2.4, 12]} />
          <meshStandardMaterial color="#38BDF8" transparent opacity={0.65} roughness={0.12} />
        </mesh>
        <mesh ref={beaconRef} position={[0, 26.2, -16]}>
          <boxGeometry args={[2.8, 0.3, 0.3]} />
          <meshBasicMaterial color="#EF4444" />
        </mesh>
        {airportTex && (
          <mesh position={[7.1, 7.2, 0]} rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[12, 2.2]} />
            <meshBasicMaterial map={airportTex} />
          </mesh>
        )}
      </group>

      {/* 4. NOIDA BORDER DND TOLL GANTRY ([148, 0, 0]) — solid side piers, open carriageway! */}
      <group position={[148, 0, 0]}>
        <RigidBody type="fixed" colliders={false}>
          <CuboidCollider args={[0.58, 3.2, 0.78]} position={[-7.5, 3.2, 0]} />
          <CuboidCollider args={[0.58, 3.2, 0.78]} position={[7.5, 3.2, 0]} />
          <mesh position={[-7.5, 3.2, 0]} castShadow={castShadows}>
            <boxGeometry args={[1.1, 6.4, 1.5]} />
            <meshStandardMaterial color="#1E3A8A" roughness={0.5} metalness={0.25} />
          </mesh>
          <mesh position={[7.5, 3.2, 0]} castShadow={castShadows}>
            <boxGeometry args={[1.1, 6.4, 1.5]} />
            <meshStandardMaterial color="#1E3A8A" roughness={0.5} metalness={0.25} />
          </mesh>
        </RigidBody>
        <mesh position={[0, 6.2, 0]} castShadow={castShadows}>
          <boxGeometry args={[16.2, 1.85, 1.65]} />
          <meshStandardMaterial color="#1E3A8A" roughness={0.48} metalness={0.25} />
        </mesh>
        {noidaTex && (
          <mesh position={[0, 6.2, -0.86]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[12, 1.6]} />
            <meshBasicMaterial map={noidaTex} />
          </mesh>
        )}
      </group>
    </group>
  );
};
