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

// Clean Glass Portal Viewport + Crackling Electric Border
// Zero colored click halo / flash inside the frame: during dive-in (uDiveProgress -> 1),
// the artwork stays razor-sharp, crisp, and completely free of color overlays as you enter it.
const portalFragmentShader = /* glsl */ `
precision highp float;

varying vec2 vUv;
varying vec3 vNormalDir;
varying vec3 vViewDir;

uniform sampler2D uTexture;
uniform float uTime;
uniform float uHover;
uniform float uDiveProgress;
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

  // Slightly widen viewport opening smoothly as user dives through the portal
  float diveEase = smoothstep(0.0, 1.0, uDiveProgress);
  vec2 boxHalf = mix(vec2(0.585, 0.368), vec2(0.76, 0.49), diveEase);
  float cornerRadius = mix(0.052, 0.012, diveEase);

  float angle = atan(p.y, p.x);
  float sd = sdRoundedBox(p, boxHalf, cornerRadius);

  float insideMask = smoothstep(0.005, -0.005, sd);
  float bevelDist = abs(sd);

  // Calm hover FX smoothly to zero during dive so interior image stays 100% crisp & pure
  float activeHover = uHover * (1.0 - smoothstep(0.0, 0.35, uDiveProgress));

  // --- 1. CRISP INNER GLASS VIEWPORT & SCENE PHOTOGRAPHY ---
  vec2 innerUv = (p / (boxHalf * 2.0)) + 0.5;

  // Subtle hover zoom + gentle forward immersion zoom inside the image during dive
  float zoom = 1.0 + activeHover * 0.06 + diveEase * 0.14;
  vec2 texUv = (innerUv - 0.5) / zoom + 0.5;
  texUv += uInternalParallax * (0.036 * (1.0 - diveEase));

  // Subtle radial perspective tunnel stretch ONLY at outer edges during peak dive
  vec2 centered = texUv - 0.5;
  float r2 = dot(centered, centered);
  texUv += centered * (r2 * 0.16 * smoothstep(0.2, 1.0, diveEase));

  vec2 toPtr = innerUv - uLocalPointer;
  float ptrDist = length(toPtr);
  float ptrRipple = exp(-ptrDist * 5.6) * activeHover;
  float edgeRefract = smoothstep(-0.055, 0.0, sd) * insideMask * (1.0 - diveEase);

  vec2 refractOffset = normalize(p + 1e-4) * edgeRefract * (0.009 + activeHover * 0.012)
                     + normalize(toPtr + 1e-4) * ptrRipple * 0.014;

  // Subtle glass chromatic edge shift on hover ONLY — completely disabled during dive-in
  float chroma = (0.0012 + edgeRefract * 0.0042 + activeHover * 0.0068 + ptrRipple * 0.0075) * (1.0 - diveEase);
  vec2 chromaDir = normalize(p + 1e-4) * chroma;

  vec2 uvR = clamp(texUv + refractOffset + chromaDir, 0.002, 0.998);
  vec2 uvG = clamp(texUv + refractOffset, 0.002, 0.998);
  vec2 uvB = clamp(texUv + refractOffset - chromaDir, 0.002, 0.998);

  vec3 sceneCol = vec3(
    texture2D(uTexture, uvR).r,
    texture2D(uTexture, uvG).g,
    texture2D(uTexture, uvB).b
  );

  // Subtle specular glass gleam at rest/hover; fades cleanly during dive so image has zero color overlay
  float diagGleam = exp(-pow((innerUv.x * 0.72 + innerUv.y * 0.55 - 0.62 - uLocalPointer.x * 0.16) * 6.5, 2.0));
  float glassFresnel = pow(1.0 - clamp(abs(dot(vNormalDir, vViewDir)), 0.0, 1.0), 3.0);
  vec3 glassTint = mix(uPrimaryColor, uSecondaryColor, 0.45);
  sceneCol += glassTint * (diagGleam * (0.024 + activeHover * 0.052) + glassFresnel * 0.032 + ptrRipple * 0.055) * (1.0 - diveEase);

  float innerBezel = smoothstep(-0.045, 0.0, sd) * (1.0 - diveEase);
  sceneCol *= mix(1.0, 0.85, innerBezel * 0.65);

  // --- 2. RAZOR-SHARP CRACKLING ELECTRIC BORDER (recedes cleanly out of frame during dive) ---
  float borderKeep = 1.0 - smoothstep(0.28, 0.78, uDiveProgress);
  vec3 borderCol = vec3(0.0);
  float borderAlpha = 0.0;

  if (borderKeep > 0.002) {
    float t = uTime * (1.25 + activeHover * 0.7);

    float plasmaNoiseA = snoise(vec3(p * 8.5 + vec2(uRiftSeed, 0.0), t * 0.68)) * 0.016
                       + snoise(vec3(p * 22.0, t * 1.55 + uRiftSeed)) * 0.007;
    float plasmaNoiseB = snoise(vec3(p * 10.5 - vec2(0.0, uRiftSeed), -t * 0.85)) * 0.022
                       + snoise(vec3(p * 28.0, t * 2.0 - uRiftSeed)) * 0.006;

    float ampScale = 1.0 + activeHover * 0.52;
    float distArcA = abs(sd + plasmaNoiseA * ampScale);
    float distArcB = abs(sd + plasmaNoiseB * ampScale * 1.15);

    float crispRim = exp(-bevelDist * 260.0);
    float arcCoreA = exp(-distArcA * 210.0);
    float arcGlowA = exp(-distArcA * 44.0);
    float arcCoreB = exp(-distArcB * 235.0) * smoothstep(-0.15, 0.55, snoise(vec3(p * 5.0, t * 0.6)));
    float arcGlowB = exp(-distArcB * 38.0);

    float outerBand = smoothstep(0.0, 0.022, sd) * smoothstep(0.125, 0.014, sd);
    float wispField = fbm3(vec3(p * 6.5 + vec2(uRiftSeed, -uTime * 0.16), uTime * 0.30));
    float outerWisp = outerBand * smoothstep(0.14, 0.68, wispField) * (0.34 + activeHover * 0.42);

    float colorWave = 0.5 + 0.5 * sin(angle * 2.0 + uRiftSeed + uTime * 0.4);
    vec3 colA = mix(uPrimaryColor, uSecondaryColor, colorWave);
    vec3 colB = mix(uSecondaryColor, uPrimaryColor, colorWave);
    vec3 iceCore = vec3(0.75, 0.92, 1.0);

    float energyIntensity = (1.0 + activeHover * 0.52) * borderKeep;
    borderCol += mix(uPrimaryColor, iceCore, 0.45) * crispRim * 0.72 * energyIntensity;
    borderCol += colA * arcGlowA * 0.38 * energyIntensity;
    borderCol += mix(colA, iceCore, 0.52) * arcCoreA * 1.05 * energyIntensity;
    borderCol += colB * arcGlowB * 0.30 * energyIntensity;
    borderCol += mix(colB, iceCore, 0.48) * arcCoreB * 0.90 * energyIntensity;
    borderCol += mix(uSecondaryColor, uPrimaryColor, 0.3) * outerWisp * 0.55 * borderKeep;

    borderAlpha = clamp(
      crispRim * 0.92
      + arcCoreA * 0.96
      + arcGlowA * 0.55
      + arcCoreB * 0.88
      + arcGlowB * 0.45
      + outerWisp * 0.52,
      0.0,
      1.0
    ) * borderKeep;
  }

  float edgeFade = mix(
    smoothstep(0.50, 0.44, abs(vUv.x - 0.5)) * smoothstep(0.50, 0.42, abs(vUv.y - 0.5)),
    1.0,
    diveEase
  );

  vec3 finalCol = sceneCol * insideMask + borderCol * edgeFade;
  float finalAlpha = clamp(max(insideMask * 0.99, borderAlpha * edgeFade), 0.0, 1.0) * uReveal;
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
    uDiveProgress: { value: number };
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
    // Dive transition overrides
    diveOffset: THREE.Vector3;
    diveScale: number;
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
    uDiveProgress: { value: 0 },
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
    diveOffset: new THREE.Vector3(0, 0, 0),
    diveScale: 1.0,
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
