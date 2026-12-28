import * as THREE from "three";
import { GLSL_NOISE_COMMON } from "@/lib/webgl/shaders/noise.glsl";
import type { AabbCollider, PlinthPlacement } from "./types";

const frameVert = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * Custom GLSL museum frame shader supporting 3 distinct visual states:
 * 1) Real fragment image (`uHasTexture = 1`, `uLocked = 0`): crisp artwork with subtle museum lighting & neon bevel rim.
 * 2) Procedural cosmic fallback (`uHasTexture = 0`, `uLocked = 0`): volumetric nebula + sacred ring watermark when no local image is mapped yet.
 * 3) Masked / locked veil (`uLocked = 1`): darkened frosted distortion + holographic scanlines + glowing geometric seal emblem.
 */
const frameFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform sampler2D uTexture;
uniform float uHasTexture;
uniform float uLocked;
uniform float uTime;
uniform float uSeed;
uniform float uHighlight; // 0..1 when player approaches or inspects
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;

${GLSL_NOISE_COMMON}

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

float sdCircle(vec2 p, float r) {
  return length(p) - r;
}

void main() {
  vec2 aspect = vec2(1.54, 1.0);
  vec2 p = (vUv - 0.5) * aspect;

  // Base procedural cosmic artwork (used as fallback or subtle backdrop)
  float t = uTime * 0.16;
  float warp = fbm3(vec3(p * 2.2 + uSeed, t));
  float nebA = fbm3(vec3(p * 3.1 + warp * 0.65, t * 0.8 + uSeed * 0.5));
  float nebB = fbm3(vec3(p * 5.4 - warp * 0.50, -t * 0.6 + uSeed));

  vec3 procCol = vec3(0.012, 0.008, 0.028);
  procCol += mix(uPrimaryColor, uSecondaryColor, smoothstep(-0.2, 0.6, nebA)) * smoothstep(-0.25, 0.72, nebA) * 0.45;
  procCol += uSecondaryColor * smoothstep(0.12, 0.78, nebB) * 0.36;

  // Sacred geometric ring watermark for procedural fallback fragments
  float ring1 = exp(-abs(length(p) - 0.28) * 95.0);
  float ring2 = exp(-abs(length(p) - 0.36) * 120.0) * (0.45 + 0.55 * sin(atan(p.y, p.x) * 6.0 + uTime * 0.5));
  float diamond = exp(-abs(abs(p.x) + abs(p.y) - 0.24) * 95.0);
  procCol += mix(uPrimaryColor, vec3(0.95, 0.96, 1.0), 0.5) * (ring1 * 0.52 + ring2 * 0.35 + diamond * 0.40);

  vec3 artCol = procCol;

  if (uHasTexture > 0.5) {
    if (uLocked > 0.5) {
      // Frosted dark veil blur over the underlying image when masked
      vec2 blurOff = vec2(0.022, 0.018);
      vec2 warpUv = vUv + vec2(
        snoise(vec3(p * 6.0, uTime * 0.25)),
        snoise(vec3(p * 6.0 + 3.1, -uTime * 0.22))
      ) * 0.024;
      vec3 s0 = texture2D(uTexture, clamp(warpUv, 0.01, 0.99)).rgb;
      vec3 s1 = texture2D(uTexture, clamp(warpUv + blurOff, 0.01, 0.99)).rgb;
      vec3 s2 = texture2D(uTexture, clamp(warpUv - blurOff, 0.01, 0.99)).rgb;
      vec3 s3 = texture2D(uTexture, clamp(warpUv + vec2(blurOff.x, -blurOff.y), 0.01, 0.99)).rgb;
      artCol = (s0 + s1 + s2 + s3) * 0.25;
    } else {
      artCol = texture2D(uTexture, clamp(vUv, 0.002, 0.998)).rgb;
    }
  }

  // Subtle museum gallery spotlight gradient across the frame
  float spotGrad = 0.84 + 0.22 * smoothstep(0.0, 0.95, vUv.y) + uHighlight * 0.14;
  artCol *= spotGrad;

  if (uLocked > 0.5) {
    // Dedicated dark-veil / sealed treatment for fragment.masque === true
    float luma = dot(artCol, vec3(0.299, 0.587, 0.114));
    artCol = mix(vec3(luma), artCol, 0.18) * 0.22;

    // Swirling obsidian mist across the sealed glass
    float veilNoise = fbm3(vec3(p * 3.8, uTime * 0.22 + uSeed));
    artCol += vec3(0.06, 0.018, 0.11) * (0.45 + 0.55 * smoothstep(-0.2, 0.65, veilNoise));

    // Subtle holographic scanlines
    float scan = 0.5 + 0.5 * sin(vUv.y * 140.0 + uTime * 1.4);
    artCol += vec3(0.18, 0.05, 0.26) * scan * 0.08;

    // Centered geometric lock / seal emblem
    float pulse = 0.72 + 0.28 * sin(uTime * 1.8 + uSeed);
    float outerSeal = exp(-abs(sdCircle(p, 0.17)) * 95.0);
    float innerSeal = exp(-abs(sdCircle(p, 0.125)) * 120.0);
    float shackle = exp(-abs(sdCircle(p - vec2(0.0, 0.032), 0.042)) * 120.0) * smoothstep(0.015, 0.035, p.y);
    float bodyBox = smoothstep(0.006, -0.006, sdRoundedBox(p - vec2(0.0, -0.025), vec2(0.055, 0.042), 0.01));
    float keyhole = smoothstep(0.016, 0.006, length(p - vec2(0.0, -0.020)));

    vec3 lockGlow = mix(vec3(0.76, 0.18, 0.58), vec3(0.38, 0.62, 1.0), 0.35 + 0.35 * sin(uTime * 0.9));
    float sealEnergy = (outerSeal * 0.85 + innerSeal * 0.45 + shackle * 0.95) * (0.85 + uHighlight * 0.45) * pulse;
    artCol += lockGlow * sealEnergy;
    artCol = mix(artCol, lockGlow * (0.55 + uHighlight * 0.35), bodyBox * (1.0 - keyhole * 0.82) * 0.75);
  } else {
    // Subtle diagonal glass specular gleam
    float gleam = exp(-pow((vUv.x * 0.75 + vUv.y * 0.5 - 0.64) * 7.0, 2.0));
    artCol += mix(uPrimaryColor, vec3(1.0), 0.4) * gleam * (0.04 + uHighlight * 0.06);
  }

  // Luminous neon inner border framing the artwork
  float boxSd = sdRoundedBox(p, vec2(0.745, 0.475), 0.022);
  float rim = exp(-abs(boxSd) * 145.0);
  float softGlow = exp(-abs(boxSd) * 32.0);
  float arcNoise = snoise(vec3(p * 11.0 + uSeed, uTime * 0.85));
  float borderWave = 0.5 + 0.5 * sin(atan(p.y, p.x) * 2.0 + uTime * 0.5 + uSeed);

  vec3 borderCol = uLocked > 0.5
    ? mix(vec3(0.56, 0.12, 0.46), vec3(0.24, 0.08, 0.55), borderWave)
    : mix(uPrimaryColor, uSecondaryColor, borderWave);

  float rimStrength = (0.65 + uHighlight * 0.75) * (0.85 + 0.15 * arcNoise);
  vec3 finalCol = artCol + borderCol * (rim * 0.95 + softGlow * 0.26) * rimStrength;

  gl_FragColor = vec4(finalCol, 1.0);
}
`;

export interface FragmentPlinthInstance {
  placement: PlinthPlacement;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  collider: AabbCollider;
  update: (elapsed: number, proximityAmount: number, isFocused: boolean) => void;
  dispose: () => void;
}

export function createFragmentPlinth(
  placement: PlinthPlacement,
  textureLoader: THREE.TextureLoader,
  fallbackTexture: THREE.DataTexture
): FragmentPlinthInstance {
  const { fragment, position, rotationY } = placement;
  const group = new THREE.Group();
  group.position.copy(position);
  group.rotation.y = rotationY;

  const disposables: { dispose: () => void }[] = [];
  let loadedTexture: THREE.Texture | null = null;

  // Materials
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x0b0a14,
    roughness: 0.42,
    metalness: 0.35,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1c1a2e,
    roughness: 0.25,
    metalness: 0.78,
  });
  const accentColor = fragment.masque
    ? new THREE.Color().setRGB(0.62, 0.14, 0.48, THREE.LinearSRGBColorSpace)
    : new THREE.Color().setRGB(...fragment.media.palette.primary, THREE.LinearSRGBColorSpace);

  const neonMat = new THREE.MeshBasicMaterial({
    color: accentColor.clone().multiplyScalar(1.35),
  });
  const plaqueMat = new THREE.MeshStandardMaterial({
    color: 0x121022,
    roughness: 0.35,
    metalness: 0.65,
  });

  disposables.push(stoneMat, trimMat, neonMat, plaqueMat);

  // 1. Stepped monolith pedestal base
  const plinthBaseGeo = new THREE.BoxGeometry(2.95, 0.22, 1.15);
  const plinthBase = new THREE.Mesh(plinthBaseGeo, stoneMat);
  plinthBase.position.set(0, 0.11, 0);
  group.add(plinthBase);

  const plinthBodyGeo = new THREE.BoxGeometry(2.62, 0.92, 0.88);
  const plinthBody = new THREE.Mesh(plinthBodyGeo, stoneMat);
  plinthBody.position.set(0, 0.68, 0);
  group.add(plinthBody);

  // Glowing neon collar seam around pedestal top
  const neonCollarGeo = new THREE.BoxGeometry(2.68, 0.032, 0.93);
  const neonCollar = new THREE.Mesh(neonCollarGeo, neonMat);
  neonCollar.position.set(0, 1.14, 0);
  group.add(neonCollar);

  // Floor halo strip under base
  const floorStripGeo = new THREE.BoxGeometry(3.04, 0.02, 1.24);
  const floorStrip = new THREE.Mesh(floorStripGeo, neonMat);
  floorStrip.position.set(0, 0.01, 0);
  group.add(floorStrip);

  // 2. Sculpted outer display frame housing the luminous artwork
  const frameBackGeo = new THREE.BoxGeometry(2.74, 1.84, 0.14);
  const frameBack = new THREE.Mesh(frameBackGeo, trimMat);
  frameBack.position.set(0, 2.26, -0.04);
  group.add(frameBack);

  // Vertical support stanchions connecting pedestal to frame
  const strutGeo = new THREE.BoxGeometry(0.11, 0.36, 0.14);
  const leftStrut = new THREE.Mesh(strutGeo, trimMat);
  leftStrut.position.set(-0.88, 1.24, -0.04);
  const rightStrut = new THREE.Mesh(strutGeo, trimMat);
  rightStrut.position.set(0.88, 1.24, -0.04);
  group.add(leftStrut, rightStrut);

  // Subtle sloped museum cartel plaque on the front pedestal face
  const plaqueGeo = new THREE.BoxGeometry(0.95, 0.22, 0.04);
  const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
  plaque.position.set(0, 0.88, 0.46);
  plaque.rotation.x = -0.32;
  group.add(plaque);

  const plaqueBarGeo = new THREE.BoxGeometry(0.72, 0.015, 0.045);
  const plaqueBar = new THREE.Mesh(plaqueBarGeo, neonMat);
  plaqueBar.position.set(0, 0.96, 0.45);
  plaqueBar.rotation.x = -0.32;
  group.add(plaqueBar);

  disposables.push(
    plinthBaseGeo,
    plinthBodyGeo,
    neonCollarGeo,
    floorStripGeo,
    frameBackGeo,
    strutGeo,
    plaqueGeo,
    plaqueBarGeo
  );

  // 3. Luminous GLSL artwork plane (image / procedural fallback / masked lock shader)
  const artUniforms = {
    uTexture: { value: fallbackTexture as THREE.Texture },
    uHasTexture: { value: 0.0 },
    uLocked: { value: fragment.masque ? 1.0 : 0.0 },
    uTime: { value: 0.0 },
    uSeed: { value: fragment.media.seed },
    uHighlight: { value: 0.0 },
    uPrimaryColor: {
      value: new THREE.Color().setRGB(
        ...fragment.media.palette.primary,
        THREE.LinearSRGBColorSpace
      ),
    },
    uSecondaryColor: {
      value: new THREE.Color().setRGB(
        ...fragment.media.palette.secondary,
        THREE.LinearSRGBColorSpace
      ),
    },
  };

  if (fragment.media.kind === "image") {
    loadedTexture = textureLoader.load(
      fragment.media.src,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = 4;
        artUniforms.uTexture.value = tex;
        artUniforms.uHasTexture.value = 1.0;
      },
      undefined,
      () => {
        // Fallback gracefully to procedural cosmic shader if image fails to load
        artUniforms.uHasTexture.value = 0.0;
      }
    );
  }

  const artGeo = new THREE.PlaneGeometry(2.56, 1.66, 1, 1);
  const artMat = new THREE.ShaderMaterial({
    vertexShader: frameVert,
    fragmentShader: frameFrag,
    uniforms: artUniforms,
  });
  const artMesh = new THREE.Mesh(artGeo, artMat);
  artMesh.position.set(0, 2.26, 0.045);
  artMesh.userData.fragmentId = fragment.id;
  group.add(artMesh);
  disposables.push(artGeo, artMat);

  // Invisible slightly wider hit plane for effortless click-to-inspect
  const hitGeo = new THREE.BoxGeometry(2.9, 3.1, 1.1);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.set(0, 1.6, 0);
  hitMesh.userData.fragmentId = fragment.id;
  group.add(hitMesh);
  disposables.push(hitGeo, hitMat);

  // Compute world-space AABB collider from rotated plinth footprint
  const halfW = 1.54;
  const halfD = 0.64;
  const absCos = Math.abs(Math.cos(rotationY));
  const absSin = Math.abs(Math.sin(rotationY));
  const extentX = halfW * absCos + halfD * absSin;
  const extentZ = halfW * absSin + halfD * absCos;

  const collider: AabbCollider = {
    id: `plinth-${fragment.id}`,
    minX: position.x - extentX,
    maxX: position.x + extentX,
    minZ: position.z - extentZ,
    maxZ: position.z + extentZ,
  };

  let smoothHighlight = 0;

  const update = (elapsed: number, proximityAmount: number, isFocused: boolean) => {
    const targetHighlight = isFocused ? 1.0 : proximityAmount;
    smoothHighlight += (targetHighlight - smoothHighlight) * 0.1;

    artUniforms.uTime.value = elapsed;
    artUniforms.uHighlight.value = smoothHighlight;

    // Gentle levitation breath on the framed artwork
    const bob = Math.sin(elapsed * 1.15 + fragment.index * 1.3) * 0.025;
    artMesh.position.y = 2.26 + bob;
    frameBack.position.y = 2.26 + bob;

    const emissiveGain = 1.15 + smoothHighlight * 0.9;
    neonMat.color.copy(accentColor).multiplyScalar(emissiveGain);
  };

  const dispose = () => {
    loadedTexture?.dispose();
    for (const item of disposables) {
      item.dispose();
    }
  };

  return { placement, group, hitMesh, collider, update, dispose };
}
