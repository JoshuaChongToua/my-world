import type { ApiFragment } from "./api/fragments";
import type { ApiWorld } from "./api/worlds";

export interface WorldFragmentSpec {
  id: number;
  slug: string;
  name: string;
  description: string;
  masque: boolean;
  label: string;
  // Cropped [uMin, vMin, uMax, vMax] window from the active world's artwork
  // so each floating nebula cloud echoes details of THAT exact world
  uvRect: [number, number, number, number];
  tint: [number, number, number];
}

export interface WorldItem {
  dbId: number;
  id: string; // stable identifier (world slug)
  slug: string;
  index: number;
  code: string; // e.g. "WORLD 01 / 04"
  title: string;
  subtitle: string;
  masque: boolean;
  imageUrl: string;
  basePosition: [number, number, number];
  baseRotation: [number, number, number];
  scale: number;
  parallaxAmp: [number, number];
  tiltAmp: [number, number];
  damping: number;
  floatAmp: number;
  floatSpeed: number;
  floatPhase: number;
  primaryColor: [number, number, number];
  secondaryColor: [number, number, number];
  riftSeed: number;
  themeIndex: number;
  // Visible floating fragments belonging strictly to THIS world (from backend)
  fragments: WorldFragmentSpec[];
}

interface VisualThemePreset {
  slug: string;
  imageUrl: string;
  primaryColor: [number, number, number];
  secondaryColor: [number, number, number];
  riftSeed: number;
  fragmentRects: [number, number, number, number][];
  fragmentTints: [number, number, number][];
}

const VISUAL_THEMES: VisualThemePreset[] = [
  {
    slug: "tokyo-neon",
    imageUrl: "/portals/tokyo-neon.jpg",
    primaryColor: [0.05, 0.62, 1.0],
    secondaryColor: [0.85, 0.08, 0.62],
    riftSeed: 1.17,
    fragmentRects: [
      [0.04, 0.26, 0.44, 0.72],
      [0.50, 0.48, 0.98, 0.98],
      [0.24, 0.02, 0.74, 0.42],
      [0.54, 0.06, 0.96, 0.48],
      [0.04, 0.56, 0.48, 0.96],
      [0.26, 0.28, 0.74, 0.74],
    ],
    fragmentTints: [
      [0.95, 0.24, 0.56],
      [0.92, 0.32, 0.78],
      [0.12, 0.68, 1.0],
      [0.64, 0.24, 0.98],
      [0.18, 0.78, 0.96],
      [0.96, 0.36, 0.64],
    ],
  },
  {
    slug: "dev-workspace",
    imageUrl: "/portals/dev-workspace.jpg",
    primaryColor: [0.06, 0.68, 1.0],
    secondaryColor: [0.54, 0.10, 0.96],
    riftSeed: 2.73,
    fragmentRects: [
      [0.28, 0.36, 0.59, 0.74],
      [0.56, 0.34, 0.92, 0.76],
      [0.06, 0.12, 0.54, 0.50],
      [0.48, 0.06, 0.94, 0.44],
      [0.08, 0.52, 0.50, 0.94],
      [0.22, 0.22, 0.78, 0.78],
    ],
    fragmentTints: [
      [0.14, 0.72, 1.0],
      [0.58, 0.22, 1.0],
      [0.10, 0.58, 0.95],
      [0.72, 0.26, 0.94],
      [0.16, 0.80, 0.98],
      [0.44, 0.30, 1.0],
    ],
  },
  {
    slug: "live-concert",
    imageUrl: "/portals/live-concert.jpg",
    primaryColor: [0.05, 0.66, 1.0],
    secondaryColor: [0.92, 0.08, 0.56],
    riftSeed: 4.31,
    fragmentRects: [
      [0.04, 0.44, 0.46, 0.92],
      [0.30, 0.34, 0.78, 0.84],
      [0.14, 0.02, 0.68, 0.40],
      [0.56, 0.06, 0.96, 0.48],
      [0.50, 0.50, 0.96, 0.96],
      [0.18, 0.26, 0.68, 0.72],
    ],
    fragmentTints: [
      [0.08, 0.74, 1.0],
      [0.92, 0.16, 0.74],
      [0.64, 0.18, 0.96],
      [0.96, 0.28, 0.56],
      [0.20, 0.72, 1.0],
      [0.78, 0.22, 0.92],
    ],
  },
  {
    slug: "coastal-road",
    imageUrl: "/portals/coastal-road.jpg",
    primaryColor: [0.07, 0.62, 1.0],
    secondaryColor: [0.72, 0.11, 0.85],
    riftSeed: 5.89,
    fragmentRects: [
      [0.12, 0.34, 0.56, 0.80],
      [0.46, 0.42, 0.98, 0.94],
      [0.26, 0.04, 0.72, 0.44],
      [0.04, 0.06, 0.46, 0.48],
      [0.54, 0.06, 0.96, 0.46],
      [0.24, 0.24, 0.76, 0.76],
    ],
    fragmentTints: [
      [0.72, 0.24, 0.86],
      [0.16, 0.66, 1.0],
      [0.88, 0.32, 0.62],
      [0.28, 0.74, 0.98],
      [0.80, 0.24, 0.84],
      [0.52, 0.34, 0.98],
    ],
  },
];

interface PortalLayoutSlot {
  basePosition: [number, number, number];
  baseRotation: [number, number, number];
  scale: number;
  parallaxAmp: [number, number];
  tiltAmp: [number, number];
  damping: number;
  floatAmp: number;
  floatSpeed: number;
  floatPhase: number;
}

const FOUR_PORTAL_SLOTS: PortalLayoutSlot[] = [
  {
    basePosition: [-3.58, 1.40, -0.30],
    baseRotation: [0.055, 0.28, -0.025],
    scale: 1.07,
    parallaxAmp: [0.46, 0.30],
    tiltAmp: [0.10, 0.13],
    damping: 0.052,
    floatAmp: 0.082,
    floatSpeed: 0.72,
    floatPhase: 0.2,
  },
  {
    basePosition: [-3.28, -1.20, 0.24],
    baseRotation: [-0.045, 0.22, 0.020],
    scale: 1.04,
    parallaxAmp: [0.64, 0.40],
    tiltAmp: [0.13, 0.16],
    damping: 0.074,
    floatAmp: 0.068,
    floatSpeed: 0.84,
    floatPhase: 1.9,
  },
  {
    basePosition: [3.58, 1.40, -0.22],
    baseRotation: [0.055, -0.28, 0.025],
    scale: 1.07,
    parallaxAmp: [0.52, 0.34],
    tiltAmp: [0.11, 0.14],
    damping: 0.062,
    floatAmp: 0.078,
    floatSpeed: 0.77,
    floatPhase: 3.4,
  },
  {
    basePosition: [3.28, -1.20, 0.34],
    baseRotation: [-0.045, -0.22, -0.020],
    scale: 1.04,
    parallaxAmp: [0.72, 0.44],
    tiltAmp: [0.14, 0.17],
    damping: 0.045,
    floatAmp: 0.086,
    floatSpeed: 0.66,
    floatPhase: 4.95,
  },
];

function computePortalLayout(index: number, total: number): PortalLayoutSlot {
  if (total === 4) {
    return FOUR_PORTAL_SLOTS[index];
  }

  if (total === 1) {
    return {
      ...FOUR_PORTAL_SLOTS[0],
      basePosition: [-3.46, 0.18, 0.06],
      baseRotation: [0.015, 0.24, -0.012],
      scale: 1.08,
    };
  }

  if (total === 2) {
    const isLeft = index === 0;
    return {
      ...FOUR_PORTAL_SLOTS[isLeft ? 0 : 2],
      basePosition: [isLeft ? -3.52 : 3.52, 0.18, -0.08],
      baseRotation: [0.015, isLeft ? 0.26 : -0.26, isLeft ? -0.014 : 0.014],
      scale: 1.07,
    };
  }

  if (total === 3) {
    if (index === 0) return FOUR_PORTAL_SLOTS[0];
    if (index === 1) return FOUR_PORTAL_SLOTS[1];
    return {
      ...FOUR_PORTAL_SLOTS[2],
      basePosition: [3.52, 0.16, -0.10],
      baseRotation: [0.015, -0.26, 0.014],
      scale: 1.07,
    };
  }

  // 5+ worlds: distribute cleanly in left & right flanking columns around the central humanoid
  const leftCount = Math.ceil(total / 2);
  const isLeft = index < leftCount;
  const colIndex = isLeft ? index : index - leftCount;
  const colCount = isLeft ? leftCount : total - leftCount;
  const t = colCount > 1 ? colIndex / (colCount - 1) : 0.5;
  const y = 1.72 - t * 3.36;
  const xMag = 3.54 - Math.abs(t - 0.5) * 0.36;
  const x = isLeft ? -xMag : xMag;
  const z = -0.28 + t * 0.56;
  const scale = Math.max(0.68, 1.04 - Math.max(0, colCount - 2) * 0.16);
  const preset = FOUR_PORTAL_SLOTS[index % FOUR_PORTAL_SLOTS.length];

  return {
    basePosition: [x, y, z],
    baseRotation: [
      (0.5 - t) * 0.10,
      isLeft ? 0.25 : -0.25,
      isLeft ? (t - 0.5) * 0.04 : (0.5 - t) * 0.04,
    ],
    scale,
    parallaxAmp: preset.parallaxAmp,
    tiltAmp: preset.tiltAmp,
    damping: preset.damping,
    floatAmp: preset.floatAmp * 0.85,
    floatSpeed: preset.floatSpeed,
    floatPhase: (index * 1.37) % (Math.PI * 2),
  };
}

function resolveThemeIndex(slug: string, index: number): number {
  const normalized = slug.trim().toLowerCase();
  const matched = VISUAL_THEMES.findIndex((t) => t.slug === normalized);
  if (matched !== -1) return matched;
  return Math.abs(index) % VISUAL_THEMES.length;
}

export function resolveWorldPalette(
  slug: string,
  fallbackIndex = 0
): {
  primaryColor: [number, number, number];
  secondaryColor: [number, number, number];
} {
  const theme = VISUAL_THEMES[resolveThemeIndex(slug, fallbackIndex)];
  return {
    primaryColor: theme.primaryColor,
    secondaryColor: theme.secondaryColor,
  };
}

export function mapApiFragmentsToSpecs(
  apiFragments: ApiFragment[],
  themeIndex: number
): WorldFragmentSpec[] {
  const theme = VISUAL_THEMES[themeIndex % VISUAL_THEMES.length];
  const visibleFragments = apiFragments.filter((frag) => !Boolean(frag.masque));

  return visibleFragments.map((frag, fragIndex) => {
    const uvRect = theme.fragmentRects[fragIndex % theme.fragmentRects.length];
    const tint = theme.fragmentTints[fragIndex % theme.fragmentTints.length];

    return {
      id: frag.id,
      slug: frag.slug,
      name: frag.name,
      description: frag.description?.trim() ?? "",
      masque: Boolean(frag.masque),
      label: frag.name,
      uvRect,
      tint,
    };
  });
}

const IMAGE_EXT_REGEX = /\.(?:jpe?g|png|webp|gif|avif)(?:\?.*)?$/i;

export function mapApiWorldsToWorldItems(apiWorlds: ApiWorld[]): WorldItem[] {
  const visibleWorlds = apiWorlds.filter((world) => !Boolean(world.masque));
  const total = visibleWorlds.length;
  const paddedTotal = String(Math.max(total, 1)).padStart(2, "0");

  return visibleWorlds.map((world, index) => {
    const themeIndex = resolveThemeIndex(world.slug, index);
    const theme = VISUAL_THEMES[themeIndex];
    const layout = computePortalLayout(index, total);
    const paddedIndex = String(index + 1).padStart(2, "0");
    const uploadedImage =
      world.media_url && IMAGE_EXT_REGEX.test(world.media_url)
        ? world.media_url
        : null;

    return {
      dbId: world.id,
      id: world.slug,
      slug: world.slug,
      index,
      code: `WORLD ${paddedIndex} / ${paddedTotal}`,
      title: world.title,
      subtitle: world.subtitle?.trim() ?? "",
      masque: Boolean(world.masque),
      imageUrl: uploadedImage ?? theme.imageUrl,
      basePosition: layout.basePosition,
      baseRotation: layout.baseRotation,
      scale: layout.scale,
      parallaxAmp: layout.parallaxAmp,
      tiltAmp: layout.tiltAmp,
      damping: layout.damping,
      floatAmp: layout.floatAmp,
      floatSpeed: layout.floatSpeed,
      floatPhase: layout.floatPhase,
      primaryColor: theme.primaryColor,
      secondaryColor: theme.secondaryColor,
      riftSeed: theme.riftSeed + index * 0.41,
      themeIndex,
      fragments: mapApiFragmentsToSpecs(world.fragments ?? [], themeIndex),
    };
  });
}

export function findWorldById(
  worlds: WorldItem[],
  id: string | null | undefined
): WorldItem | undefined {
  if (!worlds.length) return undefined;
  if (!id) return worlds[0];
  return worlds.find((w) => w.id === id) ?? worlds[0];
}
