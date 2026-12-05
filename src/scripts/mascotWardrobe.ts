import { wardrobeAsset } from './wardrobeAssets';
const root = document.querySelector<HTMLElement>('#mascot-wardrobe');

if (root) mountWardrobe(root);

function mountWardrobe(wardrobe: HTMLElement) {
  const launcher = wardrobe.querySelector<HTMLButtonElement>('[data-mascot-open]')!;
  const dialog = wardrobe.querySelector<HTMLDialogElement>('dialog')!;
  const stage = wardrobe.querySelector<HTMLButtonElement>('[data-mascot-react]')!;
  const groups = [...wardrobe.querySelectorAll<HTMLElement>('[data-mascot-group]')];
  const tabs = [...wardrobe.querySelectorAll<HTMLButtonElement>('[data-category]')];
  const layers = Array.from(wardrobe.querySelectorAll<HTMLImageElement>('[data-sprite]'));
  const outfit = new Map<string, string>();
  let lookDirection = '';
  let reaction = '';
  const storageKey = 'alexov-mascot-outfit-v1';
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let emotionTimer = 0;
  let gazeFrame = 0;

  function paint() {
    const hat = outfit.get('hat') || 'santa';
    const face = outfit.get('face') || 'none';
    const mood = outfit.get('mood') || 'chill';
    const expression = reaction || mood;
    wardrobe.dataset.hat = hat;
    wardrobe.dataset.face = face;
    wardrobe.dataset.legs = outfit.get('legs');
    const images: Record<string, string | undefined> = {
      face: wardrobeAsset('mood',expression),
      hat: wardrobeAsset('hat',hat),
      accessory: face === 'chain' ? undefined : wardrobeAsset('face',face),
      chain: face === 'chain' ? wardrobeAsset('face',face) : undefined,
      top: wardrobeAsset('top', outfit.get('top')!),
      legs: wardrobeAsset('legs', outfit.get('legs')!),
      shoes: wardrobeAsset('shoes', outfit.get('shoes')!),
      left: wardrobeAsset('hands', outfit.get('hands')!, 'left'),
      right: wardrobeAsset('hands', outfit.get('hands')!, 'right'),
    };
    wardrobe.dataset.shoes = outfit.get('shoes');
    for (const layer of layers) {
      const path = images[layer.dataset.sprite!];
      if (path && layer.getAttribute('src') !== path) layer.src = path;
      layer.hidden = !path;
    }
  }

  const presets: Record<string, Record<string,string>> = {
    santa: { hat:'santa', top:'suit', legs:'santa', shoes:'festive', hands:'santa-gloves', face:'none', mood:'chill' },
    athlete: { hat:'beanie', top:'trackcoat', legs:'track', shoes:'stripes', hands:'none', face:'none', mood:'hype' },
    soldier: { hat:'helmet', top:'vest', legs:'combat', shoes:'tactical', hands:'armored', face:'skull', mood:'bold' },
    police: { hat:'cap', top:'patrol', legs:'patrol', shoes:'service', hands:'fingerless', face:'none', mood:'chill' },
  };
  function applyPreset(id: string) {
    for (const [slot,item] of Object.entries(presets[id])) outfit.set(slot,item);
    render();
    save();
    showEmotion('happy');
  }
  for (const button of wardrobe.querySelectorAll<HTMLButtonElement>('[data-look]')) {
    button.addEventListener('click', () => applyPreset(button.dataset.look!));
  }
  const modes = wardrobe.querySelectorAll<HTMLButtonElement>('[data-mode]');
  for (const button of modes) button.addEventListener('click', () => {
    const slots = button.dataset.mode === 'slots';
    wardrobe.querySelector<HTMLElement>('.mascot-fields')!.hidden = !slots;
    wardrobe.querySelector<HTMLElement>('.wardrobe-looks')!.hidden = slots;
    if (slots) groups.filter(group => !group.hidden).forEach(group => centerSelection(group));
    for (const mode of modes) mode.setAttribute('aria-pressed', String(mode === button));
  });

  function render() {
    for (const group of groups) {
      for (const tile of group.querySelectorAll<HTMLButtonElement>('[data-item]')) {
        tile.setAttribute('aria-pressed', String(outfit.get(group.dataset.mascotGroup!) === tile.dataset.item));
      }
    }
    for (const button of wardrobe.querySelectorAll<HTMLButtonElement>('[data-look]')) {
      const matches = Object.entries(presets[button.dataset.look!]).every(([slot,id]) => outfit.get(slot) === id);
      button.setAttribute('aria-pressed', String(matches));
    }
    paint();
  }

  for (const strip of wardrobe.querySelectorAll<HTMLElement>('.slot-tabs, .tile-track')) {
    strip.addEventListener('wheel', event => {
      if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? strip.clientWidth : 1;
      const limit = strip.scrollWidth - strip.clientWidth;
      const next = Math.max(0, Math.min(limit, strip.scrollLeft + event.deltaY * unit));
      if (Math.abs(next - strip.scrollLeft) < 0.5) return;
      event.preventDefault();
      strip.scrollTo({left:next, behavior:'instant'});
    }, { passive:false });
  }
  function centerSelection(group: HTMLElement, animate = false) {
    const track = group.querySelector<HTMLElement>('.tile-track')!;
    const tile = track.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!tile || !track.clientWidth) return;
    const left = track.scrollLeft + tile.getBoundingClientRect().left - track.getBoundingClientRect().left
      - (track.clientWidth - tile.offsetWidth) / 2;
    track.scrollTo({ left, behavior: animate && !motion.matches ? 'smooth' : 'instant' });
  }
  for (const tab of tabs) tab.addEventListener('click', () => {
    for (const other of tabs) other.setAttribute('aria-pressed', String(other === tab));
    for (const group of groups) {
      group.hidden = group.dataset.mascotGroup !== tab.dataset.category;
      if (!group.hidden) centerSelection(group);
    }
  });
  for (const group of groups) group.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!button) return;
    const tiles = [...group.querySelectorAll<HTMLButtonElement>('[data-item]')];
    const slot = group.dataset.mascotGroup!;
    const current = tiles.findIndex(tile => tile.dataset.item === outfit.get(slot));
    const tile = button.dataset.step
      ? tiles[(current + Number(button.dataset.step) + tiles.length) % tiles.length] : button;
    if (slot === 'mood') {
      clearTimeout(emotionTimer);
      reaction = '';
      delete wardrobe.dataset.reaction;
    }
    outfit.set(slot, tile.dataset.item!);
    render();
    centerSelection(group,true);
    save();
    if (slot !== 'mood') showEmotion('happy');
  });

  function showEmotion(expression: 'happy' | 'surprised') {
    clearTimeout(emotionTimer);
    reaction = expression;
    delete wardrobe.dataset.reaction;
    void stage.offsetWidth;
    wardrobe.dataset.reaction = '';
    paint();
    emotionTimer = window.setTimeout(() => {
      reaction = '';
      delete wardrobe.dataset.reaction;
      paint();
    }, 650);
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(outfit)));
    } catch { /* Private browsing can disable storage. */ }
  }

  for (const [slot,item] of Object.entries(presets.santa)) outfit.set(slot,item);
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || '{}');
    for (const group of groups) {
      const slot = group.dataset.mascotGroup!;
      const oldTops: Record<string,string> = { jacket:'parka', hoodie:'fleece', tee:'gothic', track:'trackcoat', goth:'bomber', print:'fleece', zip:'trackcoat', puffer:'parka' };
      const saved = stored?.[slot];
      const value = (slot === 'top' ? (saved === 'tee' ? saved : oldTops[saved] || saved) : saved) || presets.santa[slot];
      if ([...group.querySelectorAll<HTMLElement>('[data-item]')].some(tile => tile.dataset.item === value)) outfit.set(slot,value);
    }
  } catch { /* Keep the seasonal defaults for invalid saves. */ }

  render();
  wardrobe.querySelector('[data-mascot-reset]')?.addEventListener('click', () => {
    applyPreset('santa');
  });
  stage.addEventListener('click', () => showEmotion(reaction ? 'surprised' : 'happy'));

  launcher.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse' && !motion.matches) launcher.style.setProperty('--mascot-turn', '2deg');
  });
  launcher.addEventListener('pointerleave', () => launcher.style.removeProperty('--mascot-turn'));
  launcher.addEventListener('click', () => {
    if (dialog.open) return;
    document.dispatchEvent(new Event('alexov:mascot-open'));
    dialog.showModal();
    launcher.setAttribute('aria-expanded', 'true');
    showEmotion('happy');
  });
  wardrobe.querySelector('[data-mascot-close]')?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    launcher.setAttribute('aria-expanded', 'false');
    launcher.focus({ preventScroll: true });
  });

  let previousScroll = scrollY;
  let scrollTimer = 0;
  function look(direction: string) {
    if (direction === lookDirection) return;
    lookDirection = direction;
    wardrobe.style.setProperty('--gaze', direction === 'left' ? '-2deg' : direction === 'right' ? '2deg' : '0deg');
  }

  window.addEventListener('scroll', () => {
    const delta = scrollY - previousScroll;
    previousScroll = scrollY;
    if (motion.matches || dialog.open || !delta) return;
    launcher.style.setProperty('--mascot-scroll', Math.max(-4, Math.min(4, delta * -.12)) + 'px');
    launcher.style.setProperty('--mascot-turn', delta > 0 ? '4deg' : '-4deg');
    look(delta > 0 ? 'left' : 'right');
    clearTimeout(scrollTimer);
    scrollTimer = window.setTimeout(() => {
      launcher.style.removeProperty('--mascot-scroll');
      launcher.style.removeProperty('--mascot-turn');
      look('');
    }, 260);
  }, { passive: true });

  function follow(event: PointerEvent) {
    if (motion.matches || gazeFrame) return;
    const { clientX } = event;
    gazeFrame = requestAnimationFrame(() => {
      gazeFrame = 0;
      const bounds = (dialog.open ? stage : launcher).getBoundingClientRect();
      const offset = clientX - (bounds.left + bounds.width / 2);
      look(offset < -28 ? 'left' : offset > 28 ? 'right' : '');
    });
  }

  document.addEventListener('pointermove', follow, { passive: true });
  document.addEventListener('pointerdown', follow, { passive: true });
  function resetGaze() {
    cancelAnimationFrame(gazeFrame);
    gazeFrame = 0;
    look('');
  }
  document.documentElement.addEventListener('pointerleave', resetGaze);
  motion.addEventListener('change', resetGaze);
}
