import * as THREE from "three";
import type { ApiFragment } from "@/lib/api/fragments";
import type { FragmentMediaResolution } from "@/lib/media/resolveFragmentMedia";

export interface MuseumWorldData {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  primaryColor: [number, number, number];
  secondaryColor: [number, number, number];
}

export interface MuseumFragmentItem {
  id: number;
  slug: string;
  name: string;
  description: string;
  masque: boolean;
  worldId: number;
  index: number;
  media: FragmentMediaResolution;
}

export interface AabbCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface RoomBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  ceilingY: number;
}

export interface PlinthPlacement {
  fragment: MuseumFragmentItem;
  position: THREE.Vector3;
  rotationY: number;
  side: "left" | "right" | "center";
  focusCameraPos: THREE.Vector3;
  focusCameraLookAt: THREE.Vector3;
  interactionPoint: THREE.Vector3;
}

export type ProximityTarget =
  | {
      kind: "fragment";
      fragment: MuseumFragmentItem;
      distance: number;
    }
  | {
      kind: "exit-portal";
      distance: number;
    };

export interface MuseumSceneCallbacks {
  onReady?: () => void;
  onProximityChange?: (target: ProximityTarget | null) => void;
  onFocusChange?: (fragment: MuseumFragmentItem | null) => void;
  onRequestExit?: () => void;
}

export function mapApiFragmentsToMuseumItems(
  fragments: ApiFragment[],
  resolver: (f: ApiFragment) => FragmentMediaResolution
): MuseumFragmentItem[] {
  return fragments.map((frag, index) => ({
    id: frag.id,
    slug: frag.slug,
    name: frag.name,
    description: frag.description?.trim() ?? "",
    masque: Boolean(frag.masque),
    worldId: frag.world_id,
    index,
    media: resolver(frag),
  }));
}
