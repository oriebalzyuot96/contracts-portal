import * as T from 'three';
import type { SceneColours, SheetsScene } from './models/look-scene.three.model';

const SHEETS: readonly (readonly [number, number, number, number, number])[] = [
  [-2.2, 0.35, -1.0, 0.42, -0.18],
  [0, 0, 0, 0.12, 0.06],
  [2.3, -0.3, -0.7, -0.38, 0.16],
  [-1.1, -1.3, -2.2, 0.24, 0.32],
  [1.3, 1.4, -2.5, -0.28, -0.26],
];

function sheetTexture(c: SceneColours, seed: number): T.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 362;
  const g = canvas.getContext('2d')!;
  g.fillStyle = c.paper;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = c.accent;
  g.globalAlpha = 0.85;
  g.fillRect(24, 30, 120, 12);
  g.globalAlpha = 1;
  g.fillStyle = c.line;
  for (let i = 0; i < 12; i++) g.fillRect(24, 64 + i * 20, 200 - ((i * 37 + seed * 53) % 90), 6);
  g.strokeStyle = c.accent2;
  g.lineWidth = 2;
  g.globalAlpha = 0.5;
  g.beginPath();
  g.arc(196, 316, 24, 0, Math.PI * 2);
  g.stroke();
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

/** Floating translucent document sheets with soft light in the accent colour. Owns every GPU resource it makes. */
export function createSheetsScene(canvas: HTMLCanvasElement, colours: SceneColours, pixelRatio: number): SheetsScene {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(36, 1, 0.1, 50);
  camera.position.set(0, 0.1, 8.5);

  scene.add(new T.AmbientLight(0xffffff, 1.25));
  const key = new T.DirectionalLight(0xffffff, 1.3);
  key.position.set(3, 4, 6);
  scene.add(key);
  const glow = new T.PointLight(new T.Color(colours.accent), 14, 18);
  glow.position.set(-3.5, -1.5, 3);
  scene.add(glow);

  const geometry = new T.BoxGeometry(1.8, 2.55, 0.015);
  const edge = new T.MeshStandardMaterial({ color: new T.Color(colours.line), roughness: 0.8, transparent: true, opacity: 0.7 });
  const textures: T.Texture[] = [];
  const faces: T.Material[] = [];
  const sheets = SHEETS.map(([x, y, z, ry, rz], i) => {
    const map = sheetTexture(colours, i);
    textures.push(map);
    const face = new T.MeshStandardMaterial({ map, roughness: 0.65, transparent: true, opacity: 0.9 - Math.abs(z) * 0.12 });
    faces.push(face);
    const mesh = new T.Mesh(geometry, [edge, edge, edge, edge, face, edge]);
    mesh.position.set(x, y, z);
    mesh.rotation.set(-0.08, ry, rz);
    mesh.userData = { x, y, ry, rz, phase: i * 1.37 };
    scene.add(mesh);
    return mesh;
  });

  let spin = 0;
  let last = 0;
  return {
    render(time, busy) {
      const dt = Math.min(0.05, Math.max(0, time - last));
      last = time;
      spin += dt * (busy ? 1.6 : 0.25);
      for (const m of sheets) {
        const d = m.userData as { x: number; y: number; ry: number; rz: number; phase: number };
        m.position.y = d.y + Math.sin(time * 0.6 + d.phase) * 0.12;
        m.rotation.y = d.ry + Math.sin(spin + d.phase) * (busy ? 0.35 : 0.08);
        m.rotation.z = d.rz + Math.cos(time * 0.4 + d.phase) * 0.03;
      }
      renderer.render(scene, camera);
    },
    resize(width, height) {
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    },
    dispose() {
      geometry.dispose();
      edge.dispose();
      faces.forEach((f) => f.dispose());
      textures.forEach((t) => t.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
