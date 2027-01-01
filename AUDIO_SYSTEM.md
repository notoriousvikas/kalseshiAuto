# AUDIO_SYSTEM.md — Auto Kalesh

## Web Audio Architecture
1. **`src/game/audio/soundEngine.ts`**:
   - **2-Stroke Engine**: Dual-oscillator sawtooth + triangle filtered by speed & nitro.
   - **3 Horn Styles**: Classic peep, musical chord, truck blast.
   - **Tyre Skid**: Bandpass-filtered noise triggered during drifting / hard braking.
   - **Delhi Street & Rain Ambience**: Lowpass-filtered urban traffic hum + monsoon rain noise when `weather === "rain"`.
2. **`src/game/audio/memeAudioEngine.ts`**:
   - Plays real recorded CC0 1.0 MP3 comedy/meme sound effects stored locally in `public/assets/audio/` (`clown-horn.mp3`, `rimshot.mp3`, `slide-whistle.mp3`, `sad-trombone.mp3`, `chuckle.mp3`, `hearty-laugh.mp3`, `sitcom-laugh.mp3`, `dad-joke-groan.mp3`, `laugh-applause.mp3`) — no robotic TTS.
   - Paired with randomized Hinglish comedy subtitles, per-event & global cooldowns, non-overlapping playback, and mute/volume controls in Settings.
