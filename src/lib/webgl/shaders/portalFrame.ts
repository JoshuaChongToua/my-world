import * as THREE from "three";
import { GLSL_NOISE_COMMON } from "./noise.glsl";
import { WORLDS, WorldItem } from "../../worlds";

export type PortalConfig = WorldItem;
export const PORTAL_CONFIGS: PortalConfig[] = WORLDS;

const portalVertexShader = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalDir;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vNormalDir = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

// Crisp Glass Portal Viewport supporting BOTH non-blur transition modes:
//  1) flash-rift (`uImplodeProgress`): borders implode horizontally into a razor-sharp
//     electric violet/magenta/cyan vertical slit while keeping the interior image un-stretched.
//  2) particle-vortex (`uDissolveProgress`): organic FBM disintegration into glowing edges
//     as GPU vortex particles pull the frame into the central singularity.
const portalFragmentShader = /* glsl */ `
precision highp float;

varying vec2 vUv;
varying vec3 vNormalDir;
varying vec3 vViewDir;

uniform sampler2D uTexture;
uniform float uTime;
uniform float uHover;
uniform float uImplodeProgress;  // 0..1 for flash-rift horizontal implosion into vertical electric slit
uniform float uDissolveProgress; // 0..1 for particle-vortex organic disintegration
uniform float uReveal;
uniform float uRiftSeed;
uniform vec2 uLocalPointer;
uniform vec2 uInternalParallax;
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;

${GLSL_NOISE_COMMON}

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

void main() {
  vec2 aspect = vec2(1.56, 1.0);
  vec2 p = (vUv - 0.5) * aspect;

  // Base crisp glass bounds
  vec2 baseHalf = vec2(0.585, 0.368);

  // Mode 1 (flash-rift): compress horizontally into a sleek tapered vertical dimensional slit
  // matching RiftScene's initial closed tear — without ever zooming or stretching the interior photo!
  float implode = smoothstep(0.0, 1.0, uImplodeProgress);
  float slitHalfY = mix(baseHalf.y, 0.485, smoothstep(0.10, 1.0, implode));
  float yNorm = clamp(abs(p.y) / max(slitHalfY, 0.001), 0.0, 1.0);
  // Elliptical taper kicks in smoothly once the frame has narrowed so tips become razor-sharp plasma points
  float tipTaper = mix(1.0, sqrt(max(0.0, 1.0 - yNorm * yNorm)), smoothstep(0.42, 0.96, implode));
  vec2 boxHalf = vec2(
    mix(baseHalf.x, 0.011, pow(implode, 1.18)) * mix(1.0, 0.35 + 0.65 * tipTaper, smoothstep(0.45, 1.0, implode)),
    slitHalfY
  );
  float cornerRadius = mix(0.052, 0.004, implode);

  float angle = atan(p.y, p.x);
  float sdBox = sdRoundedBox(p, boxHalf, cornerRadius);
  // Blend smoothly into an elliptical vertical tear SDF matching RiftScene's riftSDF(openFactor = 0)
  vec2 slitRadii = vec2(0.013, slitHalfY);
  float sdTear = (length(p / slitRadii) - 1.0) * 0.055;
  float tearBlend = smoothstep(0.55, 0.98, implode);
  float sd = mix(sdBox, sdTear, tearBlend);

  float insideMask = smoothstep(0.005, -0.005, sd);
  float bevelDist = abs(sd);

  float transitionActive = max(uImplodeProgress, uDissolveProgress);
  float activeHover = uHover * (1.0 - smoothstep(0.0, 0.25, transitionActive));

  // --- 1. CRISP INNER GLASS VIEWPORT (UV stays anchored to baseHalf -> ZERO photo stretch/blur!) ---
  vec2 innerUv = (p / (baseHalf * 2.0)) + 0.5;
  float zoom = 1.0 + activeHover * 0.06;
  vec2 texUv = (innerUv - 0.5) / zoom + 0.5;
  texUv += uInternalParallax * (0.036 * (1.0 - transitionActive));

  vec2 toPtr = innerUv - uLocalPointer;
  float ptrDist = length(toPtr);
  float ptrRipple = exp(-ptrDist * 5.6) * activeHover;
  float edgeRefract = smoothstep(-0.055, 0.0, sd) * insideMask * (1.0 - transitionActive);

  vec2 refractOffset = normalize(p + 1e-4) * edgeRefract * (0.009 + activeHover * 0.012)
                     + normalize(toPtr + 1e-4) * ptrRipple * 0.014;

  float chroma = (0.0012 + edgeRefract * 0.0042 + activeHover * 0.0068 + ptrRipple * 0.0075) * (1.0 - transitionActive);
  vec2 chromaDir = normalize(p + 1e-4) * chroma;

  vec2 uvR = clamp(texUv + refractOffset + chromaDir, 0.002, 0.998);
  vec2 uvG = clamp(texUv + refractOffset, 0.002, 0.998);
  vec2 uvB = clamp(texUv + refractOffset - chromaDir, 0.002, 0.998);

  vec3 sceneCol = vec3(
    texture2D(uTexture, uvR).r,
    texture2D(uTexture, uvG).g,
    texture2D(uTexture, uvB).b
  );

  float diagGleam = exp(-pow((innerUv.x * 0.72 + innerUv.y * 0.55 - 0.62 - uLocalPointer.x * 0.16) * 6.5, 2.0));
  float glassFresnel = pow(1.0 - clamp(abs(dot(vNormalDir, vViewDir)), 0.0, 1.0), 3.0);
  vec3 glassTint = mix(uPrimaryColor, uSecondaryColor, 0.45);
  sceneCol += glassTint * (diagGleam * (0.024 + activeHover * 0.052) + glassFresnel * 0.032 + ptrRipple * 0.055) * (1.0 - transitionActive);

  float innerBezel = smoothstep(-0.045, 0.0, sd) * (1.0 - transitionActive);
  sceneCol *= mix(1.0, 0.85, innerBezel * 0.65);

  // Cleanly fade interior photo inside the narrowing vertical slit once nearly closed
  float interiorVisibility = insideMask * (1.0 - smoothstep(0.55, 0.92, implode));

  // --- 2. ENERGETIC PLASMA BORDER (implodes into a blazing vertical electric slit in flash-rift!) ---
  float t = uTime * (1.25 + activeHover * 0.7 + implode * 1.35);

  float plasmaNoiseA = snoise(vec3(p * 8.5 + vec2(uRiftSeed, 0.0), t * 0.68)) * 0.016
                     + snoise(vec3(p * 22.0, t * 1.55 + uRiftSeed)) * 0.007;
  float plasmaNoiseB = snoise(vec3(p * 10.5 - vec2(0.0, uRiftSeed), -t * 0.85)) * 0.022
                     + snoise(vec3(p * 28.0, t * 2.0 - uRiftSeed)) * 0.006;

  float ampScale = 1.0 + activeHover * 0.52 + implode * 0.65;
  float distArcA = abs(sd + plasmaNoiseA * ampScale);
  float distArcB = abs(sd + plasmaNoiseB * ampScale * 1.15);

  float crispRim = exp(-bevelDist * mix(260.0, 130.0, implode));
  float arcCoreA = exp(-distArcA * mix(210.0, 125.0, implode));
  float arcGlowA = exp(-distArcA * mix(44.0, 24.0, implode));
  float arcCoreB = exp(-distArcB * 235.0) * smoothstep(-0.15, 0.55, snoise(vec3(p * 5.0, t * 0.6)));
  float arcGlowB = exp(-distArcB * mix(38.0, 22.0, implode));

  float outerBand = smoothstep(0.0, 0.022, sd) * smoothstep(0.125 + implode * 0.08, 0.014, sd);
  float wispField = fbm3(vec3(p * 6.5 + vec2(uRiftSeed, -uTime * 0.16), uTime * 0.30));
  float outerWisp = outerBand * smoothstep(0.14, 0.68, wispField) * (0.34 + activeHover * 0.42 + implode * 0.65);

  float colorWave = 0.5 + 0.5 * sin(angle * 2.0 + uRiftSeed + uTime * 0.4);
  vec3 colA = mix(uPrimaryColor, uSecondaryColor, colorWave);
  vec3 colB = mix(uSecondaryColor, uPrimaryColor, colorWave);
  vec3 riftMagenta = vec3(0.86, 0.09, 0.66);
  vec3 violetCore = vec3(0.36, 0.07, 0.85);
  vec3 iceCore = vec3(1.15, 0.92, 1.12);

  // Shift palette cleanly toward RiftScene's violet/magenta/white-hot slit signature as it converges
  float riftPaletteMix = smoothstep(0.45, 0.98, implode);
  colA = mix(colA, riftMagenta, riftPaletteMix * 0.82);
  colB = mix(colB, violetCore, riftPaletteMix * 0.72);

  // Energy intensifies cleanly as the frame converges into the electric vertical slit
  float slitEnergy = 1.0 + activeHover * 0.52 + implode * 0.82;
  vec3 borderCol = vec3(0.0);
  borderCol += mix(mix(uPrimaryColor, riftMagenta, riftPaletteMix), iceCore, 0.52 + implode * 0.25) * crispRim * 0.72 * slitEnergy;
  borderCol += mix(colA, violetCore, implode * 0.35) * arcGlowA * 0.42 * slitEnergy;
  borderCol += mix(colA, iceCore, 0.55 + implode * 0.22) * arcCoreA * 1.02 * slitEnergy;
  borderCol += colB * arcGlowB * 0.32 * slitEnergy;
  borderCol += mix(colB, iceCore, 0.48) * arcCoreB * 0.88 * slitEnergy;
  borderCol += mix(uSecondaryColor, riftMagenta, 0.45 + riftPaletteMix * 0.35) * outerWisp * 0.55;

  // --- 3. MODE 2 (particle-vortex): ORGANIC FBM DISINTEGRATION WITH BURNING COSMIC EDGE ---
  float dissolveMask = 1.0;
  vec3 dissolveEdgeCol = vec3(0.0);
  if (uDissolveProgress > 0.002) {
    float n = fbm3(vec3(p * 5.2 + uRiftSeed, uTime * 0.35)) * 0.5 + 0.5;
    // Dissolve organically from outer corners inward toward center as particles detach
    float radialBias = length(p / baseHalf) * 0.35;
    float field = clamp(n * 0.75 + (1.0 - radialBias) * 0.25, 0.0, 1.0);
    float cutoff = uDissolveProgress * 1.18 - 0.06;

    dissolveMask = smoothstep(cutoff - 0.08, cutoff + 0.08, field);
    float burnEdge = smoothstep(cutoff - 0.14, cutoff, field) * smoothstep(cutoff + 0.10, cutoff, field);
    dissolveEdgeCol = mix(uSecondaryColor, uPrimaryColor, n) * burnEdge * 1.85;
  }

  float edgeFade = smoothstep(0.50, 0.44, abs(vUv.x - 0.5)) * smoothstep(0.50, 0.42, abs(vUv.y - 0.5));

  vec3 finalCol = (sceneCol * interiorVisibility + borderCol * edgeFade) * dissolveMask + dissolveEdgeCol * max(insideMask, edgeFade * 0.5);
  float borderAlpha = clamp(
    crispRim * 0.94
    + arcCoreA * 0.96
    + arcGlowA * 0.58
    + arcCoreB * 0.88
    + arcGlowB * 0.48
    + outerWisp * 0.55,
    0.0,
    1.0
  ) * edgeFade;

  float baseAlpha = max(interiorVisibility * 0.99, borderAlpha);
  float finalAlpha = clamp(max(baseAlpha * dissolveMask, length(dissolveEdgeCol) * 0.45), 0.0, 1.0) * uReveal;
  if (finalAlpha < 0.004) discard;

  gl_FragColor = vec4(finalCol, finalAlpha);
}
`;

export interface PortalInstance {
  config: PortalConfig;
  mesh: THREE.Mesh;
  hitMesh: THREE.Mesh;
  uniforms: {
    uTexture: { value: THREE.Texture };
    uTime: { value: number };
    uHover: { value: number };
    uImplodeProgress: { value: number };
    uDissolveProgress: { value: number };
    uReveal: { value: number };
    uRiftSeed: { value: number };
    uLocalPointer: { value: THREE.Vector2 };
    uInternalParallax: { value: THREE.Vector2 };
    uPrimaryColor: { value: THREE.Color };
    uSecondaryColor: { value: THREE.Color };
  };
  state: {
    currentPos: THREE.Vector3;
    currentRot: THREE.Euler;
    hoverScale: number;
    hoverZ: number;
    isHovered: boolean;
    transitionOffset: THREE.Vector3;
    transitionScale: number;
    transitionScaleY: number;
  };
  dispose: () => void;
}

export function createPortalInstance(
  config: PortalConfig,
  textureLoader: THREE.TextureLoader
): PortalInstance {
  const texture = textureLoader.load(config.imageUrl);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;

  const geometry = new THREE.PlaneGeometry(3.12, 2.0, 1, 1);
  const uniforms = {
    uTexture: { value: texture },
    uTime: { value: 0 },
    uHover: { value: 0 },
    uImplodeProgress: { value: 0 },
    uDissolveProgress: { value: 0 },
    uReveal: { value: 0 },
    uRiftSeed: { value: config.riftSeed },
    uLocalPointer: { value: new THREE.Vector2(0.5, 0.5) },
    uInternalParallax: { value: new THREE.Vector2(0, 0) },
    uPrimaryColor: {
      value: new THREE.Color().setRGB(...config.primaryColor, THREE.LinearSRGBColorSpace),
    },
    uSecondaryColor: {
      value: new THREE.Color().setRGB(...config.secondaryColor, THREE.LinearSRGBColorSpace),
    },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: portalVertexShader,
    fragmentShader: portalFragmentShader,
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...config.basePosition);
  mesh.rotation.set(...config.baseRotation);
  mesh.scale.setScalar(config.scale);
  mesh.renderOrder = 4;
  mesh.userData.portalId = config.id;

  const hitGeo = new THREE.PlaneGeometry(2.38, 1.50);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.userData.portalId = config.id;
  mesh.add(hitMesh);

  const state = {
    currentPos: new THREE.Vector3(...config.basePosition),
    currentRot: new THREE.Euler(...config.baseRotation),
    hoverScale: 1.0,
    hoverZ: 0.0,
    isHovered: false,
    transitionOffset: new THREE.Vector3(0, 0, 0),
    transitionScale: 1.0,
    transitionScaleY: 1.0,
  };

  const dispose = () => {
    geometry.dispose();
    material.dispose();
    hitGeo.dispose();
    hitMat.dispose();
    texture.dispose();
  };

  return { config, mesh, hitMesh, uniforms, state, dispose };
}
