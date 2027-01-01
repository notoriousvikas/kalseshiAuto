"use client";

import React from "react";
import { motion } from "framer-motion";
import {
  Play,
  Compass,
  Timer,
  Trophy,
  Wrench,
  Settings,
  HelpCircle,
  Users,
  UserCheck,
  IndianRupee,
  MapPin,
  ChevronRight,
} from "lucide-react";
import { useGameStore } from "@/stores/useGameStore";
import { soundEngine } from "@/game/audio/soundEngine";
import { COMPETITIVE_ARENAS, CompetitiveArenaId, loadArenaGraph } from "@/game/competitive/arenas";

export const MainMenu: React.FC = () => {
  const startGame = useGameStore((s) => s.startGame);
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const money = useGameStore((s) => s.money);
  const vehicleName = useGameStore((s) => s.customization.name);
  const competitiveArena = useGameStore((s) => s.settings.competitiveArena ?? "south_hub");
  const competitiveDurationSec = useGameStore((s) => s.settings.competitiveDurationSec ?? 180);
  const updateSettings = useGameStore((s) => s.updateSettings);

  const handleAction = (fn: () => void) => {
    soundEngine.playMenuClick();
    fn();
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-6 md:p-8 select-none">
      {/* Top Bar: Location + Compact Title + Wallet */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <motion.div
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className="pointer-events-auto flex flex-col gap-1.5"
        >
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-rickshaw-navy/85 border border-white/15 text-white text-xs font-bold backdrop-blur-md shadow-lg w-fit">
            <MapPin className="w-3.5 h-3.5 text-rickshaw-yellow" />
            <span>New Delhi • Connaught Place</span>
          </div>
          <div className="flex items-baseline gap-2.5 pl-1">
            <h1
              className="font-display text-2xl sm:text-4xl tracking-tight text-rickshaw-yellow drop-shadow-[0_3px_0_#0F172A]"
              style={{ WebkitTextStroke: "1px #0F172A" }}
            >
              AUTO <span className="text-rickshaw-orange">KALESH</span>
            </h1>
            <span className="hidden sm:inline text-xs font-semibold text-slate-200 drop-shadow">
              {vehicleName}
            </span>
          </div>
        </motion.div>

        <motion.div
          initial={{ x: 20, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          className="pointer-events-auto flex items-center gap-2"
        >
          <div className="flex items-center gap-1.5 bg-rickshaw-navy/90 border border-rickshaw-yellow/60 px-3.5 py-2 rounded-full shadow-lg backdrop-blur-md">
            <IndianRupee className="w-4 h-4 text-emerald-400" />
            <span className="font-display text-base sm:text-lg text-white">
              {money.toLocaleString()}
            </span>
          </div>
          <button
            onClick={() => handleAction(() => setActiveModal("leaderboard"))}
            className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-rickshaw-navy/90 hover:bg-slate-800 border border-white/15 text-rickshaw-yellow text-xs font-bold shadow-lg backdrop-blur-md transition-colors"
            title="Leaderboard"
          >
            <Trophy className="w-4 h-4" />
            <span className="hidden sm:inline">Ranks</span>
          </button>
          <button
            onClick={() => handleAction(() => setActiveModal("settings"))}
            className="p-2.5 rounded-full bg-rickshaw-navy/90 hover:bg-slate-800 border border-white/15 text-white shadow-lg backdrop-blur-md transition-colors"
            title="Settings"
          >
            <Settings className="w-4 h-4 text-slate-200" />
          </button>
        </motion.div>
      </div>

      {/* Bottom Bar: Left Modes + Right 2x2 Utility Grid (leaves center auto completely unobstructed) */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        {/* Bottom-Left: Orange PLAY NOW + Compact Dark Mode Panels */}
        <motion.div
          initial={{ x: -30, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ delay: 0.08 }}
          className="pointer-events-auto flex flex-col gap-2 w-full sm:w-72"
        >
          <button
            onClick={() => handleAction(() => startGame("free_roam"))}
            className="flex items-center justify-between px-4 py-3 rounded-2xl bg-gradient-to-r from-amber-400 via-orange-400 to-rickshaw-orange text-rickshaw-navy font-display text-xl tracking-wide shadow-[0_4px_0_#0F172A] active:translate-y-0.5 active:shadow-[0_2px_0_#0F172A] transition-all border-2 border-rickshaw-navy"
          >
            <span className="flex items-center gap-2.5">
              <Play className="w-5 h-5 fill-rickshaw-navy" />
              PLAY NOW
            </span>
            <span className="flex items-center gap-1 text-[11px] font-sans font-extrabold bg-rickshaw-navy text-rickshaw-yellow px-2.5 py-1 rounded-full">
              DRIVE <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </button>

          <div className="flex flex-col gap-1.5">
            <button
              onClick={() => handleAction(() => startGame("free_roam"))}
              className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-rickshaw-navy/85 hover:bg-slate-800/95 border border-white/15 text-white text-sm font-bold backdrop-blur-md transition-colors"
            >
              <span className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-emerald-400" />
                Free Roam
              </span>
              <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-emerald-400 font-extrabold">
                Open City <ChevronRight className="w-3 h-3" />
              </span>
            </button>

            <button
              onClick={() => handleAction(() => startGame("passenger_showdown"))}
              className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-gradient-to-r from-rickshaw-navy/95 to-orange-950/90 hover:from-slate-800 hover:to-orange-900/90 border border-rickshaw-orange/70 text-white text-sm font-bold backdrop-blur-md transition-colors"
            >
              <span className="flex items-center gap-2">
                <Users className="w-4 h-4 text-rickshaw-orange" />
                Passenger Showdown
              </span>
              <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-rickshaw-orange font-extrabold">
                5 Autos <ChevronRight className="w-3 h-3" />
              </span>
            </button>

            <button
              onClick={() => handleAction(() => startGame("dash_race"))}
              className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-gradient-to-r from-rickshaw-navy/95 to-amber-950/90 hover:from-slate-800 hover:to-amber-900/90 border border-rickshaw-yellow/70 text-white text-sm font-bold backdrop-blur-md transition-colors"
            >
              <span className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-rickshaw-yellow" />
                Dash Race
              </span>
              <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-rickshaw-yellow font-extrabold">
                5 Autos <ChevronRight className="w-3 h-3" />
              </span>
            </button>

            <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-xl bg-rickshaw-navy/90 border border-white/15 backdrop-blur-md">
              <select
                value={competitiveArena}
                aria-label="Competitive Arena District"
                onChange={(e) => {
                  const id = e.target.value as CompetitiveArenaId;
                  soundEngine.playMenuClick();
                  updateSettings({ competitiveArena: id });
                  if (id !== "south_hub") loadArenaGraph(id).catch(() => {});
                }}
                className="flex-1 min-w-0 bg-slate-900 border border-white/15 text-[11px] font-bold text-white rounded-lg px-2 py-1 focus:outline-none focus:border-rickshaw-yellow"
              >
                {COMPETITIVE_ARENAS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playMenuClick();
                  updateSettings({ competitiveDurationSec: competitiveDurationSec === 60 ? 180 : 60 });
                }}
                className={`px-2 py-1 rounded-lg text-[10px] font-extrabold uppercase shrink-0 border ${
                  competitiveDurationSec === 60
                    ? "bg-rickshaw-orange text-rickshaw-navy border-rickshaw-orange"
                    : "bg-slate-800 text-slate-200 border-white/15"
                }`}
                title="Toggle Showdown Duration (3 min Standard / 1 min Blitz)"
              >
                {competitiveDurationSec === 60 ? "1m Blitz" : "3m Match"}
              </button>
            </div>

            <button
              onClick={() => handleAction(() => startGame("sawaari_challenge"))}
              className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-rickshaw-navy/85 hover:bg-slate-800/95 border border-white/15 text-white text-sm font-bold backdrop-blur-md transition-colors"
            >
              <span className="flex items-center gap-2">
                <Timer className="w-4 h-4 text-rickshaw-orange" />
                Sawaari Challenge
              </span>
              <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-rickshaw-orange font-extrabold">
                5 Min <ChevronRight className="w-3 h-3" />
              </span>
            </button>

            <button
              onClick={() => handleAction(() => startGame("kalesh_race"))}
              className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-rickshaw-navy/85 hover:bg-slate-800/95 border border-white/15 text-white text-sm font-bold backdrop-blur-md transition-colors"
            >
              <span className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-rickshaw-yellow" />
                Kalesh Race
              </span>
              <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-rickshaw-yellow font-extrabold">
                AI Circuit <ChevronRight className="w-3 h-3" />
              </span>
            </button>
          </div>
        </motion.div>

        {/* Bottom-Right: Rounded Dark Utility Grid */}
        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.12 }}
          className="pointer-events-auto grid grid-cols-2 sm:grid-cols-3 gap-2 w-full sm:w-auto"
        >
          <button
            onClick={() => handleAction(() => setActiveModal("characters"))}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rickshaw-navy/90 hover:bg-slate-800 border border-emerald-400/60 text-emerald-300 text-sm font-bold shadow-lg backdrop-blur-md transition-colors"
          >
            <UserCheck className="w-4 h-4" />
            Drivers
          </button>

          <button
            onClick={() => handleAction(() => setActiveModal("garage"))}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rickshaw-navy/90 hover:bg-slate-800 border border-rickshaw-yellow/60 text-rickshaw-yellow text-sm font-bold shadow-lg backdrop-blur-md transition-colors"
          >
            <Wrench className="w-4 h-4" />
            Garage
          </button>

          <button
            onClick={() => handleAction(() => setActiveModal("multiplayer"))}
            className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-rickshaw-navy/90 hover:bg-slate-800 border border-white/15 text-white text-sm font-bold shadow-lg backdrop-blur-md transition-colors"
          >
            <span className="flex items-center gap-2">
              <Users className="w-4 h-4 text-rickshaw-teal" />
              Multiplayer
            </span>
            <span className="text-[10px] bg-emerald-500/20 border border-emerald-400/50 px-1.5 py-0.5 rounded text-emerald-300">
              ONLINE
            </span>
          </button>

          <button
            onClick={() => handleAction(() => setActiveModal("settings"))}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rickshaw-navy/90 hover:bg-slate-800 border border-white/15 text-white text-sm font-bold shadow-lg backdrop-blur-md transition-colors"
          >
            <Settings className="w-4 h-4 text-rickshaw-orange" />
            Settings
          </button>

          <button
            onClick={() => handleAction(() => setActiveModal("how_to_play"))}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rickshaw-navy/90 hover:bg-slate-800 border border-white/15 text-white text-sm font-bold shadow-lg backdrop-blur-md transition-colors"
          >
            <HelpCircle className="w-4 h-4 text-rickshaw-yellow" />
            How to Play
          </button>
        </motion.div>
      </div>
    </div>
  );
};
