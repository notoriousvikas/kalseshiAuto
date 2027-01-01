"use client";

import React, { Suspense, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Check, UserCheck, X } from "lucide-react";
import { CHARACTER_CATALOG, CharacterId } from "@/game/characters/characterCatalog";
import { CharacterAnimMode, RiggedCharacter } from "@/game/vehicles/RiggedCharacter";
import { useGameStore } from "@/stores/useGameStore";
import { soundEngine } from "@/game/audio/soundEngine";

export const CharacterSelectModal: React.FC = () => {
  const activeModal = useGameStore((s) => s.activeModal);
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const selectedCharacter = useGameStore((s) => s.selectedCharacter);
  const setSelectedCharacter = useGameStore((s) => s.setSelectedCharacter);
  const [previewAnim, setPreviewAnim] = useState<CharacterAnimMode>("idle");

  if (activeModal !== "characters") return null;

  const activeProfile =
    CHARACTER_CATALOG.find((c) => c.id === selectedCharacter) ?? CHARACTER_CATALOG[0];

  const handleSelect = (id: CharacterId) => {
    soundEngine.playMenuClick();
    setSelectedCharacter(id);
  };

  return (
    <div className="fixed inset-0 z-40 bg-rickshaw-dark/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-4xl bg-rickshaw-navy border-2 border-rickshaw-yellow/80 rounded-3xl p-5 sm:p-6 shadow-2xl text-white flex flex-col gap-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <UserCheck className="w-6 h-6 text-rickshaw-yellow" />
            <div>
              <h2 className="font-display text-2xl text-rickshaw-yellow uppercase tracking-wide">
                SELECT DRIVER
              </h2>
              <p className="text-xs text-slate-400">
                Drag 3D preview to rotate • Choose your Delhi auto pilot
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              soundEngine.playMenuClick();
              setActiveModal("none");
            }}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          {/* Left: Live 3D Character Preview */}
          <div className="md:col-span-5 flex flex-col gap-3">
            <div className="relative h-72 sm:h-80 rounded-2xl overflow-hidden bg-gradient-to-b from-slate-800 via-slate-900 to-rickshaw-dark border border-white/15">
              <Canvas camera={{ position: [0, 1.35, 3.1], fov: 42 }}>
                <ambientLight intensity={0.75} />
                <directionalLight position={[3, 5, 4]} intensity={1.8} color="#FFFBEB" />
                <directionalLight position={[-3, 2, -2]} intensity={0.8} color="#38BDF8" />
                <Suspense fallback={null}>
                  <group position={[0, -0.86, 0]}>
                    <RiggedCharacter
                      mode={previewAnim}
                      characterId={selectedCharacter}
                      castShadow={false}
                    />
                  </group>
                </Suspense>
                <OrbitControls
                  enablePan={false}
                  enableZoom={false}
                  target={[0, 0.05, 0]}
                  minPolarAngle={Math.PI / 3}
                  maxPolarAngle={Math.PI / 1.8}
                />
              </Canvas>

              <div className="absolute bottom-2.5 inset-x-2.5 flex justify-center gap-1.5">
                {(["idle", "walk", "run", "celebrate"] as CharacterAnimMode[]).map((anim) => (
                  <button
                    key={anim}
                    onClick={() => {
                      soundEngine.playMenuClick();
                      setPreviewAnim(anim);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase transition-colors ${
                      previewAnim === anim
                        ? "bg-rickshaw-yellow text-rickshaw-navy"
                        : "bg-slate-900/80 text-slate-300 border border-white/10 hover:bg-slate-800"
                    }`}
                  >
                    {anim === "celebrate" ? "Dance" : anim}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-slate-900/70 border border-white/10 rounded-2xl p-3.5">
              <div className="flex items-center justify-between mb-1">
                <span className="font-display text-xl text-rickshaw-yellow">
                  {activeProfile.name}
                </span>
                <span
                  className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full text-slate-950"
                  style={{ backgroundColor: activeProfile.badgeColor }}
                >
                  {activeProfile.role}
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed mb-2">
                {activeProfile.description}
              </p>
              <p className="text-[11px] italic text-rickshaw-teal">
                &ldquo;{activeProfile.personalityLine}&rdquo;
              </p>
            </div>
          </div>

          {/* Right: Character Cards */}
          <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3 content-start">
            {CHARACTER_CATALOG.map((char) => {
              const isSelected = char.id === selectedCharacter;
              return (
                <button
                  key={char.id}
                  onClick={() => handleSelect(char.id)}
                  className={`text-left p-4 rounded-2xl border-2 transition-all flex flex-col justify-between gap-2 ${
                    isSelected
                      ? "bg-rickshaw-yellow/15 border-rickshaw-yellow shadow-lg"
                      : "bg-slate-900/60 border-white/10 hover:border-white/30 hover:bg-slate-800/70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-lg text-white">{char.name}</h3>
                      <span
                        className="inline-block text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full text-slate-950 mt-0.5"
                        style={{ backgroundColor: char.badgeColor }}
                      >
                        {char.role}
                      </span>
                    </div>
                    {isSelected && (
                      <div className="w-6 h-6 rounded-full bg-rickshaw-yellow text-rickshaw-navy flex items-center justify-center shrink-0">
                        <Check className="w-4 h-4 stroke-[3]" />
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-slate-300 line-clamp-3">{char.description}</p>
                </button>
              );
            })}

            <div className="sm:col-span-2 pt-2 flex justify-end">
              <button
                onClick={() => {
                  soundEngine.playMenuClick();
                  setActiveModal("none");
                }}
                className="px-6 py-2.5 rounded-xl bg-rickshaw-yellow text-rickshaw-navy font-display text-base hover:bg-amber-300 transition-colors"
              >
                CONFIRM DRIVER
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
