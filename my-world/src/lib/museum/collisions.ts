import * as THREE from "three";
import type { AabbCollider, RoomBounds } from "./types";

export class MuseumCollisionWorld {
  public readonly roomBounds: RoomBounds;
  private obstacles: AabbCollider[] = [];

  constructor(roomBounds: RoomBounds) {
    this.roomBounds = roomBounds;
  }

  public addObstacle(collider: AabbCollider) {
    this.obstacles.push(collider);
  }

  public getObstacles(): readonly AabbCollider[] {
    return this.obstacles;
  }

  /**
   * Resolves horizontal circle-vs-AABB collisions against room walls & all plinth obstacles.
   * Performs two solver passes so corners and tight alleys slide smoothly without jitter.
   */
  public resolvePosition(position: THREE.Vector3, radius: number): THREE.Vector3 {
    let x = position.x;
    let z = position.z;

    for (let pass = 0; pass < 2; pass++) {
      // 1. Clamp inside gallery room walls
      const minX = this.roomBounds.minX + radius;
      const maxX = this.roomBounds.maxX - radius;
      const minZ = this.roomBounds.minZ + radius;
      const maxZ = this.roomBounds.maxZ - radius;

      x = THREE.MathUtils.clamp(x, minX, maxX);
      z = THREE.MathUtils.clamp(z, minZ, maxZ);

      // 2. Push out of any obstacle AABB (plinths / portal pillars)
      for (const box of this.obstacles) {
        const closestX = THREE.MathUtils.clamp(x, box.minX, box.maxX);
        const closestZ = THREE.MathUtils.clamp(z, box.minZ, box.maxZ);

        const dx = x - closestX;
        const dz = z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < radius * radius) {
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            const push = radius - dist;
            x += (dx / dist) * push;
            z += (dz / dist) * push;
          } else {
            // Center fell strictly inside the AABB: push out along nearest face
            const penLeft = Math.abs(x - box.minX);
            const penRight = Math.abs(box.maxX - x);
            const penFront = Math.abs(box.maxZ - z);
            const penBack = Math.abs(z - box.minZ);
            const minPen = Math.min(penLeft, penRight, penFront, penBack);

            if (minPen === penLeft) x = box.minX - radius;
            else if (minPen === penRight) x = box.maxX + radius;
            else if (minPen === penFront) z = box.maxZ + radius;
            else z = box.minZ - radius;
          }
        }
      }
    }

    position.x = x;
    position.z = z;
    return position;
  }

  /**
   * Keeps the trailing camera safely inside the gallery shell so walls never occlude the view.
   */
  public clampCameraPosition(camPos: THREE.Vector3, wallMargin = 0.65): THREE.Vector3 {
    camPos.x = THREE.MathUtils.clamp(
      camPos.x,
      this.roomBounds.minX + wallMargin,
      this.roomBounds.maxX - wallMargin
    );
    camPos.z = THREE.MathUtils.clamp(
      camPos.z,
      this.roomBounds.minZ + wallMargin,
      this.roomBounds.maxZ - wallMargin
    );
    camPos.y = THREE.MathUtils.clamp(camPos.y, 0.9, this.roomBounds.ceilingY - 0.6);
    return camPos;
  }
}
