import { GraphicsQuality } from "@/types/game";

export type EffectiveQuality = "low" | "medium" | "high" | "ultra";

const TIER_ORDER: EffectiveQuality[] = ["low", "medium", "high", "ultra"];

/**
 * Hysteresis-gated adaptive quality & dynamic resolution scaling (DRS) controller.
 * Never flips settings frame-to-frame: requires sustained frame-time pressure (3.5s down / 6s up).
 */
export class AdaptiveQualityController {
  public effectiveTier: EffectiveQuality = "medium";
  public drsScale = 1.0; // Multiplier on base DPR (0.72..1.0)
  private slowAccumSec = 0;
  private fastAccumSec = 0;

  public reset(basePreset: GraphicsQuality): void {
    this.effectiveTier = basePreset === "auto" ? "medium" : basePreset;
    this.drsScale = 1.0;
    this.slowAccumSec = 0;
    this.fastAccumSec = 0;
  }

  /** Returns true if tier or DRS scale actually changed */
  public update(
    preset: GraphicsQuality,
    emaFrameMs: number,
    dtSec: number
  ): boolean {
    if (preset !== "auto") {
      const changed = this.effectiveTier !== preset || this.drsScale !== 1.0;
      this.effectiveTier = preset;
      this.drsScale = 1.0;
      this.slowAccumSec = 0;
      this.fastAccumSec = 0;
      return changed;
    }

    // Target >= 30 FPS (33.3ms); consider slow > 42ms (<24 FPS), fast < 19ms (>52 FPS)
    if (emaFrameMs > 42) {
      this.slowAccumSec += dtSec;
      this.fastAccumSec = 0;
      if (this.slowAccumSec >= 3.5) {
        this.slowAccumSec = 0;
        if (this.drsScale > 0.76) {
          this.drsScale = Math.max(0.72, Number((this.drsScale - 0.12).toFixed(2)));
          return true;
        }
        const idx = TIER_ORDER.indexOf(this.effectiveTier);
        if (idx > 0) {
          this.effectiveTier = TIER_ORDER[idx - 1];
          return true;
        }
      }
    } else if (emaFrameMs < 19) {
      this.fastAccumSec += dtSec;
      this.slowAccumSec = 0;
      if (this.fastAccumSec >= 6.0) {
        this.fastAccumSec = 0;
        if (this.drsScale < 0.99) {
          this.drsScale = Math.min(1.0, Number((this.drsScale + 0.1).toFixed(2)));
          return true;
        }
        const idx = TIER_ORDER.indexOf(this.effectiveTier);
        if (idx < TIER_ORDER.length - 1) {
          this.effectiveTier = TIER_ORDER[idx + 1];
          return true;
        }
      }
    } else {
      this.slowAccumSec = Math.max(0, this.slowAccumSec - dtSec * 0.5);
      this.fastAccumSec = Math.max(0, this.fastAccumSec - dtSec * 0.5);
    }

    return false;
  }
}

export const adaptiveQuality = new AdaptiveQualityController();
