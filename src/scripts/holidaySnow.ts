const snowLayer = document.querySelector<HTMLCanvasElement>('#holiday-snow');
const motion = matchMedia('(prefers-reduced-motion: reduce)');

type Flake = { x: number; y: number; size: number; speed: number; drift: number; loose?: boolean };
type SnowBank = { height: number; target: number; shedding: boolean; nextClump: number };
type Ledge = { bounds: DOMRect; layer: HTMLElement; bank: SnowBank };

function mountSnow(canvas: HTMLCanvasElement, ink: CanvasRenderingContext2D) {
  const ledges = new Map<Element, Ledge>();
  const productSnow = new Map<string, SnowBank>();
  const flakes: Flake[] = [];
  let visibleLedges: Ledge[] = [];
  let width = 0;
  let height = 0;
  let frame = 0;
  let last = 0;
  let candidates: Element[] = [];
  let nextScan = 0;
  let nextSample = 0;
  const mobile = matchMedia('(pointer: coarse)').matches;
  const surfaces = [
    '#top > div > .glass', '#top .glass-sub.aspect-square',
    '#catalog-grid .catalog-product', '.holiday-plate', '#media .liquid-glass-elevated', '#yt-player-stage', '.yt-playlist-item',
    '#promo .liquid-glass-elevated', '#promo .liquid-pill', '.site-footer .liquid-glass',
    '.site-footer a.liquid-pill', '.shop-dock-panel',
  ].join(', ');
  const panelItems = 'button.liquid-pill, button.interface-tile, a.interface-tile, #profile-avatar-frame';

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ink.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function sampleLedges(panel: Element | null) {
    const clip = panel?.getBoundingClientRect();
    visibleLedges = [];
    for (const element of candidates) {
      if (!element.isConnected || element.closest('[hidden], [inert], [aria-hidden="true"]')) continue;
      if (panel && !panel.contains(element)) continue;
      const bounds = element.getBoundingClientRect();
      if (bounds.width < 20 || !bounds.height || bounds.top < -8 || bounds.top >= height) continue;
      if (clip && (bounds.top < clip.top || bounds.top >= clip.bottom || bounds.right <= clip.left || bounds.left >= clip.right)) continue;
      let ledge = ledges.get(element);
      if (!ledge) {
        const id = element.getAttribute('data-product-id');
        const bank = (id && productSnow.get(id)) || { height: 0, target: 0, shedding: false, nextClump: 0 };
        if (id) productSnow.set(id, bank);
        const layer = document.createElement('span');
        layer.className = 'holiday-snow-bank';
        layer.setAttribute('aria-hidden', 'true');
        if (getComputedStyle(element).position === 'static') element.classList.add('holiday-snow-anchor');
        element.append(layer);
        ledge = { bounds, layer, bank };
        ledges.set(element, ledge);
      }
      ledge.bounds = bounds;
      visibleLedges.push(ledge);
    }
    visibleLedges.sort((a, b) => a.bounds.top - b.bounds.top);
  }

  function flake(y: number): Flake {
    return { x: Math.random() * width, y, size: .8 + Math.random() * 1.6,
      speed: 37 + Math.random() * 54, drift: Math.random() * 8 - 4 };
  }

  function settle({ bounds, bank, layer }: Ledge) {
    if (bank.shedding) return;
    const limit = bounds.width < 100 ? 4 : 7;
    bank.target = Math.min(limit, bank.target + (layer.parentElement?.classList.contains('catalog-product') ? .4 : .12));
  }

  function scatter({ bounds }: Ledge, x: number, direction: number) {
    if (flakes.length >= 110) return;
    flakes.push({
      x, y: bounds.top + 4, size: 1.2 + Math.random() * 1.6, speed: 24 + Math.random() * 18,
      drift: direction * (22 + Math.random() * 16), loose: true,
    });
  }

  function updateLedge(ledge: Ledge, dt: number, now: number) {
    const { bounds, bank } = ledge;
    if (bank.shedding) {
      bank.height = Math.max(bank.target, bank.height - dt * 2.2);
      if (now >= bank.nextClump) {
        scatter(ledge, bounds.left + 12 + Math.random() * 18, -1);
        scatter(ledge, bounds.right - 12 - Math.random() * 18, 1);
        bank.nextClump = now + 100 + Math.random() * 180;
      }
      if (bank.height <= bank.target) bank.shedding = false;
    } else {
      bank.height = Math.min(bank.target, bank.height + dt * 1.4);
      if (bank.height >= (bounds.width < 100 ? 3 : 5)) {
        bank.shedding = true;
        bank.target = 2;
        bank.nextClump = now;
      }
    }
  }

  function drawLedge({ layer, bank }: Ledge) {
    const depth = bank.height.toFixed(2) + 'px';
    if (layer.style.getPropertyValue('--snow-depth') !== depth) layer.style.setProperty('--snow-depth', depth);
  }

  function tick(now: number) {
    if (mobile && last && now - last < 30) {
      frame = requestAnimationFrame(tick);
      return;
    }
    const dt = last ? Math.min(.04, (now - last) / 1000) : 0;
    last = now;
    if (now >= nextScan) {
      candidates = Array.from(document.querySelectorAll(
        `${surfaces}, #navigation-drawer :is(${panelItems}), #profile-modal-panel :is(${panelItems})`,
      ));
      for (const element of ledges.keys()) if (!element.isConnected) ledges.delete(element);
      nextScan = now + 180;
    }
    if (now >= nextSample) {
      sampleLedges(document.querySelector(
        '#settings-drawer:not([inert]), #navigation-drawer[data-open="true"], #profile-modal[aria-hidden="false"] #profile-modal-panel',
      ));
      nextSample = now + (mobile ? 100 : 60);
    }
    ink.clearRect(0, 0, width, height);
    const density = mobile ? Math.min(28, Math.max(16, Math.round(width / 20)))
      : Math.min(80, Math.max(24, Math.round(width / 12)));
    while (flakes.length < density) flakes.push(flake(Math.random() * height));
    for (let i = flakes.length - 1; i >= 0; i--) {
      const item = flakes[i];
      const oldY = item.y;
      item.y += item.speed * dt;
      item.x += (item.drift + Math.sin(now / 850 + i) * 7) * dt;
      if (item.loose) item.speed += 115 * dt;
      const hit = !item.loose && visibleLedges.find(({ bounds }) =>
        oldY < bounds.top && item.y >= bounds.top && item.x > bounds.left + 8 && item.x < bounds.right - 8 && Math.random() < .67);
      if (hit) settle(hit);
      if (hit || item.y > height + 6 || item.x < -12 || item.x > width + 12) {
        if (item.loose) flakes.splice(i, 1);
        else flakes[i] = flake(Math.random() < .2 ? Math.random() * height : -8);
        continue;
      }
      ink.beginPath();
      ink.arc(item.x, item.y, item.size, 0, Math.PI * 2);
      ink.fillStyle = item.size < 1.5 ? '#e0efffa0' : '#f6fbffe6';
      ink.fill();
    }
    for (const ledge of visibleLedges) {
      updateLedge(ledge, dt, now);
      drawLedge(ledge);
    }
    frame = requestAnimationFrame(tick);
  }

  function syncMotion() {
    cancelAnimationFrame(frame);
    last = 0;
    nextScan = 0;
    nextSample = 0;
    canvas.hidden = motion.matches;
    if (!document.hidden && !document.documentElement.classList.contains('app-backgrounded') && !motion.matches) {
      resize();
      frame = requestAnimationFrame(tick);
    }
  }

  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', syncMotion);
  document.addEventListener('alexov:activate', syncMotion);
  document.addEventListener('alexov:deactivate', syncMotion);
  motion.addEventListener('change', syncMotion);
  syncMotion();
}

const context = snowLayer?.getContext('2d');
if (snowLayer && context) mountSnow(snowLayer, context);


