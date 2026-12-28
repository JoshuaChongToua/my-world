import * as THREE from "three";
import type {
  MuseumFragmentItem,
  MuseumWorldData,
  PlinthPlacement,
  RoomBounds,
} from "./types";

const floorVert = /* glsl */ `
varying vec3 vWorldPos;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const floorFrag = /* glsl */ `
precision highp float;
varying vec3 vWorldPos;

uniform float uTime;
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;
uniform float uMinZ;
uniform float uMaxZ;

void main() {
  vec2 p = vWorldPos.xz;

  // Deep obsidian polished architectural slate
  vec3 col = vec3(0.011, 0.009, 0.022);

  // Subtle architectural stone tile grid (2.2m panels)
  vec2 grid = abs(fract(p / 2.2 - 0.5) - 0.5) / fwidth(p / 2.2);
  float line = 1.0 - min(min(grid.x, grid.y), 1.0);
  col += vec3(0.05, 0.045, 0.095) * line * 0.34;

  // Center nave runner recessed twin neon guide lines
  float railDist = min(abs(p.x - 1.45), abs(p.x + 1.45));
  float railMask = smoothstep(uMinZ + 2.2, uMinZ + 4.2, p.y) * smoothstep(uMaxZ - 0.6, uMaxZ - 2.4, p.y);
  float railCore = exp(-railDist * 55.0) * railMask;
  float railGlow = exp(-railDist * 8.5) * railMask;

  float wave = 0.5 + 0.5 * sin(p.y * 0.25 - uTime * 0.65);
  vec3 accent = mix(uPrimaryColor, uSecondaryColor, wave);
  col += accent * (railCore * 0.65 + railGlow * 0.14);

  // Soft distance vignette into cosmic darkness at gallery edges
  float sideFade = smoothstep(6.8, 1.8, abs(p.x));
  col *= mix(0.55, 1.0, sideFade);

  gl_FragColor = vec4(col, 1.0);
}
`;

export interface BuiltGallery {
  group: THREE.Group;
  roomBounds: RoomBounds;
  placements: PlinthPlacement[];
  spawnPosition: THREE.Vector3;
  exitPortalPosition: THREE.Vector3;
  update: (elapsed: number) => void;
  dispose: () => void;
}

export function buildMuseumGallery(
  world: MuseumWorldData,
  fragments: MuseumFragmentItem[]
): BuiltGallery {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const halfWidth = 6.4;
  const ceilingY = 6.2;
  const baySpacing = 6.0;

  // Pair up fragments on left & right alcoves; if odd count, final fragment takes the hero apse!
  const hasCenterHero = fragments.length % 2 === 1;
  const pairedCount = hasCenterHero ? fragments.length - 1 : fragments.length;
  const bayRows = Math.max(1, Math.ceil(pairedCount / 2));

  const entranceZ = 5.4;
  const firstBayZ = -1.6;
  const lastBayZ = firstBayZ - (bayRows - 1) * baySpacing;
  const farWallZ = hasCenterHero ? lastBayZ - 7.0 : lastBayZ - 5.4;
  const roomLength = entranceZ - farWallZ;
  const roomCenterZ = (entranceZ + farWallZ) * 0.5;

  const roomBounds: RoomBounds = {
    minX: -halfWidth,
    maxX: halfWidth,
    minZ: farWallZ,
    maxZ: entranceZ,
    ceilingY,
  };

  const exitPortalPosition = new THREE.Vector3(0, 0, entranceZ - 0.55);
  const spawnPosition = new THREE.Vector3(0, 0, entranceZ - 3.0);

  // Compute dynamic plinth placements & ideal focus camera anchors
  const placements: PlinthPlacement[] = [];
  const wallOffsetX = 4.35;

  for (let i = 0; i < pairedCount; i++) {
    const frag = fragments[i];
    const row = Math.floor(i / 2);
    const isLeft = i % 2 === 0;
    const z = firstBayZ - row * baySpacing;
    const x = isLeft ? -wallOffsetX : wallOffsetX;
    // Slight museum-grade angle inward toward the central walkway
    const rotationY = isLeft ? Math.PI * 0.5 - 0.14 : -Math.PI * 0.5 + 0.14;

    const forward = new THREE.Vector3(Math.sin(rotationY), 0, Math.cos(rotationY));
    const position = new THREE.Vector3(x, 0, z);
    const focusCameraLookAt = new THREE.Vector3(x, 2.2, z);
    const focusCameraPos = position
      .clone()
      .addScaledVector(forward, 3.05)
      .add(new THREE.Vector3(0, 2.08, 0));
    const interactionPoint = position.clone().addScaledVector(forward, 1.75);

    placements.push({
      fragment: frag,
      position,
      rotationY,
      side: isLeft ? "left" : "right",
      focusCameraPos,
      focusCameraLookAt,
      interactionPoint,
    });
  }

  if (hasCenterHero) {
    const heroFrag = fragments[fragments.length - 1];
    const heroZ = farWallZ + 2.4;
    const position = new THREE.Vector3(0, 0, heroZ);
    const rotationY = 0;
    const focusCameraLookAt = new THREE.Vector3(0, 2.2, heroZ);
    const focusCameraPos = new THREE.Vector3(0, 2.08, heroZ + 3.25);
    const interactionPoint = new THREE.Vector3(0, 0, heroZ + 1.85);

    placements.push({
      fragment: heroFrag,
      position,
      rotationY,
      side: "center",
      focusCameraPos,
      focusCameraLookAt,
      interactionPoint,
    });
  }

  // --- MATERIALS ---
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x090813,
    roughness: 0.78,
    metalness: 0.18,
  });
  const pilasterMat = new THREE.MeshStandardMaterial({
    color: 0x100e20,
    roughness: 0.55,
    metalness: 0.35,
  });
  const ceilingMat = new THREE.MeshStandardMaterial({
    color: 0x05040b,
    roughness: 0.9,
    metalness: 0.1,
  });

  const primaryCol = new THREE.Color().setRGB(
    ...world.primaryColor,
    THREE.LinearSRGBColorSpace
  );
  const secondaryCol = new THREE.Color().setRGB(
    ...world.secondaryColor,
    THREE.LinearSRGBColorSpace
  );

  const primaryNeonMat = new THREE.MeshBasicMaterial({
    color: primaryCol.clone().multiplyScalar(1.3),
  });
  const secondaryNeonMat = new THREE.MeshBasicMaterial({
    color: secondaryCol.clone().multiplyScalar(1.25),
  });

  disposables.push(wallMat, pilasterMat, ceilingMat, primaryNeonMat, secondaryNeonMat);

  // --- 1. OBSIDIAN REFLECTIVE GLSL FLOOR ---
  const floorUniforms = {
    uTime: { value: 0 },
    uPrimaryColor: { value: primaryCol.clone() },
    uSecondaryColor: { value: secondaryCol.clone() },
    uMinZ: { value: farWallZ },
    uMaxZ: { value: entranceZ },
  };
  const floorGeo = new THREE.PlaneGeometry(halfWidth * 2, roomLength, 1, 1);
  const floorMat = new THREE.ShaderMaterial({
    vertexShader: floorVert,
    fragmentShader: floorFrag,
    uniforms: floorUniforms,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0, 0, roomCenterZ);
  group.add(floorMesh);
  disposables.push(floorGeo, floorMat);

  // --- 2. WALLS & CEILING SHELL ---
  const sideWallGeo = new THREE.PlaneGeometry(roomLength, ceilingY);
  const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
  leftWall.position.set(-halfWidth, ceilingY * 0.5, roomCenterZ);
  leftWall.rotation.y = Math.PI / 2;

  const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
  rightWall.position.set(halfWidth, ceilingY * 0.5, roomCenterZ);
  rightWall.rotation.y = -Math.PI / 2;

  const endWallGeo = new THREE.PlaneGeometry(halfWidth * 2, ceilingY);
  const farWall = new THREE.Mesh(endWallGeo, wallMat);
  farWall.position.set(0, ceilingY * 0.5, farWallZ);

  const nearWall = new THREE.Mesh(endWallGeo, wallMat);
  nearWall.position.set(0, ceilingY * 0.5, entranceZ);
  nearWall.rotation.y = Math.PI;

  const ceilingGeo = new THREE.PlaneGeometry(halfWidth * 2, roomLength);
  const ceiling = new THREE.Mesh(ceilingGeo, ceilingMat);
  ceiling.position.set(0, ceilingY, roomCenterZ);
  ceiling.rotation.x = Math.PI / 2;

  group.add(leftWall, rightWall, farWall, nearWall, ceiling);
  disposables.push(sideWallGeo, endWallGeo, ceilingGeo);

  // --- 3. ARCHITECTURAL ALCOVE PILASTERS, CEILING RIBS & NEON COVES ---
  const pilasterGeo = new THREE.BoxGeometry(0.45, ceilingY, 0.55);
  const ribGeo = new THREE.BoxGeometry(halfWidth * 2, 0.34, 0.42);
  const coveLightGeo = new THREE.BoxGeometry(halfWidth * 2 - 1.2, 0.045, 0.06);
  const verticalAccentGeo = new THREE.BoxGeometry(0.04, ceilingY - 1.0, 0.04);

  const ribCount = Math.max(3, Math.ceil(roomLength / baySpacing) + 1);
  for (let i = 0; i < ribCount; i++) {
    const t = i / Math.max(1, ribCount - 1);
    const z = THREE.MathUtils.lerp(entranceZ - 1.8, farWallZ + 1.4, t);

    const leftPilaster = new THREE.Mesh(pilasterGeo, pilasterMat);
    leftPilaster.position.set(-halfWidth + 0.22, ceilingY * 0.5, z);
    const rightPilaster = new THREE.Mesh(pilasterGeo, pilasterMat);
    rightPilaster.position.set(halfWidth - 0.22, ceilingY * 0.5, z);

    const rib = new THREE.Mesh(ribGeo, pilasterMat);
    rib.position.set(0, ceilingY - 0.17, z);

    const accentMat = i % 2 === 0 ? primaryNeonMat : secondaryNeonMat;
    const coveStrip = new THREE.Mesh(coveLightGeo, accentMat);
    coveStrip.position.set(0, ceilingY - 0.36, z);

    const leftAccent = new THREE.Mesh(verticalAccentGeo, accentMat);
    leftAccent.position.set(-halfWidth + 0.46, ceilingY * 0.5, z);
    const rightAccent = new THREE.Mesh(verticalAccentGeo, accentMat);
    rightAccent.position.set(halfWidth - 0.46, ceilingY * 0.5, z);

    group.add(leftPilaster, rightPilaster, rib, coveStrip, leftAccent, rightAccent);
  }
  disposables.push(pilasterGeo, ribGeo, coveLightGeo, verticalAccentGeo);

  // Far-wall architectural focal halo framing the end of the nave
  const apseRingGeo = new THREE.TorusGeometry(2.35, 0.028, 12, 72);
  const apseRing = new THREE.Mesh(apseRingGeo, secondaryNeonMat);
  apseRing.position.set(0, 3.1, farWallZ + 0.08);
  group.add(apseRing);
  disposables.push(apseRingGeo);

  // --- 4. GALLERY LIGHTING (BALANCED DIRECTIONAL + SOFT NAVE POINTS) ---
  const hemiLight = new THREE.HemisphereLight(0x8899ff, 0x160b24, 0.9);
  group.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xeef4ff, 1.15);
  dirLight.position.set(3.5, 9.0, 5.0);
  group.add(dirLight);

  // Place soft architectural gallery lights spaced cleanly down the nave (bounded for 60 FPS)
  const lightSteps = Math.min(5, Math.max(2, Math.ceil(roomLength / 9)));
  for (let i = 0; i < lightSteps; i++) {
    const t = i / Math.max(1, lightSteps - 1);
    const z = THREE.MathUtils.lerp(entranceZ - 2.5, farWallZ + 2.5, t);
    const color = i % 2 === 0 ? primaryCol : secondaryCol;
    const pt = new THREE.PointLight(color, 6.5, 14, 1.7);
    pt.position.set(0, ceilingY - 1.1, z);
    group.add(pt);
  }

  // --- 5. DRIFTING AMBIENT COSMIC DUST INSIDE THE GALLERY ---
  const dustCount = Math.min(360, Math.max(140, Math.floor(roomLength * 12)));
  const dustPositions = new Float32Array(dustCount * 3);
  let seed = 42019;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3 + 0] = (rand() * 2 - 1) * (halfWidth - 0.6);
    dustPositions[i * 3 + 1] = 0.4 + rand() * (ceilingY - 1.0);
    dustPositions[i * 3 + 2] = farWallZ + 0.8 + rand() * (roomLength - 1.6);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xb8d4ff,
    size: 0.045,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  group.add(dustPoints);
  disposables.push(dustGeo, dustMat);

  const update = (elapsed: number) => {
    floorUniforms.uTime.value = elapsed;
    apseRing.rotation.z = elapsed * 0.06;
    dustPoints.position.y = Math.sin(elapsed * 0.35) * 0.12;
  };

  const dispose = () => {
    for (const item of disposables) {
      item.dispose();
    }
  };

  return {
    group,
    roomBounds,
    placements,
    spawnPosition,
    exitPortalPosition,
    update,
    dispose,
  };
}
