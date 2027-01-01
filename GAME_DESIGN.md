# GAME_DESIGN.md — Auto Kalesh: Delhi Drift

## Core Fantasy
Drive a realistic Indian CNG auto-rickshaw through a living, chaotic, visually authentic recreation of New Delhi & Old Delhi — weaving through DTC buses, e-rickshaws, scooters, cows, and baraats while hustling fares across parody ride-booking apps.

## Game Modes
1. **Free Roam**: Open-world Delhi exploration across 10 landmarks with unlimited Lapido, Tola, and Suger bookings + landmark discovery bonuses (`+₹50`).
2. **Sawaari Challenge**: 5-minute high-stakes fare rush to maximize earnings.
3. **Kalesh Race**: 6-checkpoint Delhi street circuit against 3 AI opponent auto-rickshaws with podium cash prizes.
4. **Multiplayer (Phase 4 Planned)**: Socket.IO room-based 2–8 player races and shared challenges (architecture scaffolded in `src/multiplayer/socketClient.ts`).

## Ride-Booking Parody Ecosystem
- **Lapido**: Budget express rides, tighter timers, frequent short hops.
- **Tola**: Standard rides with dynamic `1.4x–2.5x` surge pricing.
- **Suger**: Premium VIP & airport rides with higher fares, heavier passenger/luggage weight (`155 kg`), and strict `★ 5.0` driving ratings.

## Kalesh Meter & Meme Audio
- Dynamic `0–100%` chaos meter fueled by collisions, nitro bursts, drifting, honking, speed-breaker jumps, and wrong turns.
- At `85%+` (**Maha Kalesh Overdrive**), awards a **1.5x Chaos Fare Bonus** on drop-offs.
- Centralized `memeAudioEngine.ts` delivers non-overlapping Hinglish dialogue + subtitles with per-event cooldowns.
