"use client";

import React, { useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, X, Navigation, Flame, Zap, Sparkles, MessageSquareQuote, Wifi, Battery } from "lucide-react";
import { useGameStore } from "@/stores/useGameStore";
import { PLATFORMS } from "@/game/config/platforms";
import { DISTRICTS } from "@/game/config/constants";
import { PlatformId } from "@/types/game";
import { soundEngine } from "@/game/audio/soundEngine";

export const PlatformLogo: React.FC<{ platform: PlatformId; size?: number }> = ({
  platform,
  size = 28,
}) => {
  if (platform === "lapido") {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
        <circle cx="16" cy="16" r="15" fill="#84CC16" stroke="#0F172A" strokeWidth="2" />
        <path d="M18 6L10 17H16L14 26L22 15H16L18 6Z" fill="#0F172A" />
      </svg>
    );
  }
  if (platform === "tola") {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
        <circle cx="16" cy="16" r="15" fill="#22C55E" stroke="#0F172A" strokeWidth="2" />
        <circle cx="16" cy="16" r="8" fill="#0F172A" />
        <circle cx="16" cy="16" r="4" fill="#FACC15" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <circle cx="16" cy="16" r="15" fill="#A855F7" stroke="#FACC15" strokeWidth="2" />
      <path d="M8 20L10 11L16 15L22 11L24 20H8Z" fill="#FACC15" />
    </svg>
  );
};

export const RideBookingOverlay: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const isCompetitive = mode === "passenger_showdown" || mode === "dash_race";
  const pendingRequest = useGameStore((s) => s.pendingRequest);
  const activeRide = useGameStore((s) => s.activeRide);
  const telemetry = useGameStore((s) => s.telemetry);
  const kaleshMeter = useGameStore((s) => s.kaleshMeter);
  const subtitle = useGameStore((s) => s.subtitle);
  const subtitlesEnabled = useGameStore((s) => s.settings.subtitlesEnabled);
  const lastBonusSummary = useGameStore((s) => s.lastBonusSummary);
  const lastDiscoveredName = useGameStore((s) => s.lastDiscoveredName);

  const acceptRideRequest = useGameStore((s) => s.acceptRideRequest);
  const rejectRideRequest = useGameStore((s) => s.rejectRideRequest);
  const pickupPassenger = useGameStore((s) => s.pickupPassenger);
  const completeDropoff = useGameStore((s) => s.completeDropoff);
  const setSubtitle = useGameStore((s) => s.setSubtitle);
  const clearBonusSummary = useGameStore((s) => s.clearBonusSummary);
  const clearLastDiscovered = useGameStore((s) => s.clearLastDiscovered);

  // Auto-hide subtitles after 3.8s
  useEffect(() => {
    if (!subtitle) return;
    const t = setTimeout(() => setSubtitle(null), 3800);
    return () => clearTimeout(t);
  }, [subtitle, setSubtitle]);

  // Auto-hide bonus summary after 4s
  useEffect(() => {
    if (!lastBonusSummary) return;
    const t = setTimeout(() => clearBonusSummary(), 4000);
    return () => clearTimeout(t);
  }, [lastBonusSummary, clearBonusSummary]);

  // Auto-hide landmark discovery banner after 3.5s
  useEffect(() => {
    if (!lastDiscoveredName) return;
    const t = setTimeout(() => clearLastDiscovered(), 3500);
    return () => clearTimeout(t);
  }, [lastDiscoveredName, clearLastDiscovered]);

  // Distance to current active target
  let targetDistMeters = 0;
  let nearTarget = false;
  if (activeRide) {
    const targetPos =
      activeRide.status === "to_pickup" ? activeRide.pickupPos : activeRide.dropoffPos;
    targetDistMeters = Math.round(
      Math.hypot(
        targetPos[0] - telemetry.position[0],
        targetPos[2] - telemetry.position[2]
      )
    );
    nearTarget = targetDistMeters <= 10;
  }

  const kaleshLabel =
    kaleshMeter >= 85
      ? "MAHA KALESH OVERDRIVE!"
      : kaleshMeter >= 60
      ? "FULL KALESH"
      : kaleshMeter >= 30
      ? "GARAM"
      : "SHANT";

  return (
    <>
      {/* Maha Kalesh Overdrive Screen Edge Glow */}
      {kaleshMeter >= 85 && (
        <div className="fixed inset-0 pointer-events-none z-10 border-4 border-rickshaw-orange/60 shadow-[inset_0_0_60px_rgba(249,115,22,0.35)] animate-pulse" />
      )}

      {/* Kalesh Meter (Top-Center — hidden during competitive modes & calm driving < 5!) */}
      {!isCompetitive && kaleshMeter >= 5 && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-20 pointer-events-none flex flex-col items-center">
          <div className="bg-rickshaw-navy/85 border border-white/15 px-3.5 py-1.5 rounded-2xl backdrop-blur-md shadow-xl min-w-[180px]">
            <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider mb-1">
              <span className="flex items-center gap-1 text-rickshaw-orange">
                <Flame className="w-3.5 h-3.5" />
                KALESH
              </span>
              <span
                className={
                  kaleshMeter >= 85
                    ? "text-rickshaw-yellow animate-pulse"
                    : "text-slate-300"
                }
              >
                {kaleshLabel}
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full transition-all duration-150 bg-gradient-to-r from-teal-400 via-yellow-400 to-red-500"
                style={{ width: `${Math.round(kaleshMeter)}%` }}
              />
            </div>
          </div>
          {kaleshMeter >= 85 && (
            <span className="mt-1 text-[10px] font-display tracking-wider bg-rickshaw-orange text-rickshaw-navy px-2.5 py-0.5 rounded-full shadow">
              1.5x CHAOS FARE BONUS ACTIVE
            </span>
          )}
        </div>
      )}

      {/* Compact Incoming Ride Toast (Bottom-Left — hidden in competitive modes) */}
      <AnimatePresence>
        {!isCompetitive && pendingRequest && (
          <motion.div
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            className="fixed left-4 bottom-4 z-20 w-72 sm:w-80 bg-rickshaw-navy/90 border border-white/20 rounded-2xl p-2.5 shadow-2xl backdrop-blur-md pointer-events-auto"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <PlatformLogo platform={pendingRequest.platform} size={26} />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                    <span>{PLATFORMS[pendingRequest.platform].name}</span>
                    <span className="text-rickshaw-yellow font-display">₹{pendingRequest.estimatedFare}</span>
                    {pendingRequest.surgeMultiplier > 1 && (
                      <span className="text-[9px] bg-rickshaw-orange text-rickshaw-navy px-1.5 rounded font-bold">
                        {pendingRequest.surgeMultiplier}x
                      </span>
                    )}
                  </p>
                  <p className="text-[10px] text-slate-300 truncate">
                    {pendingRequest.passengerName} • {pendingRequest.distanceMeters}m pickup
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => {
                    soundEngine.playMenuClick();
                    acceptRideRequest();
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-rickshaw-teal text-rickshaw-navy font-display text-[11px] hover:brightness-110"
                  title="Accept Ride"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => {
                    soundEngine.playMenuClick();
                    rejectRideRequest(false);
                  }}
                  className="px-2 py-1.5 rounded-lg bg-white/10 text-slate-300 hover:bg-red-500/30 hover:text-white"
                  title="Dismiss"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden mt-2">
              <div
                className="h-full transition-all duration-100"
                style={{
                  width: `${(pendingRequest.acceptCountdown / 14) * 100}%`,
                  backgroundColor: PLATFORMS[pendingRequest.platform].primaryColor,
                }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active Ride Compact Mission Pill (Bottom-Left) */}
      {!isCompetitive && activeRide && (
        <div
          className="fixed left-4 bottom-4 z-20 w-72 bg-rickshaw-navy/90 border-2 rounded-2xl p-3 shadow-xl backdrop-blur-md pointer-events-auto"
          style={{ borderColor: PLATFORMS[activeRide.platform].primaryColor }}
        >
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex items-center gap-2">
              <PlatformLogo platform={activeRide.platform} size={22} />
              <span className="text-xs font-extrabold uppercase tracking-wider text-rickshaw-yellow">
                {activeRide.status === "to_pickup" ? "PICK UP SAWAARI" : "DROP AT DESTINATION"}
              </span>
            </div>
            <span className="font-display text-sm text-white">
              {Math.max(0, Math.ceil(activeRide.timeLimit - activeRide.elapsedSeconds))}s
            </span>
          </div>

          <p className="text-xs font-bold text-white">
            {activeRide.passengerName} •{" "}
            <span className="text-rickshaw-teal">₹{activeRide.estimatedFare}</span>
            {activeRide.status === "in_progress" && (
              <span className="ml-2 text-rickshaw-yellow">★ {activeRide.rating.toFixed(1)}</span>
            )}
          </p>
          <div className="flex items-center justify-between text-xs text-slate-300 mt-1">
            <span className="flex items-center gap-1">
              <Navigation className="w-3.5 h-3.5 text-rickshaw-orange" />
              {DISTRICTS[
                activeRide.status === "to_pickup"
                  ? activeRide.pickupDistrict
                  : activeRide.dropoffDistrict
              ].name}
            </span>
            <span className="font-display text-rickshaw-yellow">{targetDistMeters}m</span>
          </div>

          {nearTarget && (
            <button
              onClick={() =>
                activeRide.status === "to_pickup" ? pickupPassenger() : completeDropoff()
              }
              className="mt-2.5 w-full py-2 rounded-xl bg-rickshaw-yellow text-rickshaw-navy font-display text-sm animate-pulse shadow-lg"
            >
              {activeRide.status === "to_pickup"
                ? "PRESS [E] TO PICK UP"
                : "PRESS [E] TO DROP OFF"}
            </button>
          )}
        </div>
      )}

      {/* Dropoff Bonus Toast */}
      <AnimatePresence>
        {lastBonusSummary && (
          <motion.div
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -20, opacity: 0 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-30 bg-rickshaw-navy/95 border-2 border-rickshaw-teal rounded-2xl px-5 py-3 shadow-2xl text-center pointer-events-none"
          >
            <p className="font-display text-lg text-rickshaw-teal flex items-center justify-center gap-1.5">
              <Sparkles className="w-5 h-5 text-rickshaw-yellow" />
              TRIP COMPLETE! +₹{lastBonusSummary.total}
            </p>
            <p className="text-[11px] font-bold text-slate-200 mt-0.5">
              {lastBonusSummary.passengerName} • {PLATFORMS[lastBonusSummary.platform].name} •{" "}
              <span className="text-rickshaw-yellow">★ {lastBonusSummary.rating.toFixed(1)}</span>
            </p>
            <div className="flex flex-wrap justify-center gap-2 text-[11px] text-slate-300 mt-1">
              <span>Base: ₹{lastBonusSummary.baseFare}</span>
              {lastBonusSummary.surgeMultiplier > 1 && (
                <span className="text-amber-300">{lastBonusSummary.surgeMultiplier}x Surge</span>
              )}
              {lastBonusSummary.fastBonus > 0 && (
                <span className="text-rickshaw-yellow">+Fast ₹{lastBonusSummary.fastBonus}</span>
              )}
              {lastBonusSummary.cleanBonus > 0 && (
                <span className="text-emerald-400">+Clean ₹{lastBonusSummary.cleanBonus}</span>
              )}
              {lastBonusSummary.streakBonus > 0 && (
                <span className="text-sky-400">+Streak ₹{lastBonusSummary.streakBonus}</span>
              )}
              {lastBonusSummary.kaleshBonus > 0 && (
                <span className="text-rickshaw-orange">+Kalesh ₹{lastBonusSummary.kaleshBonus}</span>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Landmark Discovered Toast */}
      <AnimatePresence>
        {lastDiscoveredName && (
          <motion.div
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -20, opacity: 0 }}
            className="fixed top-36 left-1/2 -translate-x-1/2 z-30 bg-rickshaw-navy/95 border-2 border-rickshaw-yellow rounded-2xl px-5 py-2.5 shadow-2xl text-center pointer-events-none"
          >
            <p className="text-[10px] font-extrabold uppercase tracking-widest text-rickshaw-teal">
              AREA DISCOVERED (+₹50)
            </p>
            <p className="font-display text-lg text-rickshaw-yellow">{lastDiscoveredName}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Meme Audio Subtitles */}
      <AnimatePresence>
        {subtitlesEnabled && subtitle && (
          <motion.div
            key={subtitle.id}
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 16, opacity: 0 }}
            className="fixed bottom-36 left-1/2 -translate-x-1/2 z-20 max-w-sm w-[82%] bg-rickshaw-navy/90 border border-rickshaw-yellow/60 px-4 py-2 rounded-2xl shadow-xl backdrop-blur-md pointer-events-none text-center"
          >
            <p className="text-xs sm:text-sm font-semibold text-white flex items-center justify-center gap-2">
              <MessageSquareQuote className="w-4 h-4 text-rickshaw-yellow shrink-0" />
              <span>
                <strong className="text-rickshaw-yellow">{subtitle.speaker}:</strong>{" "}
                &ldquo;{subtitle.text}&rdquo;
              </span>
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
