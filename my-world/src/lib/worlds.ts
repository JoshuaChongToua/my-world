export interface WorldFragmentSpec {
  label: string;
  // Cropped [uMin, vMin, uMax, vMax] window from the active world's high-res artwork
  // so each floating nebula cloud echoes authentic details of THAT exact world
  uvRect: [number, number, number, number];
  tint: [number, number, number];
}

export interface WorldItem {
  id: string;
  index: number;
  code: string; // e.g. "WORLD 01 / 04"
  title: string; // e.g. "SEOUL NIGHT"
  subtitle: string; // e.g. "Neon streets & cherry blossoms"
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
  // 3 floating atmospheric fragments belonging strictly to THIS world:
  // [0] left-middle, [1] right-middle, [2] bottom-left
  fragments: [WorldFragmentSpec, WorldFragmentSpec, WorldFragmentSpec];
}

export const WORLDS: WorldItem[] = [
  {
    id: "tokyo-neon",
    index: 0,
    code: "WORLD 01 / 04",
    title: "SEOUL NIGHT",
    subtitle: "Neon streets & cherry blossoms",
    imageUrl: "/portals/tokyo-neon.jpg",
    basePosition: [-3.58, 1.40, -0.30],
    baseRotation: [0.055, 0.28, -0.025],
    scale: 1.07,
    parallaxAmp: [0.46, 0.30],
    tiltAmp: [0.10, 0.13],
    damping: 0.052,
    floatAmp: 0.082,
    floatSpeed: 0.72,
    floatPhase: 0.2,
    primaryColor: [0.05, 0.62, 1.0],
    secondaryColor: [0.85, 0.08, 0.62],
    riftSeed: 1.17,
    fragments: [
      {
        label: "Warm lanterns & neon alley signs",
        uvRect: [0.04, 0.26, 0.44, 0.72],
        tint: [0.95, 0.24, 0.56],
      },
      {
        label: "Illuminated night cherry blossoms",
        uvRect: [0.50, 0.48, 0.98, 0.98],
        tint: [0.92, 0.32, 0.78],
      },
      {
        label: "Rain-slicked neon reflections",
        uvRect: [0.24, 0.02, 0.74, 0.42],
        tint: [0.12, 0.68, 1.0],
      },
    ],
  },
  {
    id: "dev-workspace",
    index: 1,
    code: "WORLD 02 / 04",
    title: "DEV SANCTUARY",
    subtitle: "Code, geometry & quiet focus",
    imageUrl: "/portals/dev-workspace.jpg",
    basePosition: [-3.28, -1.20, 0.24],
    baseRotation: [-0.045, 0.22, 0.020],
    scale: 1.04,
    parallaxAmp: [0.64, 0.40],
    tiltAmp: [0.13, 0.16],
    damping: 0.074,
    floatAmp: 0.068,
    floatSpeed: 0.84,
    floatPhase: 1.9,
    primaryColor: [0.06, 0.68, 1.0],
    secondaryColor: [0.54, 0.10, 0.96],
    riftSeed: 2.73,
    fragments: [
      {
        label: "Dark IDE code architecture",
        uvRect: [0.28, 0.36, 0.59, 0.74],
        tint: [0.14, 0.72, 1.0],
      },
      {
        label: "Holographic 3D shader geometry",
        uvRect: [0.56, 0.34, 0.92, 0.76],
        tint: [0.58, 0.22, 1.0],
      },
      {
        label: "Minimalist studio desk & laptop",
        uvRect: [0.06, 0.12, 0.54, 0.50],
        tint: [0.10, 0.58, 0.95],
      },
    ],
  },
  {
    id: "live-concert",
    index: 2,
    code: "WORLD 03 / 04",
    title: "EUPHORIA LIVE",
    subtitle: "Spotlights, bass & electric nights",
    imageUrl: "/portals/live-concert.jpg",
    basePosition: [3.58, 1.40, -0.22],
    baseRotation: [0.055, -0.28, 0.025],
    scale: 1.07,
    parallaxAmp: [0.52, 0.34],
    tiltAmp: [0.11, 0.14],
    damping: 0.062,
    floatAmp: 0.078,
    floatSpeed: 0.77,
    floatPhase: 3.4,
    primaryColor: [0.05, 0.66, 1.0],
    secondaryColor: [0.92, 0.08, 0.56],
    riftSeed: 4.31,
    fragments: [
      {
        label: "Laser beams & LED towers",
        uvRect: [0.04, 0.44, 0.46, 0.92],
        tint: [0.08, 0.74, 1.0],
      },
      {
        label: "Main stage spotlights & performers",
        uvRect: [0.30, 0.34, 0.78, 0.84],
        tint: [0.92, 0.16, 0.74],
      },
      {
        label: "Electric festival crowd silhouettes",
        uvRect: [0.14, 0.02, 0.68, 0.40],
        tint: [0.64, 0.18, 0.96],
      },
    ],
  },
  {
    id: "coastal-road",
    index: 3,
    code: "WORLD 04 / 04",
    title: "PACIFIC DUSK",
    subtitle: "Endless curves & ocean twilight",
    imageUrl: "/portals/coastal-road.jpg",
    basePosition: [3.28, -1.20, 0.34],
    baseRotation: [-0.045, -0.22, -0.020],
    scale: 1.04,
    parallaxAmp: [0.72, 0.44],
    tiltAmp: [0.14, 0.17],
    damping: 0.045,
    floatAmp: 0.086,
    floatSpeed: 0.66,
    floatPhase: 4.95,
    primaryColor: [0.07, 0.62, 1.0],
    secondaryColor: [0.72, 0.11, 0.85],
    riftSeed: 5.89,
    fragments: [
      {
        label: "Winding coastal cliff curves",
        uvRect: [0.12, 0.34, 0.56, 0.80],
        tint: [0.72, 0.24, 0.86],
      },
      {
        label: "Twilight horizon & Pacific sea stacks",
        uvRect: [0.46, 0.42, 0.98, 0.94],
        tint: [0.16, 0.66, 1.0],
      },
      {
        label: "Dusk road & glowing taillights",
        uvRect: [0.26, 0.04, 0.72, 0.44],
        tint: [0.88, 0.32, 0.62],
      },
    ],
  },
];

export function getWorldById(id: string): WorldItem {
  return WORLDS.find((w) => w.id === id) ?? WORLDS[0];
}
