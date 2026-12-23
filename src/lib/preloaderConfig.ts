export type SealVariant = "cosmic" | "demonic";

/**
 * Simple one-line switch between the two magic seals:
 * - "cosmic"  -> public/seal-cosmic.png  (icy cyan / electric violet / hot magenta)
 * - "demonic" -> public/seal-demonic.png (crimson / electric violet / hot magenta)
 *
 * Can also be previewed dynamically at runtime via `?seal=demonic` or `?seal=cosmic`.
 */
export const DEFAULT_SEAL_VARIANT: SealVariant = "cosmic";

export interface SealThemeConfig {
  id: SealVariant;
  imageSrc: string;
  alt: string;
  // Stage VFX colors matching loader.mp4 (and crimson-violet counterpart for demonic)
  primaryArc: string; // Outer clockwise sweep & star laser color (icy cyan / bright crimson-pink)
  secondaryArc: string; // Magenta rune sweep & inner ring color
  lightningCore: string; // Electric lightning accent
  coreWhite: string; // Supernova core tint
  emberColors: string[];
  accentGradient: string;
}

export const SEAL_THEMES: Record<SealVariant, SealThemeConfig> = {
  cosmic: {
    id: "cosmic",
    imageSrc: "/seal-cosmic.png",
    alt: "Cosmic arcane invocation seal",
    primaryArc: "#38e8ff",
    secondaryArc: "#f042ff",
    lightningCore: "#9d6bff",
    coreWhite: "#e6fbff",
    emberColors: ["#38e8ff", "#f042ff", "#a78bfa", "#ff77c8"],
    accentGradient: "linear-gradient(90deg, transparent, #38e8ff, #f042ff, #a78bfa, transparent)",
  },
  demonic: {
    id: "demonic",
    imageSrc: "/seal-demonic.png",
    alt: "Demonic crimson-violet invocation seal",
    primaryArc: "#ff2e63",
    secondaryArc: "#d946ef",
    lightningCore: "#a855f7",
    coreWhite: "#ffe4ec",
    emberColors: ["#ff2e63", "#fb7185", "#d946ef", "#9333ea"],
    accentGradient: "linear-gradient(90deg, transparent, #ff2e63, #d946ef, #9333ea, transparent)",
  },
};

export function resolveSealVariant(override?: SealVariant): SealVariant {
  if (override) return override;
  if (typeof window !== "undefined") {
    const param = new URLSearchParams(window.location.search).get("seal");
    if (param === "cosmic" || param === "demonic") {
      return param;
    }
  }
  return DEFAULT_SEAL_VARIANT;
}
