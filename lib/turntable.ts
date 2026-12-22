import type * as Three from 'three';
import type { GoodsKey } from './goods';

/**
 * One hidden 3D renderer shared by every turning product. Each product is drawn there and copied
 * to its own small canvas, because phones allow only a few live 3D canvases at a time.
 * A model is fetched the first time a product that needs it comes near the screen.
 */
const SIZE = 640;
type Model = { scene: Three.Scene; pivot: Three.Group };
type Engine = { draw: (m: Model, angle: number) => HTMLCanvasElement; load: (k: GoodsKey) => Promise<Model> };

let engine: Promise<Engine> | null = null;

async function start(): Promise<Engine> {
  const [T, { GLTFLoader }, { RoomEnvironment }] = await Promise.all([
    import('three'),
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/environments/RoomEnvironment.js'),
  ]);
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const light = new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
  const camera = new T.PerspectiveCamera(28.8, 1, 0.1, 20);
  camera.position.set(0, 0.95, 4.15);
  camera.lookAt(0, 0, 0);

  const loader = new GLTFLoader();
  const models = new Map<GoodsKey, Promise<Model>>();
  return {
    load(k) {
      let m = models.get(k);
      if (!m) {
        m = loader.loadAsync(`/models/${k}.glb`).then((file) => {
          const scene = new T.Scene();
          const pivot = new T.Group();
          scene.environment = light;
          scene.environmentIntensity = 0.75;
          const lamp = new T.DirectionalLight(0xffe6c4, 2.6);
          lamp.position.set(-2.6, 2.6, 2.2);
          const rim = new T.DirectionalLight(0xffb070, 2.2);
          rim.position.set(1, 2.4, -3);
          pivot.add(file.scene);
          scene.add(pivot, lamp, rim);
          return { scene, pivot };
        });
        models.set(k, m);
      }
      return m;
    },
    draw(m, angle) {
      m.pivot.rotation.y = angle;
      renderer.render(m.scene, camera);
      return renderer.domElement;
    },
  };
}

const live = new Set<Turntable>();
let last = 0;
let frame = 0;
function loop(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0);
  last = now;
  let busy = false;
  for (const t of live) busy = t.step(dt) || busy;
  frame = busy ? requestAnimationFrame(loop) : 0;
}
function wake() {
  if (!frame) {
    last = performance.now();
    frame = requestAnimationFrame(loop);
  }
}

export class Turntable {
  angle: number;
  private speed = 0;
  private wanted = 0;
  private visible = false;
  private dragging = false;
  private model: Model | null = null;
  private engine: Engine | null = null;
  private readonly watcher: IntersectionObserver;
  private readonly off = new AbortController();

  constructor(
    private readonly box: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly key: GoodsKey,
    still: number,
  ) {
    this.angle = (still * Math.PI) / 4;
    this.watcher = new IntersectionObserver(
      ([e]) => {
        this.visible = e.isIntersecting;
        if (this.visible) {
          live.add(this);
          void this.prepare();
          wake();
        } else live.delete(this);
      },
      { rootMargin: '120px' },
    );
    this.watcher.observe(box);
    this.listen();
  }

  /** Slowly spin at this speed, in radians a second. 0 lets it coast to a stop. */
  spin(speed: number) {
    this.wanted = speed;
    wake();
  }

  turnTo(angle: number) {
    this.angle = angle;
    if (this.visible) this.draw();
  }

  destroy() {
    live.delete(this);
    this.watcher.disconnect();
    this.off.abort();
  }

  step(dt: number) {
    if (this.dragging) return true;
    this.speed += (this.wanted - this.speed) * Math.min(1, dt * 3.2);
    if (Math.abs(this.speed) < 0.004 && !this.wanted) {
      this.speed = 0;
      return false;
    }
    this.angle += this.speed * dt;
    this.draw();
    return true;
  }

  private async prepare() {
    if (this.model) return this.draw();
    try {
      this.engine = await (engine ??= start());
      this.model = await this.engine.load(this.key);
      if (!this.off.signal.aborted) this.draw();
    } catch {
      // No 3D on this device, or the model did not arrive. The still picture stays.
    }
  }

  private draw() {
    if (!this.model || !this.engine) return;
    const pen = this.canvas.getContext('2d');
    if (!pen) return;
    const picture = this.engine.draw(this.model, this.angle);
    pen.clearRect(0, 0, SIZE, SIZE);
    pen.drawImage(picture, 0, 0);
    this.box.classList.add('live');
  }

  private listen() {
    const signal = this.off.signal;
    let x = 0;
    let push = 0;
    this.box.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      x = e.clientX;
      push = 0;
      this.box.setPointerCapture(e.pointerId);
    }, { signal });
    this.box.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      push = (e.clientX - x) * 0.011;
      x = e.clientX;
      this.turnTo(this.angle + push);
    }, { signal });
    const release = () => {
      if (!this.dragging) return;
      this.dragging = false;
      this.speed = Math.max(-9, Math.min(9, push * 60));
      wake();
    };
    this.box.addEventListener('pointerup', release, { signal });
    this.box.addEventListener('pointercancel', release, { signal });
  }
}
