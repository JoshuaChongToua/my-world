import * as THREE from "three";

export interface BustParticleData {
  count: number;
  texSize: number;
  restPositions: Float32Array;
  normalsAndMeta: Float32Array;
  baseColors: Float32Array;
}

function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0.0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

function sdEllipsoid(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number
): number {
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  const k0 = Math.hypot(dx / rx, dy / ry, dz / rz);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const k1 = Math.hypot(dx / (rx * rx), dy / (ry * ry), dz / (rz * rz));
  return (k0 * (k0 - 1.0)) / k1;
}

function sdCapsule(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  r: number
): number {
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const denom = bax * bax + bay * bay + baz * baz;
  const h = denom > 1e-8 ? Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / denom)) : 0;
  return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r;
}

function sdTaperedCapsule(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  r1: number,
  r2: number
): number {
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const denom = bax * bax + bay * bay + baz * baz;
  const h = denom > 1e-8 ? Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / denom)) : 0;
  const r = r1 + (r2 - r1) * h;
  return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r;
}

// Sculpted Anatomical 3D Human Bust SDF:
// Subtle natural repose (~5° toward viewer's left, matching reference) so interactive
// yaw tracking turns smoothly and symmetrically both left and right
const HEAD_YAW = 0.09;
const HEAD_PITCH = -0.04;
const COS_HY = Math.cos(-HEAD_YAW);
const SIN_HY = Math.sin(-HEAD_YAW);
const COS_HP = Math.cos(-HEAD_PITCH);
const SIN_HP = Math.sin(-HEAD_PITCH);

const TORSO_YAW = 0.04;
const COS_TY = Math.cos(-TORSO_YAW);
const SIN_TY = Math.sin(-TORSO_YAW);

export function bustSDF(x: number, y: number, z: number): number {
  const tx = x * COS_TY - z * SIN_TY;
  const tz = x * SIN_TY + z * COS_TY;
  const ty = y;

  // Head frame centered at pivot (0, 0.94, 0.02)
  const hpx = x;
  const hpy = y - 0.94;
  const hpz = z - 0.02;
  const rx1 = hpx * COS_HY - hpz * SIN_HY;
  const rz1 = hpx * SIN_HY + hpz * COS_HY;
  const hy = hpy * COS_HP - rz1 * SIN_HP;
  const hz = hpy * SIN_HP + rz1 * COS_HP;
  const hx = rx1;
  const ahx = Math.abs(hx);

  // --- 1. HEAD ---
  const cranium = sdEllipsoid(hx, hy, hz, 0, 0.14, -0.04, 0.34, 0.38, 0.40);
  const faceUpper = sdEllipsoid(hx, hy, hz, 0, -0.03, 0.06, 0.29, 0.33, 0.31);
  const jawBlock = sdTaperedCapsule(hx, hy, hz, 0, 0.02, 0.05, 0, -0.35, 0.16, 0.26, 0.125);
  let head = smin(cranium, faceUpper, 0.14);
  head = smin(head, jawBlock, 0.12);

  const jawEdge = sdTaperedCapsule(ahx, hy, hz, 0.22, -0.14, -0.01, 0.05, -0.35, 0.21, 0.085, 0.075);
  head = smin(head, jawEdge, 0.08);

  const brow = sdCapsule(ahx, hy, hz, 0.02, 0.095, 0.285, 0.175, 0.085, 0.245, 0.055);
  head = smin(head, brow, 0.06);

  const cheek = sdEllipsoid(ahx, hy, hz, 0.175, -0.055, 0.215, 0.095, 0.08, 0.09);
  head = smin(head, cheek, 0.07);

  const eyeSocket = sdEllipsoid(ahx, hy, hz, 0.11, 0.02, 0.31, 0.085, 0.055, 0.08);
  head = smax(head, -eyeSocket, 0.045);

  const noseBridge = sdTaperedCapsule(hx, hy, hz, 0, 0.075, 0.285, 0, -0.085, 0.375, 0.038, 0.045);
  const noseBase = sdEllipsoid(hx, hy, hz, 0, -0.10, 0.34, 0.058, 0.032, 0.048);
  head = smin(head, smin(noseBridge, noseBase, 0.035), 0.04);

  const lips = sdCapsule(ahx, hy, hz, 0.0, -0.195, 0.285, 0.075, -0.20, 0.265, 0.036);
  head = smin(head, lips, 0.04);
  const chinGroove = sdEllipsoid(hx, hy, hz, 0, -0.255, 0.295, 0.08, 0.028, 0.045);
  head = smax(head, -chinGroove, 0.03);
  const chinTip = sdEllipsoid(hx, hy, hz, 0, -0.325, 0.255, 0.095, 0.075, 0.085);
  head = smin(head, chinTip, 0.05);

  const ear = sdEllipsoid(ahx, hy, hz, 0.32, -0.03, -0.045, 0.045, 0.115, 0.065);
  head = smin(head, ear, 0.045);

  // --- 2. NECK & TRAPEZIUS ---
  const atx = Math.abs(tx);
  const neckCore = sdTaperedCapsule(tx, ty, tz, 0, 0.60, -0.01, 0, 0.06, 0.02, 0.18, 0.235);
  const scm = sdTaperedCapsule(atx, ty, tz, 0.15, 0.52, -0.04, 0.045, 0.08, 0.19, 0.065, 0.055);
  const trap = sdTaperedCapsule(atx, ty, tz, 0.12, 0.34, -0.06, 0.72, 0.02, -0.04, 0.145, 0.19);
  let neck = smin(neckCore, scm, 0.08);
  neck = smin(neck, trap, 0.14);

  // --- 3. BROAD ATHLETIC SHOULDERS, CLAVICLES, FULL CHEST & UPPER ARMS ---
  const clavicle = sdTaperedCapsule(atx, ty, tz, 0.07, 0.08, 0.21, 0.78, 0.03, 0.05, 0.078, 0.092);

  const chestUpper = sdEllipsoid(tx, ty, tz, 0, -0.30, 0.0, 0.86, 0.56, 0.40);
  const torsoLower = sdEllipsoid(tx, ty, tz, 0, -1.12, -0.02, 0.72, 0.94, 0.35);
  let torso = smin(chestUpper, torsoLower, 0.28);

  const pec = sdEllipsoid(atx, ty, tz, 0.35, -0.32, 0.24, 0.36, 0.26, 0.21);
  torso = smin(torso, pec, 0.14);
  const sternumHollow = sdEllipsoid(tx, ty, tz, 0, 0.07, 0.25, 0.075, 0.075, 0.07);
  torso = smax(torso, -sternumHollow, 0.05);
  torso = smin(torso, clavicle, 0.09);

  // Stronger, broader rounded deltoid shoulders + upper arms filling lower center like reference
  const deltoid = sdEllipsoid(atx, ty, tz, 0.94, -0.14, -0.01, 0.30, 0.34, 0.28);
  const upperArm = sdTaperedCapsule(atx, ty, tz, 0.98, -0.22, -0.01, 1.08, -1.85, -0.03, 0.245, 0.23);
  const arm = smin(deltoid, upperArm, 0.16);

  let body = smin(head, neck, 0.11);
  body = smin(body, torso, 0.17);
  body = smin(body, arm, 0.16);

  const bottomCut = -(ty + 1.72);
  return smax(body, bottomCut, 0.08);
}

function bustGradient(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  const e = 0.004;
  const dx = bustSDF(x + e, y, z) - bustSDF(x - e, y, z);
  const dy = bustSDF(x, y + e, z) - bustSDF(x, y - e, z);
  const dz = bustSDF(x, y, z + e) - bustSDF(x, y, z - e);
  return out.set(dx, dy, dz).normalize();
}

function projectToSurface(p: THREE.Vector3, grad: THREE.Vector3, iterations = 7): boolean {
  for (let i = 0; i < iterations; i++) {
    const d = bustSDF(p.x, p.y, p.z);
    if (Math.abs(d) < 0.0018) return true;
    bustGradient(p.x, p.y, p.z, grad);
    p.addScaledVector(grad, -d * 0.88);
  }
  return Math.abs(bustSDF(p.x, p.y, p.z)) < 0.012;
}

// True Linear-Space cosmic palette for the resting humanoid constellation:
// Crisp saturated warm amber/copper, electric magenta/pink on left rim, icy cyan on right rim!
function computeRestingColor(
  pos: THREE.Vector3,
  normal: THREE.Vector3,
  tier: number,
  rand: number,
  out: THREE.Color
) {
  const viewFresnel = Math.pow(1.0 - Math.max(0.0, Math.min(1.0, normal.z)), 1.7);
  const sideBias = Math.max(-1, Math.min(1, normal.x * 0.82 + pos.x * 0.42));

  // Rich linear-space RGB colors (vivid after ACES + sRGB OutputPass, zero milky pastel!)
  const cyan = new THREE.Color().setRGB(0.06, 0.62, 1.0, THREE.LinearSRGBColorSpace);
  const iceRim = new THREE.Color().setRGB(0.55, 0.88, 1.0, THREE.LinearSRGBColorSpace);
  const magenta = new THREE.Color().setRGB(0.92, 0.09, 0.56, THREE.LinearSRGBColorSpace);
  const violet = new THREE.Color().setRGB(0.38, 0.11, 0.92, THREE.LinearSRGBColorSpace);
  const warmAmber = new THREE.Color().setRGB(1.0, 0.36, 0.09, THREE.LinearSRGBColorSpace);
  const warmGold = new THREE.Color().setRGB(1.0, 0.64, 0.16, THREE.LinearSRGBColorSpace);

  const lrMix = sideBias * 0.5 + 0.5;
  out.copy(magenta).lerp(violet, 0.25 + rand * 0.25);
  out.lerp(cyan, THREE.MathUtils.smoothstep(lrMix, 0.32, 0.78));

  const interiorFactor = (1.0 - viewFresnel) * (0.5 + 0.5 * rand);

  if (tier === 2) {
    // Luminous star constellation anchor nodes (vivid warm gold, electric cyan, hot pink)
    if (rand < 0.52) {
      out.copy(warmGold).lerp(warmAmber, rand * 0.7);
    } else if (rand < 0.82) {
      out.copy(cyan).lerp(iceRim, 0.55);
    } else {
      out.copy(magenta).lerp(iceRim, 0.35);
    }
  } else if (tier === 0) {
    // Geodesic constellation filament dots: warm amber/copper interior + cyan/magenta rim
    out.lerp(warmAmber, interiorFactor * 0.68);
    out.lerp(lrMix > 0.52 ? iceRim : magenta, viewFresnel * 0.45);
  } else if (tier === 1) {
    // Sculptural surface particles
    out.lerp(warmAmber, interiorFactor * 0.48);
    out.lerp(lrMix > 0.52 ? iceRim : magenta, Math.pow(viewFresnel, 2.0) * 0.55);
  } else {
    // Porous outer halo spores
    out.lerp(violet, 0.4);
    if (lrMix > 0.52) out.lerp(cyan, 0.6);
    else out.lerp(magenta, 0.55);
  }
}

export function generateBustParticles(texSize = 160): BustParticleData {
  const totalSlots = texSize * texSize; // 25,600 GPU particles
  const rng = createRng(20261223);

  const restPositions = new Float32Array(totalSlots * 4);
  const normalsAndMeta = new Float32Array(totalSlots * 4);
  const baseColors = new Float32Array(totalSlots * 4);

  const p = new THREE.Vector3();
  const grad = new THREE.Vector3();
  const color = new THREE.Color();

  let writeIdx = 0;

  const pushParticle = (
    pos: THREE.Vector3,
    normal: THREE.Vector3,
    tier: number,
    sizeWeight: number,
    alphaWeight: number
  ) => {
    if (writeIdx >= totalSlots) return;
    const i4 = writeIdx * 4;
    const seed = rng();

    // Framing matches ref/homePage.png: top of head ~y=0.58, broad shoulders ~y=-0.95, chest extending cleanly to bottom
    const scale = 1.24;
    const sx = pos.x * scale;
    const sy = pos.y * scale - 1.12;
    const sz = pos.z * scale + 0.14;

    restPositions[i4 + 0] = sx;
    restPositions[i4 + 1] = sy;
    restPositions[i4 + 2] = sz;
    restPositions[i4 + 3] = seed;

    normalsAndMeta[i4 + 0] = normal.x;
    normalsAndMeta[i4 + 1] = normal.y;
    normalsAndMeta[i4 + 2] = normal.z;
    normalsAndMeta[i4 + 3] = tier + Math.min(0.95, Math.max(0.05, sizeWeight));

    computeRestingColor(pos, normal, tier, seed, color);
    baseColors[i4 + 0] = color.r;
    baseColors[i4 + 1] = color.g;
    baseColors[i4 + 2] = color.b;
    baseColors[i4 + 3] = alphaWeight;

    writeIdx++;
  };

  // Region-balanced sampling: ensures chest/shoulders/arms are JUST as richly sculpted as the head!
  const sampleSurfacePoint = (
    outPos: THREE.Vector3,
    outNorm: THREE.Vector3,
    region: "head" | "torso" | "any"
  ): boolean => {
    for (let attempt = 0; attempt < 20; attempt++) {
      let rx: number;
      let ry: number;
      let rz: number;
      if (region === "head") {
        rx = (rng() * 2 - 1) * 0.56;
        ry = 0.32 + rng() * 1.18;
        rz = (rng() * 2 - 1) * 0.56;
      } else if (region === "torso") {
        rx = (rng() * 2 - 1) * 1.42;
        ry = -1.66 + rng() * 2.02;
        rz = (rng() * 2 - 1) * 0.64;
      } else {
        rx = (rng() * 2 - 1) * 1.42;
        ry = -1.66 + rng() * 3.16;
        rz = (rng() * 2 - 1) * 0.64;
      }
      outPos.set(rx, ry, rz);
      if (projectToSurface(outPos, outNorm, 7)) {
        // Keep visible front/side surface clean so front silhouette never gets muddy
        if (outPos.y > -1.64 && (outNorm.z > -0.22 || rng() < 0.12)) {
          bustGradient(outPos.x, outPos.y, outPos.z, outNorm);
          return true;
        }
      }
    }
    return false;
  };

  // --- TIER C: Dedicated Head + Torso Poisson-Disk Constellation Star Anchor Nodes ---
  const anchors: { pos: THREE.Vector3; norm: THREE.Vector3 }[] = [];

  const populateAnchors = (
    region: "head" | "torso",
    targetAddition: number,
    minDist: number,
    maxAttempts: number
  ) => {
    const startLen = anchors.length;
    const minDistSq = minDist * minDist;
    let attempts = 0;
    while (anchors.length - startLen < targetAddition && attempts < maxAttempts) {
      attempts++;
      if (!sampleSurfacePoint(p, grad, region)) continue;
      if (grad.z < -0.10) continue;

      let tooClose = false;
      for (let j = 0; j < anchors.length; j++) {
        if (anchors[j].pos.distanceToSquared(p) < minDistSq) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        const posClone = p.clone();
        const normClone = grad.clone();
        anchors.push({ pos: posClone, norm: normClone });
        pushParticle(posClone, normClone, 2, 0.68 + rng() * 0.27, 0.98);
      }
    }
  };

  // 1. Head & neck constellation landmarks (~85 nodes)
  populateAnchors("head", 85, 0.115, 5000);
  // 2. Shoulders, clavicles, chest & upper arms constellation landmarks (~220 nodes)
  populateAnchors("torso", 220, 0.175, 14000);
  const targetAnchors = anchors.length;

  // --- TIER A: ~12,200 Geodesic Constellation Filament Particles (uniformly across ALL head + torso edges!) ---
  const edgeSet = new Set<number>();
  const edgeTargetCount = 12200;
  const edges: [number, number][] = [];

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const dists: { idx: number; d2: number }[] = [];
    const maxEdgeLen = a.pos.y > 0.38 ? 0.34 : 0.56;
    const maxEdgeLenSq = maxEdgeLen * maxEdgeLen;

    for (let j = 0; j < anchors.length; j++) {
      if (i === j) continue;
      const d2 = a.pos.distanceToSquared(anchors[j].pos);
      if (d2 < maxEdgeLenSq) {
        dists.push({ idx: j, d2 });
      }
    }
    dists.sort((u, v) => u.d2 - v.d2);
    const maxNeighbors = Math.min(4, dists.length);
    for (let k = 0; k < maxNeighbors; k++) {
      const j = dists[k].idx;
      const lo = Math.min(i, j);
      const hi = Math.max(i, j);
      const key = lo * 1000 + hi;
      if (!edgeSet.has(key)) {
        edgeSet.add(key);
        edges.push([lo, hi]);
      }
    }
  }

  // Distribute filament particles evenly across every single edge (head, neck, shoulders, chest & arms!)
  const totalEdges = Math.max(1, edges.length);
  const exactPerEdge = edgeTargetCount / totalEdges;
  const edgePt = new THREE.Vector3();
  const edgeNorm = new THREE.Vector3();
  let accum = 0;

  for (let e = 0; e < edges.length && writeIdx < targetAnchors + edgeTargetCount; e++) {
    const [iA, iB] = edges[e];
    const pA = anchors[iA].pos;
    const pB = anchors[iB].pos;
    accum += exactPerEdge;
    const samplesThisEdge = Math.max(4, Math.floor(accum));
    accum -= samplesThisEdge;

    for (let s = 1; s <= samplesThisEdge; s++) {
      if (writeIdx >= targetAnchors + edgeTargetCount) break;
      const t = (s - 0.5 + (rng() - 0.5) * 0.4) / samplesThisEdge;
      edgePt.lerpVectors(pA, pB, t);
      edgePt.x += (rng() - 0.5) * 0.006;
      edgePt.y += (rng() - 0.5) * 0.006;
      edgePt.z += (rng() - 0.5) * 0.006;
      projectToSurface(edgePt, edgeNorm, 3);
      bustGradient(edgePt.x, edgePt.y, edgePt.z, edgeNorm);

      const rimBoost = 1.0 - Math.max(0, edgeNorm.z);
      const torsoLift = edgePt.y < 0.25 ? 0.14 : 0.0;
      pushParticle(
        edgePt,
        edgeNorm,
        0,
        0.24 + rimBoost * 0.24 + rng() * 0.12,
        Math.min(0.95, 0.50 + rimBoost * 0.36 + torsoLift)
      );
    }
  }

  // --- TIER B: ~10,200 Sculptural Surface & Silhouette Rim Particles (strong chest/shoulders + crisp head) ---
  const auraReserve = 2850;
  const surfaceTarget = totalSlots - auraReserve;
  let guard = 0;
  while (writeIdx < surfaceTarget && guard < 150000) {
    guard++;
    const region = rng() < 0.24 ? "head" : "torso";
    if (!sampleSurfacePoint(p, grad, region)) continue;

    const grazing = 1.0 - Math.abs(grad.z);
    const isFacialFeature = p.y > 0.52 && p.y < 1.15 && p.z > 0.14;
    const isShoulderOrCollar = p.y > -0.55 && p.y < 0.25;
    const acceptProb =
      0.26 +
      grazing * 0.68 +
      (isFacialFeature ? 0.30 : 0.0) +
      (isShoulderOrCollar ? 0.28 : 0.0);
    if (rng() > acceptProb) continue;

    const microLift = (rng() - 0.38) * 0.014;
    p.addScaledVector(grad, microLift);

    const sizeW = 0.15 + grazing * 0.28 + rng() * 0.16;
    const torsoBoost = p.y < 0.25 ? 0.14 : 0.0;
    const alphaW = 0.28 + grazing * 0.52 + (isFacialFeature ? 0.12 : 0.0) + torsoBoost;
    pushParticle(p, grad, 1, sizeW, Math.min(0.90, alphaW));
  }

  // --- TIER D: ~2,900 Porous Halo & Drifting Contour Spores ---
  let auraGuard = 0;
  while (writeIdx < totalSlots && auraGuard < 45000) {
    auraGuard++;
    const region = rng() < 0.34 ? "head" : "torso";
    if (!sampleSurfacePoint(p, grad, region)) continue;

    const grazing = 1.0 - Math.abs(grad.z);
    if (rng() > 0.20 + grazing * 0.80) continue;

    const driftDist = 0.02 + Math.pow(rng(), 1.7) * 0.24;
    p.addScaledVector(grad, driftDist);
    p.x += (rng() - 0.5) * 0.05;
    p.y += (rng() - 0.5) * 0.05;
    p.z += (rng() - 0.5) * 0.05;

    const fade = Math.max(0.14, 1.0 - driftDist / 0.26);
    pushParticle(p, grad, 3, 0.14 + rng() * 0.28, fade * (0.24 + rng() * 0.36));
  }

  return {
    count: writeIdx,
    texSize,
    restPositions,
    normalsAndMeta,
    baseColors,
  };
}
