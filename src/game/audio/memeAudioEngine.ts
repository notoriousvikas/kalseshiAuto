import { MemeEventType, PlatformId, SubtitleItem } from "@/types/game";

interface DialogueEntry {
  speaker: string;
  text: string;
}

const EVENT_AUDIO_CLIPS: Record<MemeEventType, string[]> = {
  collision: [
    "/assets/audio/memes/heavy-driver.mp3",
    "/assets/audio/memes/abe-sale.mp3",
    "/assets/audio/memes/ye-kya-ho-raha-hai.mp3",
  ],
  horn: [
    "/assets/audio/memes/jaldi-waha-se-hato.mp3",
    "/assets/audio/memes/piche-dekho.mp3",
  ],
  nitro: [
    "/assets/audio/memes/leather-wala-ladka.mp3",
    "/assets/audio/memes/heavy-driver.mp3",
  ],
  pickup: [
    "/assets/audio/memes/leather-wala-ladka.mp3",
    "/assets/audio/memes/bhupender-jogi.mp3",
  ],
  dropoff: ["/assets/audio/memes/paisa-hi-paisa.mp3"],
  wrong_turn: [
    "/assets/audio/memes/aayein.mp3",
    "/assets/audio/memes/piche-dekho.mp3",
    "/assets/audio/memes/bhupender-jogi.mp3",
  ],
  speed_breaker: [
    "/assets/audio/memes/heavy-driver.mp3",
    "/assets/audio/memes/ye-kya-ho-raha-hai.mp3",
  ],
  ride_cancel: [
    "/assets/audio/memes/moye-moye.mp3",
    "/assets/audio/memes/khatam-tata-bye-bye.mp3",
  ],
  surge_pricing: [
    "/assets/audio/memes/paisa-hi-paisa.mp3",
    "/assets/audio/memes/aayein.mp3",
  ],
  mission_fail: [
    "/assets/audio/memes/khatam-tata-bye-bye.mp3",
    "/assets/audio/memes/moye-moye.mp3",
  ],
  victory: [
    "/assets/audio/memes/paisa-hi-paisa.mp3",
    "/assets/audio/memes/leather-wala-ladka.mp3",
  ],
  traffic_jam: [
    "/assets/audio/memes/jaldi-waha-se-hato.mp3",
    "/assets/audio/memes/ye-kya-ho-raha-hai.mp3",
  ],
};

// Verified CC0 1.0 Freesound SFX pack (public/assets/audio/) for safe streaming or fallback
const CC0_AUDIO_CLIPS: Record<MemeEventType, string[]> = {
  collision: ["/assets/audio/rimshot.mp3", "/assets/audio/slide-whistle.mp3"],
  horn: ["/assets/audio/clown-horn.mp3"],
  nitro: ["/assets/audio/slide-whistle.mp3", "/assets/audio/chuckle.mp3"],
  pickup: ["/assets/audio/chuckle.mp3", "/assets/audio/hearty-laugh.mp3"],
  dropoff: ["/assets/audio/laugh-applause.mp3", "/assets/audio/hearty-laugh.mp3"],
  wrong_turn: ["/assets/audio/dad-joke-groan.mp3", "/assets/audio/slide-whistle.mp3"],
  speed_breaker: ["/assets/audio/rimshot.mp3", "/assets/audio/dad-joke-groan.mp3"],
  ride_cancel: ["/assets/audio/sad-trombone.mp3"],
  surge_pricing: ["/assets/audio/sitcom-laugh.mp3", "/assets/audio/chuckle.mp3"],
  mission_fail: ["/assets/audio/sad-trombone.mp3", "/assets/audio/dad-joke-groan.mp3"],
  victory: ["/assets/audio/laugh-applause.mp3", "/assets/audio/hearty-laugh.mp3"],
  traffic_jam: ["/assets/audio/clown-horn.mp3", "/assets/audio/dad-joke-groan.mp3"],
};

const DIALOGUE_BANK: Record<MemeEventType, DialogueEntry[]> = {
  collision: [
    { speaker: "Driver", text: "Arre bhaiya dekh ke! Naya paint hai!" },
    { speaker: "Passenger", text: "Bhai sahab, indicator toh de dete!" },
    { speaker: "Driver", text: "Side mirror gaya re! Thoda bach ke!" },
    { speaker: "Bystander", text: "Oye! Rickshaw hai ya bulldozer?!" },
  ],
  horn: [
    { speaker: "Driver", text: "Side hat ja tau, Babu Bhaiya aa rahe hain!" },
    { speaker: "Driver", text: "Horn se raasta nahi banega, par bajana zaroori hai!" },
    { speaker: "Driver", text: "Horn OK Please padha nahi kya?!" },
  ],
  nitro: [
    { speaker: "Driver", text: "Dhoom macha le! Full nitro!" },
    { speaker: "Passenger", text: "Bhai, auto hai, airplane nahi!" },
    { speaker: "Driver", text: "Arre bhai, ye Delhi hai ya race track?!" },
  ],
  pickup: [
    { speaker: "Passenger", text: "Bhaiya, jaldi chalo! Bahut late ho raha hai!" },
    { speaker: "Passenger", text: "Meter se chaloge kya? Ya fixed rate?" },
    { speaker: "Passenger", text: "Arre bhai, meri train chhoot jayegi!" },
    { speaker: "Passenger", text: "Shortcut se le chalo, extra tip dunga!" },
  ],
  dropoff: [
    { speaker: "Passenger", text: "Shukriya bhaiya! 5 star rating pakki!" },
    { speaker: "Passenger", text: "Paisa vasool ride! Mast chalaya!" },
    { speaker: "Driver", text: "Dhanyavaad ji! Phir se book karna!" },
  ],
  wrong_turn: [
    { speaker: "Passenger", text: "Bhaiya kahan le ja rahe ho?! Ulta ja rahe hain!" },
    { speaker: "Passenger", text: "Yeh kaunsa shortcut hai?! Jungle mein aa gaye!" },
    { speaker: "Passenger", text: "Google Maps bhi confuse ho gaya bhaiya!" },
  ],
  speed_breaker: [
    { speaker: "Passenger", text: "Uff! Kamar toot gayi bhaiya!" },
    { speaker: "Passenger", text: "Speed breaker tha ya Mount Everest?!" },
    { speaker: "Driver", text: "Arre baap re! Spring nikal jayegi!" },
  ],
  ride_cancel: [
    { speaker: "App Alert", text: "Ride cancel! Dusra auto dekh lunga!" },
    { speaker: "App Alert", text: "Itna late kaun aata hai?! Cancelled!" },
    { speaker: "App Alert", text: "Passenger ne mood badal liya — Ride Cancelled!" },
  ],
  surge_pricing: [
    { speaker: "Passenger", text: "2x Surge?! Lut macha rakhi hai!" },
    { speaker: "App Alert", text: "Tola Surge Alert! Paisa double hone wala hai!" },
    { speaker: "Driver", text: "Barish nahi hui fir bhi surge! Mauj ho gayi!" },
  ],
  mission_fail: [
    { speaker: "Passenger", text: "Time khatam! Meri train chhoot gayi!" },
    { speaker: "Driver", text: "Arre yaar, traffic ne marwa diya!" },
  ],
  victory: [
    { speaker: "Commentator", text: "Kya baat hai! Asli Auto King!" },
    { speaker: "Driver", text: "Aaj toh paisa hi paisa hoga!" },
  ],
  traffic_jam: [
    { speaker: "Passenger", text: "Aaj toh traffic ne record bana diya!" },
    { speaker: "Driver", text: "Delhi ka traffic, alag hi level!" },
  ],
};

const EVENT_COOLDOWNS_MS: Record<MemeEventType, number> = {
  collision: 4500,
  horn: 7000,
  nitro: 6500,
  pickup: 1500,
  dropoff: 1500,
  wrong_turn: 9000,
  speed_breaker: 5000,
  ride_cancel: 2500,
  surge_pricing: 8000,
  mission_fail: 3000,
  victory: 3000,
  traffic_jam: 12000,
};

class MemeAudioEngine {
  private ctx: AudioContext | null = null;
  private audioCache: Map<string, HTMLAudioElement> = new Map();
  private activeClip: HTMLAudioElement | null = null;
  private lastEventTime: Partial<Record<MemeEventType, number>> = {};
  private lastGlobalSpeakTime = 0;
  private subtitleSeq = 1;
  private enabled = true;
  private voiceEnabled = true;
  private volume = 0.7;
  private sfxVolume = 0.85;
  private audioPack: "memes" | "cc0_sfx" = "memes";
  private onSubtitle: ((item: SubtitleItem) => void) | null = null;

  public setSubtitleListener(cb: ((item: SubtitleItem) => void) | null) {
    this.onSubtitle = cb;
  }

  public stopActiveClip() {
    if (this.activeClip) {
      this.activeClip.pause();
      this.activeClip.currentTime = 0;
      this.activeClip = null;
    }
  }

  public configure(
    enabled: boolean,
    voiceEnabled: boolean,
    volume: number,
    sfxVolume = 0.85,
    audioPack: "memes" | "cc0_sfx" = "memes"
  ) {
    this.enabled = enabled;
    this.voiceEnabled = voiceEnabled;
    this.volume = volume;
    this.sfxVolume = sfxVolume;
    this.audioPack = audioPack;
    if (!enabled || !voiceEnabled) {
      this.stopActiveClip();
    }
  }

  private ensureCtx(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playRealClip(path: string, fallbackPath?: string) {
    if (typeof window === "undefined") return;
    try {
      if (this.activeClip) {
        this.activeClip.pause();
        this.activeClip.currentTime = 0;
      }
      let audio = this.audioCache.get(path);
      if (!audio) {
        audio = new Audio(path);
        this.audioCache.set(path, audio);
      }
      audio.volume = Math.min(1, Math.max(0, this.volume * this.sfxVolume));
      audio.currentTime = 0;
      this.activeClip = audio;
      audio.play().catch(() => {
        if (fallbackPath && fallbackPath !== path) {
          this.playRealClip(fallbackPath);
        }
      });
    } catch {
      // Ignore autoplay blocks before first user interaction
    }
  }

  public playPlatformChime(platform: PlatformId) {
    if (!this.enabled) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const notes =
      platform === "lapido"
        ? [587.33, 880]
        : platform === "tola"
        ? [440, 554.37, 659.25]
        : [523.25, 659.25, 783.99, 1046.5];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = platform === "suger" ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.12 * this.volume, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.24);
    });
  }

  public playCashRegister() {
    if (!this.enabled) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [987.77, 1318.51].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);
      gain.gain.setValueAtTime(0.16 * this.volume, now + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.3);
    });
  }

  public trigger(event: MemeEventType, platform?: PlatformId, customText?: string) {
    const now = performance.now();
    const lastForEvent = this.lastEventTime[event] ?? 0;
    const cooldown = EVENT_COOLDOWNS_MS[event] ?? 4000;

    if (now - lastForEvent < cooldown) return;
    if (now - this.lastGlobalSpeakTime < 1900 && event !== "pickup" && event !== "dropoff") {
      return;
    }

    this.lastEventTime[event] = now;
    this.lastGlobalSpeakTime = now;

    const list = DIALOGUE_BANK[event];
    const picked = list[Math.floor(Math.random() * list.length)];
    const text = customText ?? picked.text;

    if (this.onSubtitle) {
      this.onSubtitle({
        id: this.subtitleSeq++,
        speaker: picked.speaker,
        text,
        platform,
        event,
      });
    }

    if (!this.enabled || !this.voiceEnabled) return;

    const cc0Clips = CC0_AUDIO_CLIPS[event];
    const clips =
      this.audioPack === "cc0_sfx"
        ? cc0Clips
        : EVENT_AUDIO_CLIPS[event];
    if (clips && clips.length > 0) {
      const clipPath = clips[Math.floor(Math.random() * clips.length)];
      const fallback =
        this.audioPack === "memes" && cc0Clips?.length
          ? cc0Clips[Math.floor(Math.random() * cc0Clips.length)]
          : undefined;
      this.playRealClip(clipPath, fallback);
    }
  }
}

export const memeAudioEngine = new MemeAudioEngine();
