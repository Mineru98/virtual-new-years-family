/**
 * 브라우저 없이 Node에서 게임을 실행하고 화면을 찍기 위한 환경.
 * WebGL2는 headless-gl(ANGLE + SwiftShader), DOM은 happy-dom, 2D 캔버스는 @napi-rs/canvas로 대신한다.
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import createGL from 'gl';
import sharp from 'sharp';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { Window } from 'happy-dom';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** KTX2 변환기는 Worker 안에서 돈다. 같은 스레드에서 흉내 낸다. */
class FakeWorker {
  listeners = [];
  constructor(url) {
    this.ready = fetch(url).then((r) => r.text()).then((code) => {
      const inner = [];
      const self = {
        addEventListener: (type, fn) => type === 'message' && inner.push(fn),
        postMessage: (data) => setTimeout(() => {
          const event = { data };
          for (const fn of this.listeners) fn(event);
          this.onmessage?.(event);
        }, 0),
      };
      self.location = { href: 'http://localhost/worker.js' };
      new Function('self', 'postMessage', 'importScripts', 'window', 'process', 'require', 'document', code)(self, self.postMessage, () => {}, undefined, undefined, undefined, undefined);
      this.deliver = (data) => {
        if (inner.length) for (const fn of inner) fn({ data });
        else self.onmessage?.({ data });
      };
    });
  }
  addEventListener(type, fn) { if (type === 'message') this.listeners.push(fn); }
  removeEventListener(type, fn) { this.listeners = this.listeners.filter((l) => l !== fn); }
  postMessage(data) { void this.ready.then(() => this.deliver(data)); }
  terminate() {}
}

const silentAudio = () => {
  const param = new Proxy(function () {}, { get: (_t, k) => (k === 'value' ? 0 : k === Symbol.toPrimitive ? () => 0 : param), set: () => true, apply: () => param });
  return param;
};

export async function createEnv({ width = 1280, height = 720, dpr = 1, touch = false, url = 'http://localhost/virtual-new-years/', antialias = true, publicDir = path.join(root, 'public'), storage = {} } = {}) {
  const window = new Window({ width, height, url });
  const g = globalThis;
  const define = (name, value) => Object.defineProperty(g, name, { value, configurable: true, writable: true });
  for (const key of ['document', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLButtonElement', 'HTMLCanvasElement', 'HTMLImageElement', 'Element', 'Node', 'SVGElement', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'CustomEvent', 'DOMRect', 'localStorage', 'sessionStorage', 'location', 'history', 'getComputedStyle']) if (window[key]) define(key, window[key]);
  for (const [key, value] of Object.entries(storage)) window.localStorage.setItem(key, value);
  define('self', g);
  define('window', new Proxy(window, {
    get(target, key) {
      if (key in overrides) return overrides[key];
      const value = target[key];
      return typeof value === 'function' && !/^[A-Z]/.test(String(key)) ? value.bind(target) : value;
    },
    set(target, key, value) { target[key] = value; return true; },
  }));
  const overrides = {
    innerWidth: width, innerHeight: height, devicePixelRatio: dpr,
    setTimeout: (...a) => setTimeout(...a), clearTimeout: (t) => clearTimeout(t), setInterval: (...a) => setInterval(...a), clearInterval: (t) => clearInterval(t),
    matchMedia: (q) => g.matchMedia(q),
  };
  define('innerWidth', width);
  define('innerHeight', height);
  define('devicePixelRatio', dpr);
  define('matchMedia', (query) => ({ matches: touch ? /coarse/.test(query) : /fine|hover: hover/.test(query), addEventListener() {}, removeEventListener() {} }));
  define('navigator', { userAgent: 'headless', hardwareConcurrency: 8, maxTouchPoints: touch ? 5 : 0, vibrate: () => true, clipboard: { writeText: async (t) => { env.clipboard = t; } } });
  define('AudioContext', undefined);
  define('Worker', FakeWorker);
  define('ResizeObserver', class { constructor(fn) { this.fn = fn; } observe() {} disconnect() {} });
  define('ProgressEvent', class { constructor(type, init) { Object.assign(this, { type }, init); } });

  // 파일은 public에서 읽는다.
  const nativeFetch = g.fetch;
  define('fetch', async (input, init) => {
    const href = typeof input === 'string' ? input : input.url ?? String(input);
    if (/^(blob:|data:|https?:\/\/(?!localhost))/.test(href)) return nativeFetch(input, init);
    const file = href.startsWith('file:') ? fileURLToPath(href) : path.join(publicDir, decodeURIComponent(href.replace(/^https?:\/\/localhost/, '').replace(/^\/virtual-new-years/, '').replace(/^\.?\//, '').split(/[?#]/)[0]));
    try {
      const body = await readFile(file);
      return new Response(body, { status: 200, headers: { 'content-length': String(body.length) } });
    } catch {
      return new Response('not found', { status: 404 });
    }
  });
  const NativeRequest = g.Request;
  define('Request', class extends NativeRequest { constructor(u, o) { super(/^(https?|blob|data|file):/.test(String(u)) ? u : new URL(String(u), 'http://localhost/').href, o); } });
  define('createImageBitmap', async (blob, options = {}) => {
    let image = sharp(Buffer.from(await blob.arrayBuffer()));
    if (options.imageOrientation === 'flipY') image = image.flip();
    const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { width: info.width, height: info.height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), close() {} };
  });

  // 2D 캔버스
  const createElement = window.document.createElement.bind(window.document);
  const canvas2d = (w = 300, h = 150) => {
    const canvas = createCanvas(w, h);
    for (const name of ['addEventListener', 'removeEventListener', 'setAttribute', 'append']) canvas[name] = () => {};
    canvas.style = {};
    const getContext = canvas.getContext.bind(canvas);
    canvas.getContext = (type, options) => {
      const context = getContext(type, options);
      if (type !== '2d' || !context || context.takesBitmaps) return context;
      const drawImage = context.drawImage.bind(context);
      // createImageBitmap의 결과도 그릴 수 있게 한다.
      context.drawImage = (image, ...rest) => {
        if (!(image?.data instanceof Uint8ClampedArray)) return drawImage(image, ...rest);
        const plain = createCanvas(image.width, image.height);
        const target = plain.getContext('2d');
        const pixels = target.createImageData(image.width, image.height);
        pixels.data.set(image.data);
        target.putImageData(pixels, 0, 0);
        return drawImage(plain, ...rest);
      };
      context.takesBitmaps = true;
      return context;
    };
    return canvas;
  };
  window.document.createElement = (tag, ...rest) => (tag === 'canvas' ? canvas2d() : createElement(tag, ...rest));
  window.document.createElementNS = ((native) => (ns, tag) => (tag === 'canvas' ? canvas2d() : native(ns, tag)))(window.document.createElementNS.bind(window.document));
  define('OffscreenCanvas', class { constructor(w, h) { return canvas2d(w, h); } });
  Object.defineProperty(window.document, 'fonts', { value: { load: async () => [], ready: Promise.resolve() }, configurable: true });

  // WebGL 화면
  const listeners = new Map();
  const attributes = { alpha: false, antialias, depth: true, stencil: false, preserveDrawingBuffer: true };
  const gl = createGL(width * dpr, height * dpr, attributes, { contextType: 'webgl2' });
  const element = createElement('canvas');
  const stage = new Proxy(element, {
    get(target, key) {
      if (key === 'getContext') return () => gl;
      if (key === 'clientWidth') return width;
      if (key === 'clientHeight') return height;
      if (key === 'width') return size.width;
      if (key === 'height') return size.height;
      if (key === 'addEventListener') return (type, fn) => listeners.set(type, [...(listeners.get(type) ?? []), fn]);
      if (key === 'removeEventListener' || key === 'setPointerCapture' || key === 'releasePointerCapture') return () => {};
      const value = target[key];
      return typeof value === 'function' ? value.bind(target) : value;
    },
    set(target, key, value) {
      if (key === 'width' || key === 'height') {
        if (size[key] !== value) {
          size[key] = value;
          gl.getExtension('STACKGL_resize_drawingbuffer')?.resize(size.width, size.height);
        }
        return true;
      }
      target[key] = value;
      return true;
    },
  });
  const size = { width: width * dpr, height: height * dpr };

  // 시간은 직접 흘려보낸다.
  let now = 0;
  let frameId = 0;
  const frames = new Map();
  const raf = (fn) => { frames.set(++frameId, fn); return frameId; };
  define('requestAnimationFrame', raf);
  define('cancelAnimationFrame', (id) => frames.delete(id));
  overrides.requestAnimationFrame = raf;

  const env = {
    window, document: window.document, gl, stage, width, height, dpr, clipboard: null,
    /** 화면 요소 이벤트를 게임에 보낸다. */
    fire(type, detail) { for (const fn of listeners.get(type) ?? []) fn({ type, preventDefault() {}, pointerId: 1, pointerType: touch ? 'touch' : 'mouse', timeStamp: now, target: stage, ...detail }); },
    key(code, pressed) { window.dispatchEvent(new window.KeyboardEvent(pressed ? 'keydown' : 'keyup', { code, key: code })); },
    get now() { return now; },
    /** 한 프레임을 진행한다. */
    frame(ms = 1000 / 60) {
      now += ms;
      const pending = [...frames.values()];
      frames.clear();
      for (const fn of pending) fn(now);
    },
    async run(seconds, ms = 1000 / 30) {
      for (let t = 0; t < seconds * 1000; t += ms) {
        env.frame(ms);
        if (Math.round(t / ms) % 4 === 0) await new Promise((r) => setTimeout(r, 0));
      }
    },
    async shot(file, quality = 90) {
      const { width: w, height: h } = size;
      const pixels = new Uint8Array(w * h * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const image = sharp(pixels, { raw: { width: w, height: h, channels: 4 } }).flip().removeAlpha();
      await (file.endsWith('.png') ? image.png() : image.jpeg({ quality })).toFile(file);
      return file;
    },
  };
  return env;
}

export { GlobalFonts, silentAudio };

/** src의 TypeScript 모듈을 그대로 불러온다. */
export async function createLoader() {
  const { createServer } = await import('vite');
  const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null, ws: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  return { load: (file) => server.ssrLoadModule(file), close: () => server.close() };
}
