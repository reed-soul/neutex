import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  TorusKnotGeometry,
  WebGPURenderer,
  type BufferGeometry,
} from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export type GeometryName = "sphere" | "box" | "plane" | "knot";

export function createGeometry(name: GeometryName): BufferGeometry {
  switch (name) {
    case "box":
      return new BoxGeometry(1.6, 1.6, 1.6, 1, 1, 1);
    case "plane":
      return new PlaneGeometry(2, 2, 1, 1);
    case "knot":
      return new TorusKnotGeometry(0.7, 0.24, 128, 24);
    default:
      return new SphereGeometry(1.05, 64, 48);
  }
}

export interface ViewHandle {
  readonly renderer: WebGPURenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly mesh: Mesh;
  readonly canvas: HTMLCanvasElement;
  setGeometry(name: GeometryName): void;
  render(): void;
  dispose(): void;
}

export async function createView(canvas: HTMLCanvasElement): Promise<ViewHandle> {
  const renderer = new WebGPURenderer({ canvas, antialias: true, alpha: false });
  renderer.debug.checkShaderErrors = true;
  renderer.setPixelRatio(1);
  renderer.setSize(canvas.clientWidth || 640, canvas.clientHeight || 480, false);
  await renderer.init();

  const scene = new Scene();
  scene.background = new Color(0x070b16);
  const camera = new PerspectiveCamera(45, canvas.width / canvas.height, 0.1, 20);
  camera.position.set(0, 0, 3.1);

  scene.add(new AmbientLight(0xffffff, 0.55));
  const key = new DirectionalLight(0xffffff, 1.1);
  key.position.set(2.2, 3.4, 2.6);
  scene.add(key);

  const mesh = new Mesh(createGeometry("sphere"), new MeshStandardMaterial({ color: 0x667799 }));
  scene.add(mesh);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;

  const onResize = (): void => {
    const width = canvas.clientWidth || 640;
    const height = canvas.clientHeight || 480;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  };
  window.addEventListener("resize", onResize);

  return {
    renderer,
    scene,
    camera,
    mesh,
    canvas,
    setGeometry(name: GeometryName): void {
      mesh.geometry.dispose();
      mesh.geometry = createGeometry(name);
    },
    render(): void {
      controls.update();
      renderer.render(scene, camera);
    },
    dispose(): void {
      window.removeEventListener("resize", onResize);
      renderer.dispose();
    },
  };
}
