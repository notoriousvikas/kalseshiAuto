"use client";

import React, { useEffect } from "react";
import dynamic from "next/dynamic";
import { useGameStore } from "@/stores/useGameStore";
import { attachKeyboardListeners } from "@/game/controls/inputState";
import { soundEngine } from "@/game/audio/soundEngine";
import { memeAudioEngine } from "@/game/audio/memeAudioEngine";
import { MainMenu } from "@/game/ui/MainMenu";
import { GameHUD } from "@/game/ui/GameHUD";
import { PauseMenu } from "@/game/ui/PauseMenu";
import { Modals } from "@/game/ui/Modals";
import { CityMapModal } from "@/game/ui/CityMapModal";
import { CharacterSelectModal } from "@/game/ui/CharacterSelectModal";
import { getCityLayout } from "@/game/world/cityGenerator";
import { AiDebugOverlay } from "@/game/ui/AiDebugOverlay";
import { DevTelemetryOverlay } from "@/game/ui/DevTelemetryOverlay";
import { MobileControls } from "@/game/ui/MobileControls";
import { GameErrorBoundary } from "@/components/GameErrorBoundary";
import { RideBookingOverlay } from "@/game/ui/RideBookingOverlay";
import { CompetitiveHUD } from "@/game/ui/CompetitiveHUD";
import { MultiplayerHUD } from "@/game/ui/MultiplayerHUD";
import { useMultiplayerStore } from "@/multiplayer/socketClient";

const GameCanvas = dynamic(
  () => import("@/game/engine/GameCanvas").then((mod) => mod.GameCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 bg-rickshaw-dark flex flex-col items-center justify-center text-white z-50">
        <div className="w-16 h-16 border-4 border-rickshaw-yellow border-t-transparent rounded-full animate-spin mb-4" />
        <h2 className="font-display text-2xl text-rickshaw-yellow tracking-wider">
          STARTING AUTO KALESH...
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Warming up the 2-stroke engine
        </p>
      </div>
    ),
  }
);

export const GameRoot: React.FC = () => {
  const screen = useGameStore((s) => s.screen);
  const sfxEnabled = useGameStore((s) => s.settings.sfxEnabled);
  const sfxVolume = useGameStore((s) => s.settings.sfxVolume);
  const ambienceVolume = useGameStore((s) => s.settings.ambienceVolume);
  const weather = useGameStore((s) => s.settings.weather);
  const memeVoiceEnabled = useGameStore((s) => s.settings.memeVoiceEnabled);
  const audioPack = useGameStore((s) => s.settings.audioPack ?? "memes");
  const masterVolume = useGameStore((s) => s.settings.masterVolume);

  // Sync audio & meme subtitle listener
  useEffect(() => {
    soundEngine.configure(sfxEnabled, masterVolume, sfxVolume, ambienceVolume);
    soundEngine.updateAmbience(screen === "playing", weather === "rain");
    memeAudioEngine.configure(sfxEnabled, memeVoiceEnabled, masterVolume, sfxVolume, audioPack);
    if (screen === "playing") {
      soundEngine.playEngineStart();
    }
  }, [sfxEnabled, memeVoiceEnabled, masterVolume, sfxVolume, ambienceVolume, audioPack, screen, weather]);

  // Auto-pause single-player cleanly on tab switch (never pauses live multiplayer matches!)
  useEffect(() => {
    const onVis = () => {
      if (!document.hidden) return;
      const state = useGameStore.getState();
      if (state.screen === "playing" && !useMultiplayerStore.getState().room) {
        soundEngine.stopEngine();
        memeAudioEngine.stopActiveClip();
        state.pauseGame();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    memeAudioEngine.setSubtitleListener((item) => {
      useGameStore.getState().setSubtitle(item);
    });
    return () => memeAudioEngine.setSubtitleListener(null);
  }, []);

  // Attach keyboard controls & prevent page scrolling
  useEffect(() => {
    let noticeTimer: ReturnType<typeof setTimeout> | null = null;
    const showNotice = (msg: string) => {
      useGameStore.getState().setFootNotice(msg);
      if (noticeTimer) clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => {
        useGameStore.getState().setFootNotice(null);
        noticeTimer = null;
      }, 2200);
    };

    const detach = attachKeyboardListeners({
      onTogglePause: () => {
        const state = useGameStore.getState();
        if (state.activeModal !== "none") {
          state.setActiveModal("none");
          return;
        }
        if (state.screen === "playing") {
          soundEngine.stopEngine();
          memeAudioEngine.stopActiveClip();
          state.pauseGame();
        } else if (state.screen === "paused") {
          state.resumeGame();
        }
      },
      onToggleMap: () => {
        const state = useGameStore.getState();
        if (state.screen !== "playing") return;
        state.setActiveModal(state.activeModal === "map" ? "none" : "map");
      },
      onToggleVehicle: () => {
        const state = useGameStore.getState();
        if (
          state.screen !== "playing" ||
          state.mode === "kalesh_race" ||
          state.mode === "passenger_showdown" ||
          state.mode === "dash_race"
        ) return;
        const [rx, , rz] = state.telemetry.position;
        if (!state.isOnFoot) {
          if (state.telemetry.speedKmh > 12) {
            showNotice("Slow down to exit the auto!");
            return;
          }
          const yaw = state.telemetry.rotationY;
          const exitX = rx + Math.cos(yaw) * 1.45;
          const exitZ = rz - Math.sin(yaw) * 1.45;
          state.setOnFoot(true, [exitX, 0.1, exitZ]);
        } else {
          const [fx, , fz] = state.footPosition;
          const dist = Math.hypot(fx - rx, fz - rz);
          if (dist <= 4.8) {
            state.setOnFoot(false);
          } else {
            showNotice("Walk closer to the auto to enter!");
          }
        }
      },
      onToggleAiDebug: () => {
        useGameStore.getState().toggleAiDebug();
      },
      onToggleDevTelemetry: () => {
        useGameStore.getState().toggleDevTelemetry();
      },
      onCycleCamera: () => {
        useGameStore.getState().cycleCamera();
      },
      onHornStart: () => {
        const hornType = useGameStore.getState().customization.hornType;
        soundEngine.startHorn(hornType);
        memeAudioEngine.trigger("horn");
      },
      onHornEnd: () => {
        soundEngine.stopHorn();
      },
      onInteract: () => {
        const state = useGameStore.getState();
        const ride = state.activeRide;
        const activePos = state.isOnFoot ? state.footPosition : state.telemetry.position;
        if (ride) {
          const targetPos =
            ride.status === "to_pickup" ? ride.pickupPos : ride.dropoffPos;
          const dist = Math.hypot(
            targetPos[0] - activePos[0],
            targetPos[2] - activePos[2]
          );
          if (dist <= 10) {
            soundEngine.playInteract();
            if (ride.status === "to_pickup") state.pickupPassenger();
            else state.completeDropoff();
            return;
          }
        }
        if (state.isOnFoot) {
          const layout = getCityLayout();
          const nearStall = layout.props.find(
            (p) =>
              (p.kind === "chai_stall" || p.kind === "food_cart") &&
              Math.hypot(p.x - state.footPosition[0], p.z - state.footPosition[2]) <= 4.5
          );
          if (nearStall) {
            if (state.healVehicle(25, 20)) {
              soundEngine.playInteract();
              showNotice("Cutting Chai (₹20)! +25 Auto HP & Full Stamina");
            } else {
              showNotice("Need ₹20 for Cutting Chai!");
            }
          }
        }
      },
      isGameplayActive: () => useGameStore.getState().screen === "playing",
    });

    return () => {
      if (noticeTimer) clearTimeout(noticeTimer);
      detach();
    };
  }, []);

  // Sawaari Challenge & ride countdown timer (clamped dt + tab-switch safe)
  useEffect(() => {
    if (screen !== "playing") return;
    let last = performance.now();
    const onVis = () => {
      last = performance.now();
    };
    document.addEventListener("visibilitychange", onVis);
    const interval = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.5, Math.max(0, (now - last) / 1000));
      last = now;
      if (!document.hidden) {
        useGameStore.getState().tickTimer(dt);
      }
    }, 250);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      clearInterval(interval);
    };
  }, [screen]);

  // Ride request spawner when idle in gameplay (Free Roam & Sawaari Challenge only)
  useEffect(() => {
    if (screen !== "playing") return;
    const isSoloMode = (m: string) => m === "free_roam" || m === "sawaari_challenge";
    const initial = setTimeout(() => {
      const s = useGameStore.getState();
      if (isSoloMode(s.mode) && !useMultiplayerStore.getState().room) s.spawnRideRequest();
    }, 2200);

    const spawner = setInterval(() => {
      const s = useGameStore.getState();
      if (
        s.screen === "playing" &&
        isSoloMode(s.mode) &&
        !useMultiplayerStore.getState().room &&
        !s.pendingRequest &&
        !s.activeRide
      ) {
        s.spawnRideRequest();
      }
    }, 5500);

    return () => {
      clearTimeout(initial);
      clearInterval(spawner);
    };
  }, [screen]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-rickshaw-dark">
      <GameErrorBoundary>
        <GameCanvas />
      </GameErrorBoundary>

      {screen === "menu" && <MainMenu />}
      {screen === "playing" && (
        <>
          <GameHUD />
          <CompetitiveHUD />
          <MultiplayerHUD />
          <RideBookingOverlay />
          <AiDebugOverlay />
          <DevTelemetryOverlay />
          <MobileControls />
        </>
      )}
      {screen === "paused" && <PauseMenu />}
      <Modals />
      <CharacterSelectModal />
      <CityMapModal />
    </main>
  );
};
