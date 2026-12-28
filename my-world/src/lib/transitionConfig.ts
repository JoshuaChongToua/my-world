export type PortalTransitionMode = "flash-rift" | "particle-vortex";

export type TransitionPhase = "idle" | "entering" | "rift" | "exiting";

/**
 * Modular switch between the two portal transition modes (ZERO fullscreen photo zoom/blur):
 * - "flash-rift" (default): clicked frame's energy borders implode into a vertical electric slit
 *   (violet / magenta / cyan), which then splits open horizontally to reveal the Rift View.
 * - "particle-vortex": clicked frame & neighbors disintegrate into particles pulled into a central
 *   cosmic vortex that then disperses to reveal the Rift View.
 *
 * Can also be tested dynamically via `?transition=particle-vortex` or `?transition=flash-rift`.
 */
export const DEFAULT_TRANSITION_MODE: PortalTransitionMode = "flash-rift";

export function resolveTransitionMode(
  override?: PortalTransitionMode
): PortalTransitionMode {
  if (override) return override;
  if (typeof window !== "undefined") {
    const param = new URLSearchParams(window.location.search).get("transition");
    if (param === "flash-rift" || param === "particle-vortex") {
      return param;
    }
  }
  return DEFAULT_TRANSITION_MODE;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
