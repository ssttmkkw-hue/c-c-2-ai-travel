/**
 * 天空穹顶（🔒 Claude 保留区）：阶梯渐变 + 太阳圆盘 + 光晕。跟随相机，不受雾影响。
 * 颜色来自调色板：sky（天顶）→ fog（地平线）。太阳方向与主光源一致。
 */
import * as THREE from 'three';

const VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  layout(location = 1) out highp vec4 gEmissive;
  layout(location = 2) out highp vec4 gNormal;
  uniform vec3 top;
  uniform vec3 horizon;
  uniform vec3 sunColor;
  uniform vec3 sunDir;
  uniform float bands;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    float t = pow(clamp(d.y, 0.0, 1.0), 0.6);
    t = floor(t * bands + 0.5) / bands;            // 阶梯渐变，像素画的色带感
    vec3 c = mix(horizon, top, t);
    float s = dot(d, sunDir);
    float halo = floor(smoothstep(0.90, 0.995, s) * 3.0 + 0.5) / 3.0;
    c = mix(c, sunColor, halo * 0.35);
    float disc = step(0.9965, s);
    c = mix(c, sunColor, disc);
    gl_FragColor = vec4(c, 1.0);
    gEmissive = vec4(sunColor * (disc * 0.9 + halo * 0.08), 1.0);
    gNormal = vec4(0.5, 0.5, 1.0, 1.0);
  }
`;

export class Sky {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;

  constructor() {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color() },
        horizon: { value: new THREE.Color() },
        sunColor: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        bands: { value: 7 },
      },
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 12), this.mat);
    this.mesh.name = 'sky';
    this.mesh.renderOrder = -1000;
    this.mesh.frustumCulled = false;
  }

  set(top: THREE.ColorRepresentation, horizon: THREE.ColorRepresentation, sun: THREE.ColorRepresentation, sunDir: THREE.Vector3): void {
    const u = this.mat.uniforms;
    u.top.value.set(top);
    u.horizon.value.set(horizon);
    // 太阳圆盘比光源颜色更亮更白一点
    u.sunColor.value.set(sun).lerp(new THREE.Color(1, 1, 1), 0.35);
    u.sunDir.value.copy(sunDir).normalize();
  }

  follow(cameraPosition: THREE.Vector3): void {
    this.mesh.position.copy(cameraPosition);
  }
}
