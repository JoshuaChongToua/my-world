export interface FragmentMediaInput {
  slug: string;
  world_id?: number;
  media_url?: string | null;
}

export interface FragmentPalette {
  primary: [number, number, number];
  secondary: [number, number, number];
}

export type FragmentMediaResolution =
  | {
      kind: "image";
      src: string;
      palette: FragmentPalette;
      seed: number;
    }
  | {
      kind: "shader-fallback";
      src: null;
      palette: FragmentPalette;
      seed: number;
    };

/**
 * Local visual mapping indexed by fragment `slug`.
 * Easily replaceable later by S3 / CDN URLs (or an API `media_url` field)
 * without touching the 3D museum scene.
 */
export const FRAGMENT_MEDIA_MAP: Record<string, string> = {
  // Known world/demo fragment slugs mapped to existing high-res local artwork
  frag_1: "/portals/tokyo-neon.jpg",
  frag_2: "/portals/dev-workspace.jpg",
  frag_3: "/portals/live-concert.jpg",
  frag_4: "/portals/coastal-road.jpg",
  "tokyo-neon": "/portals/tokyo-neon.jpg",
  "dev-workspace": "/portals/dev-workspace.jpg",
  "live-concert": "/portals/live-concert.jpg",
  "coastal-road": "/portals/coastal-road.jpg",
};

const FALLBACK_PALETTES: FragmentPalette[] = [
  { primary: [0.06, 0.72, 1.0], secondary: [0.88, 0.14, 0.66] },
  { primary: [0.10, 0.68, 1.0], secondary: [0.56, 0.16, 0.98] },
  { primary: [0.92, 0.18, 0.64], secondary: [0.22, 0.68, 1.0] },
  { primary: [0.68, 0.20, 0.94], secondary: [0.12, 0.78, 0.92] },
];

function hashSlug(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Resolves the display media for a fragment from its `slug` (or future remote `media_url`).
 * Returns a deterministic procedural shader fallback when no local asset exists yet.
 */
export function resolveFragmentMedia(
  fragment: FragmentMediaInput
): FragmentMediaResolution {
  const normalizedSlug = fragment.slug.trim().toLowerCase();
  const hash = hashSlug(normalizedSlug || "fragment");
  const palette = FALLBACK_PALETTES[hash % FALLBACK_PALETTES.length];
  const seed = ((hash % 1000) / 1000) * 12.0 + 1.1;

  // Future-ready: if backend later supplies a direct S3/CDN URL, use it immediately
  if (fragment.media_url && fragment.media_url.trim().length > 0) {
    return {
      kind: "image",
      src: fragment.media_url.trim(),
      palette,
      seed,
    };
  }

  const localPath = FRAGMENT_MEDIA_MAP[normalizedSlug];
  if (localPath) {
    return {
      kind: "image",
      src: localPath,
      palette,
      seed,
    };
  }

  return {
    kind: "shader-fallback",
    src: null,
    palette,
    seed,
  };
}
