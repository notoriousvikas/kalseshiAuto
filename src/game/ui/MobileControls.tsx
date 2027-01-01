"use client";

import React, { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Flame, Volume2 } from "lucide-react";
import { inputState } from "@/game/controls/inputState";
import { soundEngine } from "@/game/audio/soundEngine";
import { useGameStore } from "@/stores/useGameStore";

export const MobileControls: React.FC = () => {
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const mobilePref = useGameStore((s) => s.settings.mobileControls);
  const hornType = useGameStore((s) => s.customization.hornType);
  const activeRide = useGameStore((s) => s.activeRide);
  const isOnFoot = useGameStore((s) => s.isOnFoot);
  const playerPos = useGameStore((s) => s.telemetry.position);
  const pickupPassenger = useGameStore((s) => s.pickupPassenger);
  const completeDropoff = useGameStore((s) => s.completeDropoff);

  useEffect(() => {
    const hasTouch = "ontouchstart" in window || navigator.maxTouchPoints > 0;
    setIsTouchDevice(hasTouch);
  }, []);

  const show =
    mobilePref === "always" || (mobilePref === "auto" && isTouchDevice);

  if (!show) return null;

  type BooleanInputKey =
    | "forward"
    | "backward"
    | "left"
    | "right"
    | "handbrake"
    | "jump"
    | "crouch"
    | "nitro"
    | "horn"
    | "interact"
    | "hazards"
    | "recover";

  const bindHold = (key: BooleanInputKey) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      inputState[key] = true;
    },
    onPointerUp: () => {
      inputState[key] = false;
    },
    onPointerLeave: () => {
      inputState[key] = false;
    },
    onPointerCancel: () => {
      inputState[key] = false;
    },
  });

  return (
    <div className="fixed inset-x-0 bottom-4 z-20 px-4 flex items-end justify-between pointer-events-none select-none">
      {/* Left: Steering */}
      <div className="flex gap-3 pointer-events-auto">
        <button
          {...bindHold("left")}
          className="w-16 h-16 rounded-2xl bg-rickshaw-navy/85 border-2 border-rickshaw-yellow/70 text-rickshaw-yellow flex items-center justify-center active:scale-95"
        >
          <ArrowLeft className="w-8 h-8" />
        </button>
        <button
          {...bindHold("right")}
          className="w-16 h-16 rounded-2xl bg-rickshaw-navy/85 border-2 border-rickshaw-yellow/70 text-rickshaw-yellow flex items-center justify-center active:scale-95"
        >
          <ArrowRight className="w-8 h-8" />
        </button>
      </div>

      {/* Right: Interact, Horn, Nitro, Brake, Gas */}
      <div className="flex items-end gap-2.5 pointer-events-auto">
        {activeRide && (() => {
          const targetPos =
            activeRide.status === "to_pickup" ? activeRide.pickupPos : activeRide.dropoffPos;
          const dist = Math.hypot(
            targetPos[0] - playerPos[0],
            targetPos[2] - playerPos[2]
          );
          if (dist > 10) return null;
          return (
            <button
              onPointerDown={(e) => {
                e.preventDefault();
                if (activeRide.status === "to_pickup") pickupPassenger();
                else completeDropoff();
              }}
              className="px-3 h-12 rounded-xl bg-emerald-400 border-2 border-rickshaw-navy text-rickshaw-navy font-display text-xs flex items-center justify-center active:scale-95 animate-pulse"
            >
              {activeRide.status === "to_pickup" ? "PICKUP" : "DROP"}
            </button>
          );
        })()}
        <button
          onPointerDown={(e) => {
            e.preventDefault();
            inputState.horn = true;
            soundEngine.startHorn(hornType);
          }}
          onPointerUp={() => {
            inputState.horn = false;
            soundEngine.stopHorn();
          }}
          onPointerLeave={() => {
            inputState.horn = false;
            soundEngine.stopHorn();
          }}
          className="w-12 h-12 rounded-xl bg-rickshaw-navy/85 border border-rickshaw-teal text-rickshaw-teal flex items-center justify-center active:scale-95"
        >
          <Volume2 className="w-5 h-5" />
        </button>

        {isOnFoot && (
          <button
            {...bindHold("jump")}
            className="w-14 h-14 rounded-2xl bg-emerald-500/85 border-2 border-white text-white font-display text-xs flex items-center justify-center active:scale-95"
          >
            JUMP
          </button>
        )}

        <button
          {...bindHold("nitro")}
          className="w-14 h-14 rounded-xl bg-sky-500/80 border-2 border-white text-white flex items-center justify-center active:scale-95"
        >
          <Flame className="w-6 h-6" />
        </button>

        <button
          {...bindHold("backward")}
          className="w-14 h-16 rounded-2xl bg-red-600/85 border-2 border-white/60 text-white font-display text-xs flex items-center justify-center active:scale-95"
        >
          BRAKE
        </button>

        <button
          {...bindHold("forward")}
          className="w-16 h-20 rounded-2xl bg-rickshaw-yellow/95 border-2 border-rickshaw-navy text-rickshaw-navy font-display text-sm flex items-center justify-center active:scale-95"
        >
          GAS
        </button>
      </div>
    </div>
  );
};
