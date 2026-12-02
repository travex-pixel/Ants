// Render layer: draws snapshots. It never sees engine state, only protocol buffers.
import { Application, Buffer, BufferImageSource, BufferUsage, Container, Geometry, Graphics, Mesh, Shader, Texture } from 'pixi.js';
import { SNAPSHOT_RECORD_BYTES } from '@anthill/protocol';
import { antFragment, antVertex, groundFragment, groundVertex } from './shaders.ts';

const FLOATS = 8;
const MAX_ZOOM = 48;
const TAP_SLOP = 8;

export interface WorldCallbacks {
  onSelect(slot: number): void;
  onPlace(x: number, y: number): boolean; // returns true when a tool consumed the tap
  onCamera?(zoom: number): void;
  /** Called every frame with the zoom and the entrance's screen position. */
  onFrame?(zoom: number, entranceX: number, entranceY: number): void;
}

export class WorldView {
  app = new Application();
  private world = new Container();
  private ring = new Graphics();
  private ground!: Mesh<Geometry, Shader>;
  private ants!: Mesh<Geometry, Shader>;
  private antBuffer!: Buffer;
  private data!: Float32Array;
  private surface!: BufferImageSource;
  private surfacePixels!: Uint8Array;
  private W = 512; private H = 512;
  private cap = 0;
  // Per-slot memory of the last snapshot, so prev/current can be paired for interpolation.
  private lastX!: Float32Array; private lastY!: Float32Array;
  private lastGen!: Uint16Array; private lastSerial!: Uint32Array; private slotIndex!: Int32Array;
  private serial = 1; private count = 0;
  private tPrev = 0; private tCurr = 0;
  cam = { x: 256, y: 256, zoom: 2 };
  private free = { left: 0, top: 0, right: 0, bottom: 0 };
  selected = -1; follow = false;
  frames = 0; private fpsT = 0; fps = 0; antsDrawn = 0;
  private pointers = new Map<number, { x: number; y: number; sx: number; sy: number; moved: boolean }>();
  private pinch = 0;
  private cine: { from: number; to: number; t0: number; ms: number } | null = null;
  private ex = 256; private ey = 256;

  constructor(private host: HTMLElement, private cb: WorldCallbacks) {}

  async init(width: number, height: number, capacity: number, entranceX: number, entranceY: number): Promise<void> {
    this.W = width; this.H = height; this.cap = capacity; this.ex = entranceX; this.ey = entranceY;
    await this.app.init({
      resizeTo: this.host, preference: 'webgl', antialias: false, autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2), backgroundColor: 0x15110d, powerPreference: 'high-performance',
    });
    const canvas = this.app.canvas;
    canvas.style.touchAction = 'none';
    canvas.style.display = 'block';
    canvas.setAttribute('aria-label', 'The colony, seen from above');
    this.host.appendChild(canvas);

    this.surfacePixels = new Uint8Array(width * height * 4);
    this.surface = new BufferImageSource({ resource: this.surfacePixels, width, height, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: 'linear' });
    const tex = new Texture({ source: this.surface });

    const quad = new Geometry({
      attributes: { aPosition: [0, 0, width, 0, width, height, 0, height], aUV: [0, 0, 1, 0, 1, 1, 0, 1] },
      indexBuffer: [0, 1, 2, 0, 2, 3],
    });
    this.ground = new Mesh({
      geometry: quad,
      shader: Shader.from({
        gl: { vertex: groundVertex, fragment: groundFragment },
        resources: {
          uData: tex.source,
          ground: { uLens: { value: 0, type: 'f32' }, uDay: { value: 0.27, type: 'f32' }, uEntrance: { value: new Float32Array([entranceX, entranceY]), type: 'vec2<f32>' }, uSize: { value: new Float32Array([width, height]), type: 'vec2<f32>' } },
        },
      }),
    });

    this.data = new Float32Array(capacity * FLOATS);
    this.antBuffer = new Buffer({ data: this.data, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
    const antGeometry = new Geometry({
      attributes: {
        aPosition: [-1, -1, 1, -1, 1, 1, -1, 1],
        aMove: { buffer: this.antBuffer, format: 'float32x4', stride: FLOATS * 4, offset: 0, instance: true },
        aLook: { buffer: this.antBuffer, format: 'float32x4', stride: FLOATS * 4, offset: 16, instance: true },
      },
      indexBuffer: [0, 1, 2, 0, 2, 3],
      instanceCount: 0,
    });
    this.ants = new Mesh({
      geometry: antGeometry,
      shader: Shader.from({
        gl: { vertex: antVertex, fragment: antFragment },
        resources: { ant: { uAlpha: { value: 1, type: 'f32' }, uZoom: { value: 2, type: 'f32' }, uLens: { value: 0, type: 'f32' } } },
      }),
    });

    this.lastX = new Float32Array(capacity); this.lastY = new Float32Array(capacity);
    this.lastGen = new Uint16Array(capacity); this.lastSerial = new Uint32Array(capacity);
    this.slotIndex = new Int32Array(capacity).fill(-1);

    this.world.addChild(this.ground, this.ants, this.ring);
    this.app.stage.addChild(this.world);
    this.cam.x = entranceX; this.cam.y = entranceY;
    this.cam.zoom = this.restZoom();
    this.bind(canvas);
    this.app.ticker.add(() => this.frame());
  }

  setLens(lens: number): void {
    this.ground.shader!.resources.ground.uniforms.uLens = lens;
    this.ants.shader!.resources.ant.uniforms.uLens = lens;
  }

  setDay(day: number): void { this.ground.shader!.resources.ground.uniforms.uDay = day; }

  /** A slow eased zoom, cancelled by any input from the keeper. */
  cinematic(to: number, ms: number): void { this.cine = { from: this.cam.zoom, to: Math.max(this.minZoom(), to), t0: performance.now(), ms }; }

  /** The slot of an ant that is carrying food right now, or -1. */
  carrier(): number {
    for (let n = 0; n < this.count; n++) if (this.data[n * FLOATS + 6] > 0) { for (let slot = 0; slot < this.cap; slot++) if (this.slotIndex[slot] === n) return slot; }
    return -1;
  }

  /** The part of the viewport not covered by panels; the camera centres inside it. */
  setFree(left: number, top: number, right: number, bottom: number): void { this.free = { left, top, right, bottom }; }

  onSurface(buffer: ArrayBuffer): void {
    this.surfacePixels.set(new Uint8Array(buffer));
    this.surface.update();
  }

  onSnapshot(buffer: ArrayBuffer, count: number): void {
    const u16 = new Uint16Array(buffer), u8 = new Uint8Array(buffer), d = this.data;
    const serial = ++this.serial, before = serial - 1;
    this.slotIndex.fill(-1);
    for (let n = 0; n < count; n++) {
      const w = n * 6, b = n * SNAPSHOT_RECORD_BYTES, o = n * FLOATS;
      const x = u16[w] / 64, y = u16[w + 1] / 64, slot = u16[w + 4], gen = u16[w + 5], st = u8[b + 5];
      const known = this.lastSerial[slot] === before && this.lastGen[slot] === gen;
      d[o] = known ? this.lastX[slot] : x; d[o + 1] = known ? this.lastY[slot] : y;
      d[o + 2] = x; d[o + 3] = y;
      d[o + 4] = (u8[b + 4] / 256) * Math.PI * 2;
      d[o + 5] = u8[b + 6] / 128;
      d[o + 6] = st >> 2;
      d[o + 7] = slot === this.selected ? 1 : 0;
      this.lastX[slot] = x; this.lastY[slot] = y; this.lastGen[slot] = gen; this.lastSerial[slot] = serial;
      this.slotIndex[slot] = n;
    }
    this.count = count; this.antsDrawn = count;
    this.antBuffer.update(count * FLOATS * 4);
    this.ants.geometry.instanceCount = count;
    this.tPrev = this.tCurr; this.tCurr = performance.now();
  }

  /** The default framing: the nest and its nearest food, with room to watch trails form. */
  restZoom(): number { return Math.max(this.minZoom(), Math.min(5.5, this.minZoom() * 3.4)); }

  private minZoom(): number {
    const s = this.app.screen;
    return Math.min(s.width / this.W, s.height / this.H);
  }

  private frame(): void {
    const now = performance.now(), s = this.app.screen, cam = this.cam;
    const span = this.tCurr - this.tPrev;
    const alpha = span > 0 ? Math.min(1, (now - this.tCurr) / span) : 1;
    this.ants.shader!.resources.ant.uniforms.uAlpha = alpha;
    this.ants.shader!.resources.ant.uniforms.uZoom = cam.zoom;

    if (this.cine) {
      const k = Math.min(1, (now - this.cine.t0) / this.cine.ms), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      cam.zoom = this.cine.from * Math.pow(this.cine.to / this.cine.from, e);
      if (k >= 1) this.cine = null;
    }
    this.ring.clear();
    if (this.selected >= 0) {
      const n = this.slotIndex[this.selected];
      if (n >= 0) {
        const o = n * FLOATS, d = this.data;
        const x = d[o] + (d[o + 2] - d[o]) * alpha, y = d[o + 1] + (d[o + 3] - d[o + 1]) * alpha;
        if (this.follow) { cam.x += (x - cam.x) * 0.12; cam.y += (y - cam.y) * 0.12; if (cam.zoom < 10) cam.zoom += (10 - cam.zoom) * 0.08; }
        const r = Math.max(1.6, 9 / cam.zoom);
        this.ring.circle(x, y, r).stroke({ width: 3.2 / cam.zoom, color: 0x15110d, alpha: 0.7 });
        this.ring.circle(x, y, r).stroke({ width: 1.6 / cam.zoom, color: 0xf3e6c4 });
      }
    }

    cam.zoom = Math.max(this.minZoom(), Math.min(MAX_ZOOM, cam.zoom));
    cam.x = Math.max(0, Math.min(this.W, cam.x)); cam.y = Math.max(0, Math.min(this.H, cam.y));
    const cx = (this.free.left + (s.width - this.free.right)) / 2, cy = (this.free.top + (s.height - this.free.bottom)) / 2;
    this.world.scale.set(cam.zoom);
    this.world.position.set(cx - cam.x * cam.zoom, cy - cam.y * cam.zoom);

    this.cb.onFrame?.(cam.zoom, this.world.position.x + (this.ex + 0.5) * cam.zoom, this.world.position.y + (this.ey + 0.5) * cam.zoom);
    this.frames++;
    if (now - this.fpsT >= 1000) { this.fps = Math.round((this.frames * 1000) / (now - this.fpsT)); this.frames = 0; this.fpsT = now; this.cb.onCamera?.(cam.zoom); }
  }

  private toWorld(px: number, py: number): { x: number; y: number } {
    return { x: (px - this.world.position.x) / this.cam.zoom, y: (py - this.world.position.y) / this.cam.zoom };
  }

  private zoomAt(px: number, py: number, factor: number): void {
    const before = this.toWorld(px, py), cam = this.cam;
    const z = Math.max(this.minZoom(), Math.min(MAX_ZOOM, cam.zoom * factor));
    cam.x += (before.x - cam.x) * (1 - cam.zoom / z);
    cam.y += (before.y - cam.y) * (1 - cam.zoom / z);
    cam.zoom = z;
  }

  /** Nearest ant on the surface to a screen point, within the hit radius. */
  pick(px: number, py: number, radiusPx: number): number {
    const p = this.toWorld(px, py), d = this.data, r = radiusPx / this.cam.zoom;
    let best = -1, bestD = r * r;
    for (let n = 0; n < this.count; n++) {
      const dx = d[n * FLOATS + 2] - p.x, dy = d[n * FLOATS + 3] - p.y, q = dx * dx + dy * dy;
      if (q < bestD) { bestD = q; best = n; }
    }
    if (best < 0) return -1;
    for (let slot = 0; slot < this.cap; slot++) if (this.slotIndex[slot] === best) return slot;
    return -1;
  }

  private bind(canvas: HTMLCanvasElement): void {
    const local = (e: MouseEvent) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      const p = local(e);
      this.pointers.set(e.pointerId, { x: p.x, y: p.y, sx: p.x, sy: p.y, moved: false });
      this.pinch = 0; this.cine = null;
    });
    canvas.addEventListener('pointermove', (e) => {
      const ptr = this.pointers.get(e.pointerId);
      if (!ptr) return;
      const p = local(e), dx = p.x - ptr.x, dy = p.y - ptr.y;
      if (!ptr.moved && Math.hypot(p.x - ptr.sx, p.y - ptr.sy) > TAP_SLOP) ptr.moved = true;
      ptr.x = p.x; ptr.y = p.y;
      if (this.pointers.size === 1) {
        if (ptr.moved) { this.cam.x -= dx / this.cam.zoom; this.cam.y -= dy / this.cam.zoom; this.follow = false; }
      } else if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch > 0) this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, dist / this.pinch);
        this.pinch = dist; a.moved = b.moved = true; this.follow = false;
      }
    });
    const up = (e: PointerEvent) => {
      const ptr = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId); this.pinch = 0;
      if (!ptr || ptr.moved || e.type === 'pointercancel') return;
      const w = this.toWorld(ptr.x, ptr.y);
      if (this.cb.onPlace(Math.floor(w.x), Math.floor(w.y))) return;
      const slot = this.pick(ptr.x, ptr.y, e.pointerType === 'mouse' ? 12 : 22);
      this.selected = slot; if (slot < 0) this.follow = false;
      this.cb.onSelect(slot);
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.cine = null; const p = local(e); this.zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    canvas.addEventListener('dblclick', (e) => { const p = local(e); this.zoomAt(p.x, p.y, e.shiftKey ? 0.5 : 2); });
  }

  pan(dx: number, dy: number): void { this.cam.x += dx / this.cam.zoom; this.cam.y += dy / this.cam.zoom; this.follow = false; }
  zoomBy(f: number): void { const s = this.app.screen; this.zoomAt(s.width / 2, s.height / 2, f); }
  fit(): void { this.cam.x = this.W / 2; this.cam.y = this.H / 2; this.cam.zoom = this.minZoom(); this.follow = false; }
  goTo(x: number, y: number, zoom?: number): void { this.cam.x = x; this.cam.y = y; if (zoom) this.cam.zoom = zoom; this.follow = false; }
}
