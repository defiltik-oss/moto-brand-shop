import {
  Box3, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial,
  OrthographicCamera, Scene, Vector3, WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const models = new Map<string, ReturnType<GLTFLoader['parseAsync']>>();

async function loadModel(modelUrl: string) {
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error('Model unavailable');
  let data = await response.arrayBuffer();
  const header = new Uint8Array(data, 0, Math.min(data.byteLength, 2));
  if (header[0] === 0x1f && header[1] === 0x8b) {
    if (typeof DecompressionStream === 'function') {
      const bytes = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
      data = await new Response(bytes).arrayBuffer();
    } else {
      const { gunzipSync } = await import('three/addons/libs/fflate.module.js');
      data = gunzipSync(new Uint8Array(data)).slice().buffer;
    }
  }
  return new GLTFLoader().parseAsync(data, '/models/');
}

export function mountKeychain(
  host: HTMLElement, photo: HTMLImageElement, english: boolean, modelUrl: string,
  settings: { flatShading?: boolean; onUnavailable?: () => void; preserveMaterials?: boolean; plateColors?: boolean; autoRotate?: boolean; label?: string } = {},
) {
  const canvas = document.createElement('canvas');
  canvas.className = 'keychain-canvas';
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', settings.label ?? (english
    ? '3D keychain. Drag or use the arrow keys to rotate.'
    : '3D-модель брелока. Перетягуйте або обертайте клавішами зі стрілками.'));
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const events = new AbortController();
  const mobile = matchMedia('(pointer: coarse)').matches || matchMedia('(max-width: 640px)').matches;
  const status = document.createElement('span');
  status.className = 'keychain-loading';
  status.role = 'status';
  status.textContent = english ? 'Loading 3D…' : 'Завантаження 3D…';
  const options = { signal: events.signal };
  let renderer: WebGLRenderer | undefined;
  let disposed = false;
  let visible = false;
  let frame = 0;
  let yaw = settings.flatShading ? -.45 : -.25;
  let pitch = settings.flatShading ? -.30 : -.16;
  let variant = '';
  let displayed = '';
  let drag: { id: number; x: number; y: number } | undefined;
  let returnPose: { yaw: number; pitch: number; start: number; fromYaw: number; fromPitch: number } | undefined;
  let restingYaw = 0;
  let restingPitch = 0;
  let previousFrame = 0;
  let started = false;
  let invalidate = () => {};
  const observation = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !started) { started = true; void setup(); }
    invalidate();
  });
  let resize: ResizeObserver | undefined;
  let base: MeshStandardMaterial | undefined;
  let details: MeshStandardMaterial | undefined;
  observation.observe(host);

  function dispose() {
    if (disposed) return;
    disposed = true;
    events.abort();
    observation.disconnect();
    resize?.disconnect();
    cancelAnimationFrame(frame);
    renderer?.dispose();
    renderer?.forceContextLoss();
    canvas.remove();
    status.remove();
    base?.dispose();
    details?.dispose();
    photo.classList.remove('keychain-photo-hidden');
    photo.removeAttribute('aria-hidden');
  }

  async function setup() {
    try {
      host.append(status);
      renderer = new WebGLRenderer({
        canvas, alpha: true, antialias: !mobile || settings.flatShading === true, powerPreference: 'low-power',
      });
      const view = renderer;
      canvas.addEventListener('webglcontextlost', () => {
        dispose();
        settings.onUnavailable?.();
      }, options);
      let model = models.get(modelUrl);
      if (!model) {
        model = loadModel(modelUrl).catch(error => {
          models.delete(modelUrl);
          throw error;
        });
        models.set(modelUrl, model);
      }
      const { scene: original } = await model;
      if (disposed || !host.isConnected) { dispose(); return; }
      const object = original.clone();
      const center = new Box3().setFromObject(object).getCenter(new Vector3());
      object.position.sub(center);
      base = new MeshStandardMaterial({
        roughness: settings.flatShading ? .65 : .42,
        flatShading: settings.flatShading ?? false,
      });
      details = new MeshStandardMaterial({ roughness: .32 });
      const dark = new Color('#202020');
      const white = new Color(settings.flatShading ? '#cfcfcf' : '#ededed');
      function paint() {
        const lightBase = variant === 'white';
        base!.color.copy(lightBase ? white : dark);
        if (settings.plateColors && lightBase) {
          details!.color.copy(base!.color);
          details!.roughness = base!.roughness;
        } else {
          details!.color.copy(lightBase ? dark : white);
          if (settings.plateColors) details!.color.set('#37383d');
          details!.roughness = .32;
        }
        displayed = variant;
      }
      object.traverse(part => {
        if (part instanceof Mesh && !settings.preserveMaterials) {
          const isBase = part.name === 'base' || part.userData.keychainSurface === 'base';
          part.material = isBase ? base : details;
        }
      });
      const pivot = new Group();
      pivot.add(object);
      const scene = new Scene();
      scene.add(pivot, new HemisphereLight(0xffffff, 0x555555, 2.1));
      const key = new DirectionalLight(0xffffff, 2.7);
      key.position.set(-40, 65, 95);
      const rim = new DirectionalLight(0xffffff, 1.8);
      rim.position.set(65, 10, -75);
      scene.add(key, rim);
      const camera = new OrthographicCamera(-44, 44, 29, -29, .1, 400);
      camera.position.z = 120;

      function draw(now: number) {
        frame = 0;
        if (disposed || !visible || document.hidden) { previousFrame = 0; return; }
        const animate = settings.autoRotate !== false && !motion.matches;
        if (mobile && animate && !drag && !returnPose && displayed === variant &&
            previousFrame && now - previousFrame < 31) {
          invalidate();
          return;
        }
        if (displayed !== variant) paint();
        if (returnPose) {
          const progress = Math.max(0, Math.min(1, (now - returnPose.start) / 600));
          const eased = progress * progress * (3 - 2 * progress);
          const delta = Math.atan2(Math.sin(returnPose.yaw - returnPose.fromYaw), Math.cos(returnPose.yaw - returnPose.fromYaw));
          yaw = returnPose.fromYaw + delta * eased;
          pitch = returnPose.fromPitch + (returnPose.pitch - returnPose.fromPitch) * eased;
          if (progress === 1) returnPose = undefined;
        } else if (!drag && animate && previousFrame) {
          yaw = (yaw + Math.min(50, now - previousFrame) * .00038) % (2 * Math.PI);
        }
        previousFrame = now;
        pivot.rotation.set(pitch, yaw, 0);
        view.render(scene, camera);
        if (animate || returnPose) invalidate();
      }
      invalidate = () => {
        if (!frame && visible && !document.hidden && !document.documentElement.classList.contains('app-backgrounded') && !disposed) {
          frame = requestAnimationFrame(draw);
        }
      };
      function fit() {
        const { clientWidth: width, clientHeight: height } = canvas;
        if (!width || !height) return;
        const aspect = width / height;
        const halfHeight = Math.max(23, 43 / aspect);
        camera.left = -halfHeight * aspect;
        camera.right = halfHeight * aspect;
        camera.top = halfHeight;
        camera.bottom = -halfHeight;
        camera.updateProjectionMatrix();
        view.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.25 : 1.5, Math.sqrt(500_000 / (width * height))));
        view.setSize(width, height, false);
        invalidate();
      }
      paint();
      host.prepend(canvas);
      fit();
      cancelAnimationFrame(frame);
      draw(performance.now());
      status.remove();
      photo.classList.add('keychain-photo-hidden');
      photo.setAttribute('aria-hidden', 'true');
      resize = new ResizeObserver(fit);
      resize.observe(canvas);
      motion.addEventListener('change', () => invalidate(), options);
      const syncRendering = () => {
        cancelAnimationFrame(frame);
        frame = 0;
        previousFrame = 0;
        if (drag) {
          const { id } = drag;
          drag = undefined;
          if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
        }
        if (!document.hidden && !document.documentElement.classList.contains('app-backgrounded')) fit();
      };
      document.addEventListener('visibilitychange', syncRendering, options);
      document.addEventListener('alexov:activate', syncRendering, options);
      document.addEventListener('alexov:deactivate', syncRendering, options);
      window.addEventListener('pageshow', syncRendering, options);
      canvas.addEventListener('pointerdown', event => {
        if (drag || event.button !== 0) return;
        returnPose = undefined;
        restingYaw = yaw;
        restingPitch = pitch;
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
        canvas.setPointerCapture(event.pointerId);
      }, options);
      canvas.addEventListener('pointermove', event => {
        if (drag?.id !== event.pointerId) return;
        yaw += (event.clientX - drag.x) * .012;
        pitch = Math.max(-.8, Math.min(.8, pitch + (event.clientY - drag.y) * .01));
        drag.x = event.clientX;
        drag.y = event.clientY;
        invalidate();
      }, options);
      canvas.addEventListener('lostpointercapture', event => {
        if (drag?.id !== event.pointerId) return;
        drag = undefined;
        scheduleReturn();
      }, options);
      function scheduleReturn() {
        if (settings.autoRotate !== false && !motion.matches) {
          returnPose = { yaw: restingYaw, pitch: restingPitch, start: performance.now() + 3000, fromYaw: yaw, fromPitch: pitch };
        }
        invalidate();
      }
      canvas.addEventListener('keydown', event => {
        const steps: Record<string, [number, number]> = {
          ArrowLeft: [-.2, 0], ArrowRight: [.2, 0], ArrowUp: [0, -.14], ArrowDown: [0, .14],
        };
        const step = steps[event.key];
        if (!step || drag) return;
        event.preventDefault();
        if (!returnPose) {
          restingYaw = yaw;
          restingPitch = pitch;
        }
        yaw += step[0];
        pitch = Math.max(-.8, Math.min(.8, pitch + step[1]));
        scheduleReturn();
      }, options);
    } catch {
      const wasActive = !disposed;
      dispose();
      if (wasActive) settings.onUnavailable?.();
    }
  }

  return {
    select(color: string) {
      if (variant === color) return;
      variant = color;
      invalidate();
    },
    dispose,
  };
}
