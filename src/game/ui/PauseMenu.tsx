"use client";

import React from "react";
import { Play, RotateCcw, Settings, Home, Wrench, Camera, Sunrise, Sun, Sunset, Moon, CloudRain } from "lucide-react";
import { useGameStore } from "@/stores/useGameStore";
import { soundEngine } from "@/game/audio/soundEngine";

export const PauseMenu: React.FC = () => {
  const resumeGame = useGameStore((s) => s.resumeGame);
  const restartGame = useGameStore((s) => s.restartGame);
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const damage = useGameStore((s) => s.damage);
  const money = useGameStore((s) => s.money);
  const repairVehicle = useGameStore((s) => s.repairVehicle);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const cycleCamera = useGameStore((s) => s.cycleCamera);
  const timeOfDay = useGameStore((s) => s.settings.timeOfDay);
  const weather = useGameStore((s) => s.settings.weather);
  const updateSettings = useGameStore((s) => s.updateSettings);

  const repairCost = Math.max(25, (100 - damage.health) * 2);

  const act = (fn: () => void) => {
    soundEngine.playMenuClick();
    fn();
  };

  return (
    <div className="fixed inset-0 z-30 bg-rickshaw-dark/75 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-rickshaw-navy border-2 border-rickshaw-yellow rounded-3xl p-6 shadow-2xl text-center max-h-[92vh] overflow-y-auto">
        <h2 className="font-display text-3xl text-rickshaw-yellow mb-1">
          PAUSED
        </h2>
        <p className="text-sm text-slate-400 mb-4">
          Quick camera, weather &amp; controls live here!
        </p>

        {/* Quick Camera, Lighting & Weather Bar (moved off main HUD!) */}
        <div className="grid grid-cols-3 gap-2 mb-4">
          <button
            onClick={() => act(cycleCamera)}
            className="flex flex-col items-center gap-1 py-2 rounded-xl bg-slate-900/90 border border-white/15 hover:border-rickshaw-teal text-[10px] font-bold uppercase text-slate-200"
          >
            <Camera className="w-4 h-4 text-rickshaw-teal" />
            {cameraMode === "first_person" ? "First Person" : "Chase Cam"}
          </button>
          <button
            onClick={() =>
              act(() =>
                updateSettings({
                  timeOfDay:
                    timeOfDay === "morning"
                      ? "day"
                      : timeOfDay === "day"
                      ? "sunset"
                      : timeOfDay === "sunset"
                      ? "night"
                      : "morning",
                })
              )
            }
            className="flex flex-col items-center gap-1 py-2 rounded-xl bg-slate-900/90 border border-white/15 hover:border-amber-400 text-[10px] font-bold uppercase text-slate-200"
          >
            {timeOfDay === "morning" && <Sunrise className="w-4 h-4 text-amber-300" />}
            {timeOfDay === "day" && <Sun className="w-4 h-4 text-amber-400" />}
            {timeOfDay === "sunset" && <Sunset className="w-4 h-4 text-orange-400" />}
            {timeOfDay === "night" && <Moon className="w-4 h-4 text-sky-300" />}
            {timeOfDay}
          </button>
          <button
            onClick={() => act(() => updateSettings({ weather: weather === "clear" ? "rain" : "clear" }))}
            className={`flex flex-col items-center gap-1 py-2 rounded-xl border text-[10px] font-bold uppercase ${
              weather === "rain"
                ? "bg-sky-500/30 border-sky-400 text-sky-200"
                : "bg-slate-900/90 border-white/15 text-slate-200"
            }`}
          >
            <CloudRain className="w-4 h-4 text-sky-300" />
            {weather === "rain" ? "Rain" : "Clear"}
          </button>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            onClick={() => act(resumeGame)}
            className="flex items-center justify-center gap-2 py-3 rounded-xl bg-rickshaw-yellow text-rickshaw-navy font-display text-lg hover:bg-amber-300 transition-colors"
          >
            <Play className="w-5 h-5 fill-rickshaw-navy" />
            RESUME
          </button>

          {damage.health < 100 && (
            <button
              disabled={money < repairCost}
              onClick={() => act(() => repairVehicle(repairCost))}
              className="flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 disabled:opacity-40 font-bold hover:bg-emerald-500/30 transition-colors text-sm"
            >
              <Wrench className="w-4 h-4 text-emerald-400" />
              Repair Auto ({damage.health}% HP) • ₹{repairCost}
            </button>
          )}

          <button
            onClick={() => act(restartGame)}
            className="flex items-center justify-center gap-2 py-2.5 rounded-xl bg-rickshaw-teal/20 border border-rickshaw-teal/50 text-white font-bold hover:bg-rickshaw-teal/35 transition-colors text-sm"
          >
            <RotateCcw className="w-4 h-4 text-rickshaw-teal" />
            Restart Mission
          </button>

          <button
            onClick={() => act(() => setActiveModal("settings"))}
            className="flex items-center justify-center gap-2 py-2.5 rounded-xl bg-white/5 border border-white/15 text-white font-bold hover:bg-white/10 transition-colors text-sm"
          >
            <Settings className="w-4 h-4 text-rickshaw-orange" />
            Settings
          </button>

          <button
            onClick={() => act(returnToMenu)}
            className="flex items-center justify-center gap-2 py-2.5 rounded-xl bg-red-500/20 border border-red-500/40 text-red-200 font-bold hover:bg-red-500/30 transition-colors text-sm"
          >
            <Home className="w-4 h-4" />
            Main Menu
          </button>
        </div>

        {/* Clean Controls Reference (moved off main HUD!) */}
        <div className="mt-4 pt-3 border-t border-white/10 text-left">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-2 text-center">
            Controls
          </p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-300">
            <span><strong className="text-rickshaw-yellow">WASD / Arrows</strong> Drive / Walk</span>
            <span><strong className="text-rickshaw-orange">Shift</strong> Nitro / Sprint</span>
            <span><strong className="text-rickshaw-yellow">Space</strong> Drift / Jump</span>
            <span><strong className="text-sky-300">F</strong> Enter / Exit Auto</span>
            <span><strong className="text-emerald-400">E</strong> Pickup / Chai</span>
            <span><strong className="text-rickshaw-teal">H / J</strong> Horn / Hazards</span>
            <span><strong className="text-rickshaw-teal">M / C</strong> Map / Camera</span>
            <span><strong className="text-slate-200">R</strong> Recover Auto</span>
            <span><strong className="text-slate-400">F3</strong> AI Debug</span>
            <span><strong className="text-slate-400">F4</strong> FPS / Telemetry</span>
          </div>
        </div>
      </div>
    </div>
  );
};
