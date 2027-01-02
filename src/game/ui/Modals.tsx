"use client";

import React, { useEffect, useState } from "react";
import { X, Wrench, Volume2, Monitor, HelpCircle, Users, IndianRupee, ArrowUpCircle, Trophy } from "lucide-react";
import { useGameStore } from "@/stores/useGameStore";
import { soundEngine } from "@/game/audio/soundEngine";
import { useMultiplayerStore, MultiplayerRoom } from "@/multiplayer/socketClient";
import { VehicleCustomization, VehicleUpgrades } from "@/types/game";
import { VEHICLE_BASE_STATS } from "@/game/config/constants";
import { CHARACTER_CATALOG } from "@/game/characters/characterCatalog";
import { COMPETITIVE_ARENAS, CompetitiveArenaId, loadArenaGraph } from "@/game/competitive/arenas";

const BODY_COLORS = ["#0E8A3E", "#16A34A", "#0EA5E9", "#EAB308", "#F97316", "#1E293B"];
const ROOF_COLORS = ["#F5B800", "#FACC15", "#F97316", "#14B8A6", "#F8FAFC", "#111827"];

const AUTO_VARIANTS: Array<{
  label: string;
  bodyColor: string;
  roofColor: string;
  wheelStyle: VehicleCustomization["wheelStyle"];
  sticker: VehicleCustomization["sticker"];
  accessory: VehicleCustomization["accessory"];
}> = [
  { label: "Classic Delhi CNG", bodyColor: "#0E8A3E", roofColor: "#F5B800", wheelStyle: "classic", sticker: "horn_ok_please", accessory: "marigold_garland" },
  { label: "Electric Delhi", bodyColor: "#0EA5E9", roofColor: "#F8FAFC", wheelStyle: "sport", sticker: "mera_bharat", accessory: "taxi_top" },
  { label: "Decorated Street", bodyColor: "#F97316", roofColor: "#FACC15", wheelStyle: "desi_gold", sticker: "boss_no_1", accessory: "marigold_garland" },
  { label: "Premium Custom", bodyColor: "#1E293B", roofColor: "#14B8A6", wheelStyle: "sport", sticker: "boss_no_1", accessory: "spoiler" },
  { label: "Old Weathered", bodyColor: "#15803D", roofColor: "#CA8A04", wheelStyle: "classic", sticker: "horn_ok_please", accessory: "none" },
  { label: "Festival Edition", bodyColor: "#EC4899", roofColor: "#FACC15", wheelStyle: "desi_gold", sticker: "mera_bharat", accessory: "marigold_garland" },
];

export const Modals: React.FC = () => {
  const activeModal = useGameStore((s) => s.activeModal);
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const screen = useGameStore((s) => s.screen);
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  const restartGame = useGameStore((s) => s.restartGame);
  const sessionEarnings = useGameStore((s) => s.sessionEarnings);
  const mode = useGameStore((s) => s.mode);
  const racePosition = useGameStore((s) => s.racePosition);
  const raceElapsed = useGameStore((s) => s.raceElapsed);
  const racePrize = useGameStore((s) => s.racePrize);
  const raceStandings = useGameStore((s) => s.raceStandings);
  const competitiveSnapshot = useGameStore((s) => s.competitiveSnapshot);
  const failureReason = useGameStore((s) => s.failureReason);
  const ridesCompleted = useGameStore((s) => s.ridesCompleted);

  const money = useGameStore((s) => s.money);
  const discoveredLandmarks = useGameStore((s) => s.discoveredLandmarks);
  const selectedCharacter = useGameStore((s) => s.selectedCharacter);
  const damage = useGameStore((s) => s.damage);
  const customization = useGameStore((s) => s.customization);
  const upgrades = useGameStore((s) => s.upgrades);
  const settings = useGameStore((s) => s.settings);
  const updateCustomization = useGameStore((s) => s.updateCustomization);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const upgradeStat = useGameStore((s) => s.upgradeStat);
  const repairVehicle = useGameStore((s) => s.repairVehicle);
  const resetProgress = useGameStore((s) => s.resetProgress);
  const [confirmReset, setConfirmReset] = useState(false);

  // Hooks placed BEFORE any early return (fixes React Rules of Hooks crash on summary transition!)
  const [joinCode, setJoinCode] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);
  const [roomMode, setRoomMode] = useState<MultiplayerRoom["mode"]>("passenger_showdown");
  const [lbEntries, setLbEntries] = useState<
    Array<{ id: string; playerName: string; autoName: string; mode: string; score: number }>
  >([]);
  const [lbStorage, setLbStorage] = useState("local_json");
  const [lbLoading, setLbLoading] = useState(false);

  const mpRoom = useMultiplayerStore((s) => s.room);
  const mpPlayerId = useMultiplayerStore((s) => s.playerId);
  const mpConnected = useMultiplayerStore((s) => s.connected);
  const mpReconnecting = useMultiplayerStore((s) => s.reconnecting);
  const mpPingMs = useMultiplayerStore((s) => s.pingMs);
  const mpError = useMultiplayerStore((s) => s.error);
  const mpName = useMultiplayerStore((s) => s.playerName);
  const setMpName = useMultiplayerStore((s) => s.setPlayerName);
  const mpConnect = useMultiplayerStore((s) => s.connect);
  const createRoom = useMultiplayerStore((s) => s.createRoom);
  const joinRoom = useMultiplayerStore((s) => s.joinRoom);
  const toggleReady = useMultiplayerStore((s) => s.toggleReady);
  const setMpMode = useMultiplayerStore((s) => s.setMode);
  const startMatch = useMultiplayerStore((s) => s.startMatch);
  const leaveRoom = useMultiplayerStore((s) => s.leaveRoom);

  useEffect(() => {
    if (activeModal === "multiplayer") {
      mpConnect();
    }
  }, [activeModal, mpConnect]);

  useEffect(() => {
    if (activeModal !== "leaderboard") return;
    setLbLoading(true);
    fetch("/api/leaderboard")
      .then((r) => r.json())
      .then((data) => {
        setLbEntries(Array.isArray(data.entries) ? data.entries : []);
        if (data.storage) setLbStorage(data.storage);
      })
      .catch(() => {})
      .finally(() => setLbLoading(false));
  }, [activeModal]);

  const close = () => {
    soundEngine.playMenuClick();
    setActiveModal("none");
  };

  if (screen === "summary") {
    const isTimeout = failureReason === "race_timeout" || failureReason === "dash_timeout";
    const isShowdown = mode === "passenger_showdown";
    const isDashRace = mode === "dash_race";
    const compList = competitiveSnapshot.competitors;
    const compPlayer = compList.find((c) => c.isPlayer);
    return (
      <div className="fixed inset-0 z-40 bg-rickshaw-dark/85 backdrop-blur-md flex items-center justify-center p-4">
        <div
          className={`w-full max-w-lg bg-rickshaw-navy border-2 rounded-3xl p-6 text-center shadow-2xl ${
            isTimeout ? "border-red-500" : "border-rickshaw-yellow"
          }`}
        >
          <h2
            className={`font-display text-3xl mb-1.5 ${
              isTimeout ? "text-red-400" : "text-rickshaw-yellow"
            }`}
          >
            {isTimeout
              ? "RACE TIME EXPIRED!"
              : isShowdown
              ? competitiveSnapshot.playerRank === 1
                ? "SHOWDOWN CHAMPION!"
                : `FINISHED #${competitiveSnapshot.playerRank}!`
              : isDashRace
              ? competitiveSnapshot.playerRank === 1
                ? "DASH RACE CHAMPION!"
                : `FINISHED #${competitiveSnapshot.playerRank}!`
              : mode === "kalesh_race"
              ? racePosition === 1
                ? "DASH CHAMPION!"
                : `FINISHED #${racePosition}!`
              : ridesCompleted >= 3
              ? "GOAL ACHIEVED!"
              : "TIME'S UP!"}
          </h2>
          <p className="text-slate-300 text-sm mb-4">
            {isTimeout
              ? isDashRace
                ? "Exceeded the 4-minute circuit limit. Try again!"
                : "Exceeded the 3-minute checkpoint limit. Try again!"
              : isShowdown
              ? `Passenger Showdown • 5 Competitors • ${compPlayer?.deliveries ?? 0} Deliveries, ${compPlayer?.snatches ?? 0} Snatches`
              : isDashRace
              ? `Completed ${competitiveSnapshot.totalCheckpoints} Checkpoints in ${raceElapsed.toFixed(1)}s`
              : mode === "kalesh_race"
              ? `Finished in ${raceElapsed.toFixed(1)}s`
              : `Sawaari Challenge • ${ridesCompleted}/3 Rides Completed`}
          </p>

          {(isShowdown || isDashRace) && compList.length > 0 && (
            <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-3 mb-4 text-left space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase text-rickshaw-yellow tracking-wider px-2">
                <span>{isShowdown ? "Showdown Standings" : "Dash Race Standings"}</span>
                <span>{isShowdown ? "₹ • Del • Snatch" : "Progress / Time"}</span>
              </div>
              {compList.map((entry, idx) => (
                <div
                  key={entry.id}
                  className={`flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg ${
                    entry.isPlayer
                      ? "bg-rickshaw-yellow/20 border border-rickshaw-yellow/50 text-white font-bold"
                      : "text-slate-300"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-slate-400">#{idx + 1}</span>
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
                      style={{ backgroundColor: entry.accentHex }}
                    />
                    <span className="truncate">{entry.isPlayer ? `${entry.name} (You)` : entry.name}</span>
                  </span>
                  <span className="font-mono text-rickshaw-teal shrink-0">
                    {isShowdown
                      ? `₹${entry.earnings} • ${entry.deliveries} • ${entry.snatches}`
                      : entry.finishTimeSec !== null
                      ? `${entry.finishTimeSec.toFixed(1)}s`
                      : `CP ${entry.cpIdx}/${competitiveSnapshot.totalCheckpoints}`}
                  </span>
                </div>
              ))}
            </div>
          )}

          {mode === "kalesh_race" && raceStandings.length > 0 && (
            <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-3 mb-4 text-left space-y-1.5">
              <p className="text-[10px] font-bold uppercase text-rickshaw-yellow tracking-wider">
                Race Standings
              </p>
              {raceStandings.map((entry, idx) => (
                <div
                  key={entry.id}
                  className={`flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg ${
                    entry.isPlayer
                      ? "bg-rickshaw-yellow/20 border border-rickshaw-yellow/50 text-white font-bold"
                      : "text-slate-300"
                  }`}
                >
                  <span>
                    #{idx + 1} {entry.name}
                  </span>
                  <span className="font-mono text-rickshaw-teal">
                    {entry.timeSec !== null ? `${entry.timeSec.toFixed(1)}s` : "Racing"}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-4 mb-5">
            <p className="text-xs uppercase text-slate-400 font-bold">
              {isShowdown
                ? "Earnings + Match Bonus"
                : mode === "kalesh_race" || isDashRace
                ? "Race Prize"
                : "Session Earnings"}
            </p>
            <p className="font-display text-4xl text-rickshaw-teal mt-1">
              ₹
              {(isShowdown
                ? (compPlayer?.earnings ?? 0) + racePrize
                : mode === "kalesh_race" || isDashRace
                ? isTimeout
                  ? 0
                  : racePrize
                : sessionEarnings
              ).toLocaleString()}
            </p>
            {isShowdown && racePrize > 0 && (
              <p className="text-[11px] text-emerald-400 font-bold mt-1">
                Includes +₹{racePrize} Podium Bonus!
              </p>
            )}
            {mode === "sawaari_challenge" && ridesCompleted >= 3 && (
              <p className="text-[11px] text-emerald-400 font-bold mt-1">
                Includes +₹250 Challenge Goal Bonus!
              </p>
            )}
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => {
                soundEngine.playMenuClick();
                restartGame();
              }}
              className="flex-1 py-3 rounded-xl bg-rickshaw-yellow text-rickshaw-navy font-display text-lg"
            >
              {isTimeout ? "RETRY" : "PLAY AGAIN"}
            </button>
            <button
              onClick={() => {
                soundEngine.playMenuClick();
                returnToMenu();
              }}
              className="flex-1 py-3 rounded-xl bg-white/10 text-white font-bold"
            >
              MAIN MENU
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeModal === "none") return null;

  return (
    <div className="fixed inset-0 z-40 bg-rickshaw-dark/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl max-h-[88vh] overflow-y-auto bg-rickshaw-navy border-2 border-rickshaw-yellow/80 rounded-3xl p-6 shadow-2xl text-white">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4 mb-5">
          <div className="flex items-center gap-2.5">
            {activeModal === "garage" && <Wrench className="w-6 h-6 text-rickshaw-yellow" />}
            {activeModal === "settings" && <Monitor className="w-6 h-6 text-rickshaw-orange" />}
            {activeModal === "how_to_play" && <HelpCircle className="w-6 h-6 text-rickshaw-teal" />}
            {activeModal === "multiplayer" && <Users className="w-6 h-6 text-rickshaw-teal" />}
            {activeModal === "leaderboard" && <Trophy className="w-6 h-6 text-rickshaw-yellow" />}
            <h2 className="font-display text-2xl text-rickshaw-yellow uppercase">
              {activeModal.replace(/_/g, " ")}
            </h2>
          </div>
          <button
            onClick={close}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* GARAGE */}
        {activeModal === "garage" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between bg-slate-900/70 px-4 py-3 rounded-xl border border-white/10">
              <div>
                <span className="text-sm font-bold text-slate-300">Available Balance</span>
                <p className="text-[10px] text-emerald-400 font-semibold">
                  Auto-saved • {ridesCompleted} rides • {Math.min(6, discoveredLandmarks.length)}/6 districts •{" "}
                  {CHARACTER_CATALOG.find((c) => c.id === selectedCharacter)?.name ?? "Priya"}
                </p>
              </div>
              <span className="flex items-center gap-1 font-display text-xl text-rickshaw-yellow">
                <IndianRupee className="w-4 h-4" />
                {money.toLocaleString()}
              </span>
            </div>

            {(() => {
              const healthFactor = 0.7 + (damage.health / 100) * 0.3;
              const effTopSpeed = Math.round(
                (VEHICLE_BASE_STATS.maxSpeedKmh + (upgrades.topSpeed - 1) * 8) * healthFactor
              );
              const effAccelPct = Math.round((1 + (upgrades.acceleration - 1) * 0.14) * healthFactor * 100);
              const effHandlePct = Math.round((1 + (upgrades.handling - 1) * 0.12) * 100);
              const effNitroSec = (100 / Math.max(12, 26 - (upgrades.nitroCapacity - 1) * 3)).toFixed(1);
              return (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-900/55 p-3 rounded-xl border border-white/10 text-[10px]">
                  {[
                    ["Top Speed", `${effTopSpeed} km/h`, (effTopSpeed / 130) * 100, "bg-rickshaw-yellow"],
                    ["Accel", `${effAccelPct}%`, (effAccelPct / 160) * 100, "bg-rickshaw-orange"],
                    ["Handling", `${effHandlePct}%`, (effHandlePct / 155) * 100, "bg-rickshaw-teal"],
                    ["Nitro Tank", `${effNitroSec}s`, (parseFloat(effNitroSec) / 8.5) * 100, "bg-sky-400"],
                  ].map(([lbl, val, pct, barCls]) => (
                    <div key={String(lbl)} className="space-y-1">
                      <div className="flex justify-between font-bold">
                        <span className="text-slate-400 uppercase">{lbl}</span>
                        <span className="text-white font-mono">{val}</span>
                      </div>
                      <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${barCls}`}
                          style={{ width: `${Math.min(100, Math.max(12, Number(pct)))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}

            {damage.health < 100 && (() => {
              const repairCost = Math.max(25, (100 - damage.health) * 2);
              return (
                <div className="flex items-center justify-between bg-red-500/15 px-4 py-3 rounded-xl border border-red-500/40">
                  <div>
                    <p className="text-sm font-bold text-red-200">
                      Auto Damage ({damage.health}% HP)
                    </p>
                    <p className="text-[11px] text-slate-300">
                      {damage.headlightBroken ? "Broken headlight & dents" : "Minor dents & tyre wear"}
                    </p>
                  </div>
                  <button
                    disabled={money < repairCost}
                    onClick={() => {
                      if (repairVehicle(repairCost)) {
                        soundEngine.playUpgradeChime();
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl bg-emerald-400 disabled:opacity-40 text-rickshaw-navy font-display text-xs"
                  >
                    REPAIR ₹{repairCost}
                  </button>
                </div>
              );
            })()}

            <div>
              <p className="text-xs font-bold uppercase text-rickshaw-teal mb-2">
                Auto Editions
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {AUTO_VARIANTS.map((v) => {
                  const isActive =
                    customization.bodyColor.toLowerCase() === v.bodyColor.toLowerCase() &&
                    customization.roofColor.toLowerCase() === v.roofColor.toLowerCase() &&
                    customization.wheelStyle === v.wheelStyle &&
                    customization.accessory === v.accessory &&
                    customization.sticker === v.sticker;
                  return (
                    <button
                      key={v.label}
                      onClick={() => {
                        soundEngine.playMenuClick();
                        updateCustomization({
                          bodyColor: v.bodyColor,
                          roofColor: v.roofColor,
                          wheelStyle: v.wheelStyle,
                          sticker: v.sticker,
                          accessory: v.accessory,
                        });
                      }}
                      className={`px-2.5 py-2 rounded-xl border text-xs font-bold text-left flex items-center gap-2 transition-colors ${
                        isActive
                          ? "bg-rickshaw-yellow/20 border-rickshaw-yellow text-rickshaw-yellow"
                          : "bg-slate-900 hover:bg-slate-800 border-white/15 text-white"
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/40"
                        style={{ backgroundColor: v.bodyColor }}
                      />
                      <span className="truncate">{v.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1.5">
                Auto Name
              </label>
              <input
                type="text"
                maxLength={24}
                value={customization.name}
                onChange={(e) => updateCustomization({ name: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/15 text-white font-semibold focus:outline-none focus:border-rickshaw-yellow"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-bold uppercase text-slate-400 mb-2">Body Color</p>
                <div className="flex flex-wrap gap-2">
                  {BODY_COLORS.map((c) => (
                    <button
                      key={c}
                      onClick={() => updateCustomization({ bodyColor: c })}
                      className={`w-8 h-8 rounded-full border-2 ${
                        customization.bodyColor === c ? "border-white scale-110" : "border-transparent"
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-bold uppercase text-slate-400 mb-2">Roof Canopy</p>
                <div className="flex flex-wrap gap-2">
                  {ROOF_COLORS.map((c) => (
                    <button
                      key={c}
                      onClick={() => updateCustomization({ roofColor: c })}
                      className={`w-8 h-8 rounded-full border-2 ${
                        customization.roofColor === c ? "border-white scale-110" : "border-transparent"
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                  Wheel Style
                </label>
                <select
                  value={customization.wheelStyle}
                  onChange={(e) =>
                    updateCustomization({
                      wheelStyle: e.target.value as VehicleCustomization["wheelStyle"],
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-sm"
                >
                  <option value="classic">Classic Steel</option>
                  <option value="sport">Sport Alloy</option>
                  <option value="desi_gold">Desi Gold</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                  Horn Sound
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={customization.hornType}
                    onChange={(e) => {
                      const horn = e.target.value as VehicleCustomization["hornType"];
                      updateCustomization({ hornType: horn });
                      soundEngine.previewHorn(horn);
                    }}
                    className="flex-1 min-w-0 px-2.5 py-2 rounded-xl bg-slate-900 border border-white/15 text-sm"
                  >
                    <option value="classic_peep">Classic Peep</option>
                    <option value="musical">Musical</option>
                    <option value="truck_blast">Truck Blast</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => soundEngine.previewHorn(customization.hornType)}
                    className="px-2.5 py-2 rounded-xl bg-rickshaw-teal/20 hover:bg-rickshaw-teal/35 border border-rickshaw-teal/50 text-rickshaw-teal text-[10px] font-bold uppercase shrink-0"
                    title="Preview horn"
                  >
                    Test
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                  Accessory
                </label>
                <select
                  value={customization.accessory}
                  onChange={(e) =>
                    updateCustomization({
                      accessory: e.target.value as VehicleCustomization["accessory"],
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-sm"
                >
                  <option value="marigold_garland">Marigold Garland</option>
                  <option value="taxi_top">Taxi Light</option>
                  <option value="spoiler">Racing Spoiler</option>
                  <option value="none">None</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                Rear Sticker
              </label>
              <select
                value={customization.sticker}
                onChange={(e) =>
                  updateCustomization({
                    sticker: e.target.value as VehicleCustomization["sticker"],
                  })
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-sm"
              >
                <option value="horn_ok_please">HORN OK PLEASE</option>
                <option value="mera_bharat">MERA BHARAT MAHAAN</option>
                <option value="boss_no_1">AUTO KING NO. 1</option>
                <option value="none">None</option>
              </select>
            </div>

            {/* Performance Upgrades */}
            <div className="border-t border-white/10 pt-4">
              <p className="text-xs font-bold uppercase text-rickshaw-teal mb-3">
                Performance Upgrades
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(
                  [
                    ["topSpeed", "Top Speed"],
                    ["acceleration", "Acceleration"],
                    ["handling", "Handling"],
                    ["nitroCapacity", "Nitro Tank"],
                  ] as [keyof VehicleUpgrades, string][]
                ).map(([key, label]) => {
                  const level = upgrades[key];
                  const cost = level * 150;
                  const maxed = level >= 5;
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between bg-slate-900/70 p-3 rounded-xl border border-white/10"
                    >
                      <div>
                        <p className="text-sm font-bold">{label}</p>
                        <p className="text-xs text-rickshaw-yellow">Lv {level}/5</p>
                      </div>
                      <button
                        disabled={maxed || money < cost}
                        onClick={() => {
                          if (upgradeStat(key, cost)) {
                            soundEngine.playUpgradeChime();
                          }
                        }}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rickshaw-orange disabled:opacity-40 text-rickshaw-navy font-bold text-xs"
                      >
                        <ArrowUpCircle className="w-3.5 h-3.5" />
                        {maxed ? "MAX" : `₹${cost}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* SETTINGS */}
        {activeModal === "settings" && (
          <div className="space-y-5">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-2">
                Delhi Lighting Preset
              </label>
              <div className="grid grid-cols-4 gap-2">
                {(["morning", "day", "sunset", "night"] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => updateSettings({ timeOfDay: t })}
                    className={`py-2 rounded-xl font-bold uppercase text-xs border ${
                      settings.timeOfDay === t
                        ? "bg-rickshaw-orange text-rickshaw-navy border-rickshaw-orange"
                        : "bg-slate-900 text-slate-300 border-white/15"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-2">
                Weather
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(["clear", "rain"] as const).map((w) => (
                  <button
                    key={w}
                    onClick={() => updateSettings({ weather: w })}
                    className={`py-2 rounded-xl font-bold uppercase text-xs border ${
                      settings.weather === w
                        ? "bg-sky-400 text-rickshaw-navy border-sky-400"
                        : "bg-slate-900 text-slate-300 border-white/15"
                    }`}
                  >
                    {w === "rain" ? "Monsoon Rain" : "Clear Sky"}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-2">
                Camera View
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(["chase", "first_person"] as const).map((cm) => (
                  <button
                    key={cm}
                    onClick={() => useGameStore.getState().setCameraMode(cm)}
                    className={`py-2 rounded-xl font-bold uppercase text-xs border ${
                      useGameStore.getState().cameraMode === cm
                        ? "bg-rickshaw-teal text-rickshaw-navy border-rickshaw-teal"
                        : "bg-slate-900 text-slate-300 border-white/15"
                    }`}
                  >
                    {cm === "first_person" ? "First Person" : "Chase Cam"}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-2">
                Graphics Quality
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {(["auto", "low", "medium", "high", "ultra"] as const).map((q) => (
                  <button
                    key={q}
                    onClick={() => updateSettings({ graphics: q })}
                    className={`py-2.5 rounded-xl font-bold uppercase text-xs border ${
                      settings.graphics === q
                        ? "bg-rickshaw-yellow text-rickshaw-navy border-rickshaw-yellow"
                        : "bg-slate-900 text-slate-300 border-white/15"
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between bg-slate-900/70 p-3.5 rounded-xl border border-white/10">
              <span className="flex items-center gap-2 font-bold text-sm">
                <Volume2 className="w-4 h-4 text-rickshaw-teal" />
                Sound Effects
              </span>
              <button
                onClick={() => updateSettings({ sfxEnabled: !settings.sfxEnabled })}
                className={`px-4 py-1.5 rounded-lg font-bold text-xs ${
                  settings.sfxEnabled ? "bg-rickshaw-teal text-rickshaw-navy" : "bg-slate-700 text-slate-300"
                }`}
              >
                {settings.sfxEnabled ? "ON" : "OFF"}
              </button>
            </div>

            <div>
              <div className="flex justify-between text-xs font-bold uppercase text-slate-400 mb-1">
                <span>Master Volume</span>
                <span>{Math.round(settings.masterVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.masterVolume}
                onChange={(e) => updateSettings({ masterVolume: parseFloat(e.target.value) })}
                className="w-full accent-rickshaw-yellow"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-xs font-bold uppercase text-slate-400 mb-1">
                  <span>SFX Volume</span>
                  <span>{Math.round((settings.sfxVolume ?? 0.85) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.sfxVolume ?? 0.85}
                  onChange={(e) => updateSettings({ sfxVolume: parseFloat(e.target.value) })}
                  className="w-full accent-rickshaw-teal"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs font-bold uppercase text-slate-400 mb-1">
                  <span>Ambience Volume</span>
                  <span>{Math.round((settings.ambienceVolume ?? 0.55) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.ambienceVolume ?? 0.55}
                  onChange={(e) => updateSettings({ ambienceVolume: parseFloat(e.target.value) })}
                  className="w-full accent-sky-400"
                />
              </div>
            </div>

            <div className="flex items-center justify-between bg-slate-900/70 p-3.5 rounded-xl border border-white/10">
              <span className="font-bold text-sm">Meme Voice Dialogues</span>
              <button
                onClick={() => updateSettings({ memeVoiceEnabled: !settings.memeVoiceEnabled })}
                className={`px-4 py-1.5 rounded-lg font-bold text-xs ${
                  settings.memeVoiceEnabled ? "bg-rickshaw-teal text-rickshaw-navy" : "bg-slate-700 text-slate-300"
                }`}
              >
                {settings.memeVoiceEnabled ? "ON" : "OFF"}
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-2">
                Comedy Audio Pack
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["memes", "Classic Memes"],
                    ["cc0_sfx", "CC0 Safe SFX"],
                  ] as const
                ).map(([pack, label]) => (
                  <button
                    key={pack}
                    onClick={() => updateSettings({ audioPack: pack })}
                    className={`py-2 rounded-xl font-bold uppercase text-xs border ${
                      (settings.audioPack ?? "memes") === pack
                        ? "bg-emerald-400 text-rickshaw-navy border-emerald-400"
                        : "bg-slate-900 text-slate-300 border-white/15"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between bg-slate-900/70 p-3.5 rounded-xl border border-white/10">
              <span className="font-bold text-sm">Hinglish Subtitles</span>
              <button
                onClick={() => updateSettings({ subtitlesEnabled: !settings.subtitlesEnabled })}
                className={`px-4 py-1.5 rounded-lg font-bold text-xs ${
                  settings.subtitlesEnabled ? "bg-rickshaw-teal text-rickshaw-navy" : "bg-slate-700 text-slate-300"
                }`}
              >
                {settings.subtitlesEnabled ? "ON" : "OFF"}
              </button>
            </div>

            <div className="flex items-center justify-between bg-slate-900/70 p-3.5 rounded-xl border border-white/10">
              <span className="font-bold text-sm">Show Minimap</span>
              <button
                onClick={() => updateSettings({ showMinimap: !settings.showMinimap })}
                className={`px-4 py-1.5 rounded-lg font-bold text-xs ${
                  settings.showMinimap ? "bg-rickshaw-teal text-rickshaw-navy" : "bg-slate-700 text-slate-300"
                }`}
              >
                {settings.showMinimap ? "VISIBLE" : "HIDDEN"}
              </button>
            </div>

            <div className="bg-slate-900/70 p-3.5 rounded-xl border border-white/10 space-y-3">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-rickshaw-yellow">
                Passenger Showdown &amp; Dash Race Rules
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    Arena District
                  </label>
                  <select
                    value={settings.competitiveArena ?? "south_hub"}
                    onChange={(e) => {
                      const id = e.target.value as CompetitiveArenaId;
                      updateSettings({ competitiveArena: id });
                      if (id !== "south_hub") loadArenaGraph(id).catch(() => {});
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/15 text-xs font-bold text-white"
                  >
                    {COMPETITIVE_ARENAS.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    Showdown Timer
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {([60, 180] as const).map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => updateSettings({ competitiveDurationSec: sec })}
                        className={`py-1.5 rounded-lg text-[11px] font-bold border ${
                          (settings.competitiveDurationSec ?? 180) === sec
                            ? "bg-rickshaw-orange text-rickshaw-navy border-rickshaw-orange"
                            : "bg-slate-950 text-slate-300 border-white/15"
                        }`}
                      >
                        {sec === 60 ? "1m Blitz" : "3m Std"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-300 mb-1">
                    <span>Pickup Radius</span>
                    <span className="font-mono text-rickshaw-yellow">{(settings.pickupRadius ?? 3.0).toFixed(1)}m</span>
                  </div>
                  <input
                    type="range"
                    min={2.0}
                    max={6.0}
                    step={0.5}
                    value={settings.pickupRadius ?? 3.0}
                    onChange={(e) => updateSettings({ pickupRadius: parseFloat(e.target.value) })}
                    className="w-full accent-rickshaw-yellow"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-300 mb-1">
                    <span>Snatch Radius</span>
                    <span className="font-mono text-rickshaw-orange">{(settings.snatchRadius ?? 4.0).toFixed(1)}m</span>
                  </div>
                  <input
                    type="range"
                    min={2.0}
                    max={7.0}
                    step={0.5}
                    value={settings.snatchRadius ?? 4.0}
                    onChange={(e) => updateSettings({ snatchRadius: parseFloat(e.target.value) })}
                    className="w-full accent-rickshaw-orange"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between bg-red-950/30 p-3.5 rounded-xl border border-red-500/30">
              <span className="font-bold text-sm text-red-200">Saved Progress</span>
              {!confirmReset ? (
                <button
                  onClick={() => setConfirmReset(true)}
                  className="px-4 py-1.5 rounded-lg font-bold text-xs bg-red-500/20 border border-red-500/40 text-red-200 hover:bg-red-500/35"
                >
                  RESET SAVE
                </button>
              ) : (
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      resetProgress();
                      setConfirmReset(false);
                    }}
                    className="px-3 py-1.5 rounded-lg font-bold text-xs bg-red-500 text-white"
                  >
                    CONFIRM
                  </button>
                  <button
                    onClick={() => setConfirmReset(false)}
                    className="px-3 py-1.5 rounded-lg font-bold text-xs bg-slate-700 text-slate-200"
                  >
                    CANCEL
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* HOW TO PLAY & CREDITS */}
        {activeModal === "how_to_play" && (
          <div className="space-y-4 text-sm text-slate-200">
            <div className="grid grid-cols-2 gap-2.5 bg-slate-900/80 p-4 rounded-2xl border border-white/10">
              <div><strong className="text-rickshaw-yellow">W / ↑</strong> : Accelerate / Walk</div>
              <div><strong className="text-rickshaw-yellow">S / ↓</strong> : Brake / Reverse</div>
              <div><strong className="text-rickshaw-yellow">A / D</strong> : Steer / Strafe</div>
              <div><strong className="text-rickshaw-orange">SPACE</strong> : Drift / Jump</div>
              <div><strong className="text-sky-400">SHIFT</strong> : Nitro / Sprint</div>
              <div><strong className="text-sky-300">CTRL</strong> : Crouch (On Foot)</div>
              <div><strong className="text-emerald-400">E</strong> : Pickup / Chai Stall</div>
              <div><strong className="text-sky-300">F</strong> : Exit / Enter Auto</div>
              <div><strong className="text-rickshaw-teal">H / J</strong> : Horn / Hazards</div>
              <div><strong className="text-white">Drag / Scroll</strong> : Orbit & Zoom</div>
              <div><strong className="text-white">C / M</strong> : Camera / Map</div>
              <div><strong className="text-white">ESC / F3</strong> : Pause / AI Debug</div>
            </div>
            <p className="text-slate-300 leading-relaxed">
              Explore 6 interconnected Delhi districts — <strong>Market Area</strong>,{" "}
              <strong>College Road</strong>, <strong>Shanti Nagar Colony</strong>,{" "}
              <strong>Railway Station</strong>, <strong>Commercial Plaza</strong>, and{" "}
              <strong>Ring Road</strong>. Exit your auto with <strong>F</strong> to explore on foot and grab Cutting Chai (<strong>E</strong>) at roadside stalls!
            </p>
            <div className="bg-slate-900/60 p-3.5 rounded-2xl border border-white/10 text-xs text-slate-400 space-y-1">
              <p className="font-bold text-slate-200 uppercase tracking-wider">Asset Credits</p>
              <p>3D Hero Auto, Vehicles, Buildings &amp; Props: Mint.gg Library (CC0 1.0 Public Domain)</p>
              <p>Rigged Indian Characters (Priya, Babu, Raju, Vikram): Mint.gg + Mesh2Motion (CC0 1.0)</p>
              <p>Audio SFX: Freesound CC0 Safe Pack &amp; Web Audio Synthesizer (optional local meme clips in Settings)</p>
            </div>
          </div>
        )}

        {/* MULTIPLAYER SOCKET.IO LOBBY */}
        {activeModal === "multiplayer" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between bg-slate-900/80 px-4 py-2.5 rounded-xl border border-white/10 text-xs">
              <span className="font-bold text-slate-300">Socket.IO Real-Time Server</span>
              <span
                className={
                  mpReconnecting
                    ? "text-amber-300 font-bold"
                    : mpConnected
                    ? "text-emerald-400 font-bold font-mono"
                    : "text-amber-300 font-bold"
                }
              >
                {mpReconnecting
                  ? "RECONNECTING..."
                  : mpConnected
                  ? `CONNECTED${mpPingMs !== null ? ` • ${mpPingMs}ms` : ""}`
                  : "READY TO CONNECT"}
              </span>
            </div>

            {mpError && (
              <div className="bg-red-500/20 border border-red-500/40 text-red-200 text-xs font-bold px-3.5 py-2 rounded-xl">
                {mpError}
              </div>
            )}

            {!mpRoom ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                    Your Driver Name
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    value={mpName}
                    onChange={(e) => setMpName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-white/15 text-white text-sm font-semibold focus:outline-none focus:border-rickshaw-teal"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                    Room Mode
                  </label>
                  <select
                    value={roomMode}
                    onChange={(e) => setRoomMode(e.target.value as MultiplayerRoom["mode"])}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-white/15 text-white text-sm font-semibold"
                  >
                    <option value="passenger_showdown">Passenger Showdown (Shared + Snatch)</option>
                    <option value="dash_race">Dash Race (8 Checkpoints)</option>
                    <option value="free_roam">Free Roam (Open City)</option>
                    <option value="sawaari_challenge">Sawaari Challenge (5 Min)</option>
                    <option value="kalesh_race">Kalesh Race (Circuit)</option>
                  </select>
                </div>

                <button
                  onClick={() => {
                    soundEngine.playMenuClick();
                    createRoom(roomMode, customization.bodyColor, customization.roofColor, selectedCharacter);
                  }}
                  className="w-full py-3 rounded-xl bg-rickshaw-teal text-rickshaw-navy font-display text-base hover:brightness-110"
                >
                  CREATE PRIVATE ROOM (2–8 PLAYERS)
                </button>

                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    placeholder="ROOM CODE (e.g. A7K9P2)"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/15 text-white text-sm font-mono uppercase focus:outline-none focus:border-rickshaw-yellow"
                  />
                  <button
                    onClick={() => {
                      soundEngine.playMenuClick();
                      joinRoom(joinCode, customization.bodyColor, customization.roofColor, selectedCharacter);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-rickshaw-yellow text-rickshaw-navy font-display text-sm"
                  >
                    JOIN
                  </button>
                </div>
              </div>
            ) : (() => {
              const isHost = mpRoom.hostId === mpPlayerId;
              const me = mpRoom.players.find((p) => p.id === mpPlayerId);
              return (
                <div className="space-y-4">
                  <div className="bg-slate-900/90 border border-rickshaw-teal/60 rounded-2xl p-4 text-center">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Room Code</p>
                    <div className="flex items-center justify-center gap-2 mt-0.5">
                      <p className="font-display text-3xl tracking-widest text-rickshaw-yellow">
                        {mpRoom.code}
                      </p>
                      <button
                        onClick={() => {
                          soundEngine.playMenuClick();
                          navigator.clipboard?.writeText(mpRoom.code).catch(() => {});
                          setCopiedCode(true);
                          setTimeout(() => setCopiedCode(false), 1800);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold text-white border border-white/15"
                      >
                        {copiedCode ? "COPIED!" : "COPY"}
                      </button>
                    </div>
                    <p className="text-xs text-rickshaw-teal mt-1">
                      {mpRoom.players.length}/{mpRoom.maxPlayers} Players Connected •{" "}
                      <span className="uppercase">{mpRoom.mode.replace("_", " ")}</span>
                    </p>
                  </div>

                  {isHost && (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold uppercase text-slate-400 shrink-0">Mode:</span>
                      <select
                        value={mpRoom.mode}
                        onChange={(e) => setMpMode(e.target.value as MultiplayerRoom["mode"])}
                        className="flex-1 px-3 py-1.5 rounded-xl bg-slate-900 border border-white/15 text-white text-xs font-semibold"
                      >
                        <option value="passenger_showdown">Passenger Showdown (Shared + Snatch)</option>
                        <option value="dash_race">Dash Race (8 Checkpoints)</option>
                        <option value="free_roam">Free Roam (Open City)</option>
                        <option value="sawaari_challenge">Sawaari Challenge (5 Min)</option>
                        <option value="kalesh_race">Kalesh Race (Circuit)</option>
                      </select>
                    </div>
                  )}

                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {mpRoom.players.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between bg-slate-900/70 px-3 py-2 rounded-xl border border-white/10 text-xs"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              p.connected ? "bg-emerald-400" : "bg-amber-400 animate-pulse"
                            }`}
                            title={p.connected ? "Connected" : "Reconnecting"}
                          />
                          <span
                            className="w-3 h-3 rounded shrink-0 border border-white/30"
                            style={{ backgroundColor: p.bodyColor }}
                          />
                          <span className="font-bold text-white truncate">
                            {p.name}
                            {p.id === mpPlayerId ? " (You)" : ""}
                          </span>
                          {p.id === mpRoom.hostId && (
                            <span className="text-[9px] bg-rickshaw-yellow/25 text-rickshaw-yellow border border-rickshaw-yellow/50 px-1.5 py-0.5 rounded font-extrabold">
                              HOST
                            </span>
                          )}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            !p.connected
                              ? "bg-amber-500/20 text-amber-300"
                              : p.ready
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-slate-700 text-slate-300"
                          }`}
                        >
                          {!p.connected ? "OFFLINE" : p.ready ? "READY" : "WAITING"}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex gap-2">
                    {isHost ? (
                      <button
                        onClick={() => {
                          soundEngine.playMenuClick();
                          startMatch();
                        }}
                        className="flex-1 py-3 rounded-xl bg-rickshaw-orange text-rickshaw-navy font-display text-base hover:brightness-110"
                      >
                        START MATCH ({mpRoom.players.length})
                      </button>
                    ) : (
                      <button
                        onClick={() => {
                          soundEngine.playMenuClick();
                          toggleReady(!(me?.ready));
                        }}
                        className={`flex-1 py-3 rounded-xl font-display text-base ${
                          me?.ready
                            ? "bg-slate-700 text-white"
                            : "bg-emerald-500 text-slate-950"
                        }`}
                      >
                        {me?.ready ? "WAITING FOR HOST..." : "I'M READY"}
                      </button>
                    )}
                    <button
                      onClick={() => {
                        soundEngine.playMenuClick();
                        leaveRoom();
                      }}
                      className="px-4 py-3 rounded-xl bg-red-500/20 border border-red-500/40 text-red-200 font-bold text-xs"
                    >
                      LEAVE
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        )}
        {/* LEADERBOARD */}
        {activeModal === "leaderboard" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between bg-slate-900/80 px-4 py-2.5 rounded-xl border border-white/10 text-xs">
              <span className="font-bold text-slate-300">Delhi Top Drivers</span>
              <span className="text-rickshaw-teal font-mono">
                {lbStorage === "local_json"
                  ? "Local Server Store (Set MONGODB_URI for MongoDB)"
                  : "MongoDB Configured"}
              </span>
            </div>

            {lbLoading ? (
              <p className="text-center text-sm text-slate-400 py-6">Loading rankings...</p>
            ) : lbEntries.length === 0 ? (
              <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-6 text-center text-sm text-slate-300">
                No completed challenge or race runs yet. Complete a{" "}
                <strong className="text-rickshaw-orange">Sawaari Challenge</strong> or{" "}
                <strong className="text-rickshaw-yellow">Kalesh Race</strong> to post your score!
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {lbEntries.map((entry, idx) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between bg-slate-900/75 px-4 py-2.5 rounded-xl border border-white/10 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-display text-sm text-rickshaw-yellow w-6">
                        #{idx + 1}
                      </span>
                      <div>
                        <p className="font-bold text-white">{entry.playerName}</p>
                        <p className="text-[10px] text-slate-400 uppercase">
                          {entry.mode.replace("_", " ")}
                        </p>
                      </div>
                    </div>
                    <span className="font-display text-base text-emerald-400">
                      ₹{entry.score.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
