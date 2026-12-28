import * as THREE from "three";
import { GLSL_NOISE_COMMON } from "@/lib/webgl/shaders/noise.glsl";
import type { AabbCollider } from "./types";

const exitPortalVert = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const exitPortalFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform float uTime;
uniform float uProximity;
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;

${GLSL_NOISE_COMMON}

void main() {
  vec2 p = (vUv - 0.5) * vec2(1.4, 2.0);
  float t = uTime;

  // Organic vertical dimensional rift archway echoing My World's signature tear
  vec2 q = p;
  q.x += sin(q.y * 2.6 + t * 0.4) * 0.04;
  float baseDist = length(q / vec2(0.46, 0.84)) - 1.0;
  float warp = fbm3(vec3(p * 3.0 + vec2(0.0, -t * 0.25), t * 0.2)) * 0.11;
  float sd = baseDist * 0.36 + warp;

  float inside = smoothstep(0.02, -0.06, sd);

  // Swirling cosmic vortex interior
  float angle = atan(p.y, p.x);
  float radius = length(p);
  float swirl = fbm3(vec3(cos(angle * 2.0 - t * 0.55) * 2.2, sin(angle * 2.0 - t * 0.55) * 2.2, radius * 3.2 - t * 0.4));

  vec3 voidCol = vec3(0.015, 0.008, 0.045);
  vec3 innerCol = voidCol;
  innerCol += mix(uPrimaryColor, uSecondaryColor, 0.5 + 0.5 * sin(swirl * 3.2 + t * 0.5)) * smoothstep(-0.2, 0.72, swirl) * 0.65;
  innerCol += vec3(0.85, 0.92, 1.0) * exp(-radius * 4.2) * (0.35 + uProximity * 0.55);

  // Crackling plasma rim
  float arcNoise = snoise(vec3(p * 9.0, t * 1.1)) * 0.028;
  float rimCore = exp(-abs(sd + arcNoise) * 85.0);
  float rimHalo = exp(-abs(sd) * 18.0);
  float colorWave = 0.5 + 0.5 * sin(angle * 2.0 - t * 0.6);

  vec3 rimCol = mix(uPrimaryColor, uSecondaryColor, colorWave);
  float energy = 1.0 + uProximity * 0.65;

  vec3 col = innerCol * inside;
  col += rimCol * rimHalo * 0.55 * energy;
  col += mix(rimCol, vec3(1.15, 0.96, 1.18), 0.65) * rimCore * 1.25 * energy;

  float edgeFade = smoothstep(0.50, 0.42, abs(vUv.x - 0.5)) * smoothstep(0.50, 0.44, abs(vUv.y - 0.5));
  float alpha = clamp(max(inside * 0.92, (rimCore + rimHalo * 0.65)), 0.0, 1.0) * edgeFade;
  if (alpha < 0.006) discard;

  gl_FragColor = vec4(col, alpha);
}
`;

export interface ExitPortalInstance {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  colliders: AabbCollider[];
  triggerPosition: THREE.Vector3;
  update: (elapsed: number, proximityAmount: number) => void;
  dispose: () => void;
}

export function createMuseumExitPortal(
  position: THREE.Vector3,
  primaryColor: [number, number, number],
  secondaryColor: [number, number, number]
): ExitPortalInstance {
  const group = new THREE.Group();
  group.position.copy(position);
  // Placed at the +Z entrance wall, facing -Z inward toward the gallery nave
  group.rotation.y = Math.PI;

  const disposables: { dispose: () => void }[] = [];

  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x0d0b18,
    roughness: 0.35,
    metalness: 0.65,
  });
  const neonMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color().setRGB(...primaryColor, THREE.LinearSRGBColorSpace).multiplyScalar(1.4),
  });
  disposables.push(pillarMat, neonMat);

  // Sculpted portal archway pillars + lintel
  const pillarGeo = new THREE.BoxGeometry(0.42, 4.15, 0.56);
  const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
  leftPillar.position.set(-1.55, 2.075, 0);
  const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
  rightPillar.position.set(1.55, 2.075, 0);

  const lintelGeo = new THREE.BoxGeometry(3.56, 0.36, 0.64);
  const lintel = new THREE.Mesh(lintelGeo, pillarMat);
  lintel.position.set(0, 4.22, 0);

  const stripGeo = new THREE.BoxGeometry(0.05, 3.85, 0.06);
  const leftStrip = new THREE.Mesh(stripGeo, neonMat);
  leftStrip.position.set(-1.32, 2.05, 0.28);
  const rightStrip = new THREE.Mesh(stripGeo, neonMat);
  rightStrip.position.set(1.32, 2.05, 0.28);

  const thresholdGeo = new THREE.BoxGeometry(3.0, 0.03, 0.45);
  const threshold = new THREE.Mesh(thresholdGeo, neonMat);
  threshold.position.set(0, 0.015, 0.12);

  group.add(leftPillar, rightPillar, lintel, leftStrip, rightStrip, threshold);
  disposables.push(pillarGeo, lintelGeo, stripGeo, thresholdGeo);

  // Swirling GLSL Rift Portal plane inside the archway
  const uniforms = {
    uTime: { value: 0 },
    uProximity: { value: 0 },
    uPrimaryColor: {
      value: new THREE.Color().setRGB(...primaryColor, THREE.LinearSRGBColorSpace),
    },
    uSecondaryColor: {
      value: new THREE.Color().setRGB(...secondaryColor, THREE.LinearSRGBColorSpace),
    },
  };
  const portalGeo = new THREE.PlaneGeometry(2.85, 3.95, 1, 1);
  const portalMat = new THREE.ShaderMaterial({
    vertexShader: exitPortalVert,
    fragmentShader: exitPortalFrag,
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const portalMesh = new THREE.Mesh(portalGeo, portalMat);
  portalMesh.position.set(0, 2.06, 0.05);
  portalMesh.userData.isExitPortal = true;
  group.add(portalMesh);
  disposables.push(portalGeo, portalMat);

  // Subtle floor glow disc extending into the gallery
  const hitGeo = new THREE.BoxGeometry(2.7, 3.9, 0.6);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.set(0, 2.0, 0.1);
  hitMesh.userData.isExitPortal = true;
  group.add(hitMesh);
  disposables.push(hitGeo, hitMat);

  // Pillar colliders (leaving the archway center walkable up to the portal lip)
  const colliders: AabbCollider[] = [
    {
      id: "exit-portal-left-pillar",
      minX: position.x - 1.82,
      maxX: position.x - 1.28,
      minZ: position.z - 0.36,
      maxZ: position.z + 0.36,
    },
    {
      id: "exit-portal-right-pillar",
      minX: position.x + 1.28,
      maxX: position.x + 1.82,
      minZ: position.z - 0.36,
      maxZ: position.z + 0.36,
    },
  ];

  const triggerPosition = new THREE.Vector3(position.x, 0, position.z - 1.45);
  let smoothProx = 0;

  const update = (elapsed: number, proximityAmount: number) => {
    smoothProx += (proximityAmount - smoothProx) * 0.1;
    uniforms.uTime.value = elapsed;
    uniforms.uProximity.value = smoothProx;
  };

  const dispose = () => {
    for (const item of disposables) {
      item.dispose();
    }
  };

  return { group, hitMesh, colliders, triggerPosition, update, dispose };
}
