import stormModel from '../../premium/storm2500-ready.glb.gz?url';
import wishMountModel from '../../premium/wish02pro-mount.glb.gz?url';
import wishCaseModel from '../../premium/wish02pro-display-case.glb.gz?url';
import plateSpec from '../../premium/plate.json';
import { FARDRIVER_KEYCHAIN, KEYCHAIN_FALLBACK, PRODUCTS, type ProductItem } from '../data/products';
import { translations, type Locale } from '../data/i18n';

let products = [FARDRIVER_KEYCHAIN, KEYCHAIN_FALLBACK, ...PRODUCTS];
const disposeKeychains = new Set<() => void>();
const stormProductId = 'storm2500-preview';
const wishMountProductId = 'wish02pro-mount-preview';
const wishCaseProductId = 'wish02pro-display-case';
const modelUrls = new Map([
  [stormProductId, stormModel],
  [wishMountProductId, wishMountModel],
  [wishCaseProductId, wishCaseModel],
  [KEYCHAIN_FALLBACK.id, '/models/street-team-keychain-v1.glb.gz'],
  [FARDRIVER_KEYCHAIN.id, '/models/fardriver-keychain-v3.glb'],
]);
// Historical fallback, never presented as a fresh API response.
let subscribers: number = 6520;
let subscriberUpdatedAt: number | null = null;
let subscriberStale = true;
let subscriberSource = '';
const subscriberStorageKey = 'alexov-youtube-subscribers';
try {
  const saved = JSON.parse(localStorage.getItem(subscriberStorageKey) || 'null');
  if (Number.isSafeInteger(saved?.count) && saved.count >= 0 && Number.isSafeInteger(saved?.updatedAt) && saved.updatedAt > 0) {
    subscribers = saved.count;
    subscriberUpdatedAt = saved.updatedAt;
  }
} catch { /* Storage can be unavailable in WebViews. */ }

export const findCatalogProduct = (id: string) => products.find(product => product.id === id);

function button(label: string) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'liquid-pill px-3 py-2 text-sm';
  element.textContent = label;
  return element;
}

function renderProduct(product: ProductItem, locale: Locale, customPlate: boolean) {
  const english = locale === 'en';
  const isStorm = product.id === stormProductId;
  const isStudioProduct = isStorm || product.id === wishMountProductId || product.id === wishCaseProductId;
  const isFarDriver = product.id === FARDRIVER_KEYCHAIN.id;
  const hasModelSwitcher = isFarDriver || isStudioProduct;
  const modelUrl = modelUrls.get(product.id);
  const title = english ? product.titleEn : product.titleUk;
  const card = document.createElement('article');
  card.dataset.managedProduct = '';
  card.dataset.productCard = '';
  card.dataset.productAdminHost = '';
  card.dataset.catalogStatus = product.statusType;
  card.dataset.productId = product.id;
  card.className = 'glass catalog-product flex flex-col rounded-2xl p-5 sm:p-7';
  const header = document.createElement('div');
  header.className = 'product-card-header flex items-center justify-between gap-2 pb-4';
  const category = document.createElement('p');
  category.className = 'tech-badge min-w-0 truncate';
  const taxonomy = translations[locale][`product.${product.id}.category`];
  category.textContent = taxonomy || (english ? product.categoryEn : product.categoryUk);

  const image = document.createElement('img');
  image.className = 'h-full w-full object-contain';
  const media = document.createElement('div');
  media.className = 'product-card-media glass-sub relative my-5 aspect-[4/3] w-full overflow-hidden rounded-xl p-4';
  if (isStudioProduct) media.classList.add('studio-product-media');
  const switches = document.createElement('div');
  switches.className = 'product-card-switches';
  image.loading = product.id === 'scooter-shield-vst' ? 'eager' : 'lazy';
  if (product.id === 'scooter-shield-vst') image.fetchPriority = 'high';
  image.alt = title;
  const colors = document.createElement('div');
  colors.className = 'product-color-switch liquid-pill';
  const gallery = document.createElement('div');
  gallery.className = 'product-photo-switch liquid-pill';
  switches.append(colors, gallery);
  media.append(image);
  if (hasModelSwitcher) {
    media.classList.add('fardriver-media');
    switches.classList.add('fardriver-switches');
    image.draggable = false;
    image.loading = 'eager';
    image.decoding = 'async';
    colors.setAttribute('role', 'group');
    colors.setAttribute('aria-label', english ? 'Color' : 'Колір');
    gallery.classList.remove('liquid-pill');
  } else media.append(switches);
  const photoCache = new Map<string, Promise<void>>();
  let pendingPhoto = 0;
  let photoAnimation: Animation | undefined;
  let outgoingPhoto: HTMLImageElement | undefined;
  let syncModelColor = () => {};
  function decodePhoto(url: string) {
    let promise = photoCache.get(url);
    if (!promise) {
      const next = new Image();
      next.src = url;
      promise = next.decode().catch(error => {
        photoCache.delete(url);
        throw error;
      });
      photoCache.set(url, promise);
    }
    return promise;
  }
  function showPhoto(url: string, direction: number, onShown?: () => void) {
    const request = ++pendingPhoto;
    if (!image.getAttribute('src')) image.src = url;
    void decodePhoto(url).then(() => {
      if (request !== pendingPhoto || !card.isConnected) return;
      photoAnimation?.cancel();
      outgoingPhoto?.remove();
      if (direction && image.complete && image.naturalWidth && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const previous = image.cloneNode(false) as HTMLImageElement;
        previous.alt = '';
        previous.setAttribute('aria-hidden', 'true');
        previous.classList.add('fardriver-outgoing-photo');
        media.prepend(previous);
        outgoingPhoto = previous;
        photoAnimation = previous.animate([
          { opacity: 1, translate: '0 0' },
          { opacity: 0, translate: `${-direction * 12}px 0` },
        ], { duration: 220, easing: 'ease-out' });
        photoAnimation.onfinish = () => {
          previous.remove();
          if (outgoingPhoto === previous) outgoingPhoto = undefined;
        };
      }
      image.src = url;
      onShown?.();
    }).catch(() => {
      if (request === pendingPhoto && card.isConnected && !image.naturalWidth) image.src = url;
    });
  }
  let changePhoto: ((direction: number) => void) | undefined;
  const renderGallery = (urls: string[]) => {
    changePhoto = undefined;
    if (hasModelSwitcher) showPhoto(urls[0], 0);
    else image.src = urls[0];
    gallery.replaceChildren();
    gallery.hidden = urls.length <= 1;
    if (urls.length <= 1) return;
    if (hasModelSwitcher) {
      let index = 0;
      const count = document.createElement('span');
      count.className = 'fardriver-photo-count';
      count.setAttribute('aria-live', 'polite');
      count.textContent = `1 / ${urls.length}`;
      const previous = button('‹');
      previous.setAttribute('aria-label', english ? 'Previous photo' : 'Попереднє фото');
      previous.onclick = () => changePhoto?.(-1);
      const next = button('›');
      next.setAttribute('aria-label', english ? 'Next photo' : 'Наступне фото');
      next.onclick = () => changePhoto?.(1);
      previous.disabled = true;
      changePhoto = direction => {
        const target = index + direction;
        if (target < 0 || target >= urls.length) return;
        index = target;
        previous.disabled = index === 0;
        next.disabled = index === urls.length - 1;
        showPhoto(urls[index], direction, () => { count.textContent = `${target + 1} / ${urls.length}`; });
      };
      gallery.append(previous, count, next);
      for (const url of urls.slice(1)) void decodePhoto(url).catch(() => {});
      return;
    }
    for (const [index, url] of urls.entries()) {
      const photo = button(String(index + 1));
      photo.setAttribute('aria-label', (english ? 'Photo ' : 'Фото ') + (index + 1));
      photo.setAttribute('aria-pressed', String(index === 0));
      photo.onclick = () => {
        image.src = url;
        gallery.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item === photo)));
      };
      gallery.append(photo);
    }
  };
  for (const variant of product.colorVariants ?? []) {
    const option = button(english ? variant.nameEn : variant.nameUk);
    if (hasModelSwitcher) option.classList.remove('liquid-pill');
    if (!hasModelSwitcher) {
      const dot = document.createElement('span');
      dot.className = 'product-color-dot';
      dot.style.backgroundColor = variant.colorCode || '#fff';
      option.prepend(dot);
    }
    option.onclick = () => {
      card.dataset.selectedColor = variant.id;
      media.dataset.selectedColor = variant.id;
      colors.dataset.view = option === colors.lastElementChild ? 'back' : 'front';
      colors.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item === option)));
      renderGallery(variant.photos ?? [variant.image]);
      syncModelColor();
    };
    colors.append(option);
  }
  if (hasModelSwitcher) {
    for (const variant of product.colorVariants ?? []) {
      void decodePhoto(variant.photos?.[0] ?? variant.image).catch(() => {});
    }
  }
  colors.hidden = colors.children.length < 2;
  if (colors.children.length === 2) colors.classList.add('product-view-switch');
  if (colors.firstElementChild instanceof HTMLButtonElement) colors.firstElementChild.click();
  else renderGallery(product.gallery?.length ? product.gallery : [product.image, ...(product.secondaryImage ? [product.secondaryImage] : [])]);
  if (hasModelSwitcher && modelUrl) {
    const modes = document.createElement('div');
    modes.className = 'product-color-switch product-view-switch fardriver-view-controls';
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', english ? 'Product view' : 'Перегляд товару');
    const photoMode = button(english ? 'Photos' : 'Фото');
    const modelMode = button(english ? '3D model' : '3D-модель');
    photoMode.classList.remove('liquid-pill');
    modelMode.classList.remove('liquid-pill');
    modes.append(photoMode, modelMode);
    switches.insertBefore(modes, gallery);
    syncModelColor = () => viewer?.select(card.dataset.selectedColor || 'black');
    let viewer: ReturnType<typeof import('./keychainViewer').mountKeychain> | undefined;
    let change = 0;
    let showModel = false;
    const setMode = (enabled: boolean) => {
      photoAnimation?.cancel();
      outgoingPhoto?.remove();
      const request = ++change;
      showModel = enabled;
      photoMode.setAttribute('aria-pressed', String(!enabled));
      modelMode.setAttribute('aria-pressed', String(enabled));
      modes.dataset.view = enabled ? 'back' : 'front';
      gallery.classList.toggle('fardriver-gallery-inactive', enabled);
      media.toggleAttribute('data-model-view', enabled);
      viewer?.dispose();
      viewer = undefined;
      if (enabled) {
        void import('./keychainViewer').then(({ mountKeychain }) => {
          if (request !== change || !card.isConnected) return;
          viewer = mountKeychain(media, image, english, modelUrl, {
            flatShading: isFarDriver,
            plateColors: isStudioProduct,
            ...(isStudioProduct && {label: `${english ? '3D view' : '3D-огляд'} — ${title}`}),
            onUnavailable: () => setMode(false),
          });
          syncModelColor();
        }).catch(() => { if (request === change) setMode(false); });
      }
    };
    let swipe: { x: number; y: number } | undefined;
    image.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      swipe = { x: event.clientX, y: event.clientY };
      if (event.pointerType === 'mouse') image.setPointerCapture(event.pointerId);
    });
    image.addEventListener('pointerup', event => {
      if (!swipe || showModel) return;
      const dx = event.clientX - swipe.x;
      if (Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(event.clientY - swipe.y)) changePhoto?.(dx < 0 ? 1 : -1);
      swipe = undefined;
    });
    image.addEventListener('pointercancel', () => { swipe = undefined; });
    image.addEventListener('lostpointercapture', () => { swipe = undefined; });
    media.append(gallery);
    photoMode.onclick = () => { if (showModel) setMode(false); };
    modelMode.onclick = () => { if (!showModel) setMode(true); };
    disposeKeychains.add(() => { ++change; ++pendingPhoto; photoAnimation?.cancel(); outgoingPhoto?.remove(); viewer?.dispose(); });
    setMode(false);
  } else if (modelUrl) {
    let unmount: (() => void) | undefined;
    let cancelled = false;
    disposeKeychains.add(() => { cancelled = true; observer?.disconnect(); unmount?.(); });
    const loadViewer = () => void import('./keychainViewer').then(({ mountKeychain }) => {
      if (cancelled || !card.isConnected) return;
      const viewer = mountKeychain(media, image, english, modelUrl);
      const select = () => viewer.select(card.dataset.selectedColor || 'black');
      select();
      colors.addEventListener('click', select);
      unmount = () => {
        colors.removeEventListener('click', select);
        viewer.dispose();
      };
    }).catch(() => { /* The product photo remains usable if the viewer cannot load. */ });
    const observer = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer?.disconnect();
        loadViewer();
      }, { rootMargin: '160px' })
      : undefined;
    if (observer) observer.observe(card);
    else loadViewer();
  }

  const heading = document.createElement('h3');
  heading.className = 'text-xl font-semibold tracking-tight text-fg sm:text-2xl';
  heading.textContent = title;
  const description = document.createElement('p');
  description.className = 'mt-2 text-xs leading-relaxed text-muted sm:text-sm';
  description.textContent = (english ? product.descriptionEn : product.descriptionUk) || product.descriptionUk;
  const status = document.createElement('p');
  status.className = 'product-stock-badge glass-sub';
  status.textContent = english ? product.statusBadgeEn : product.statusBadgeUk;
  const price = document.createElement('strong');
  price.className = 'product-card-price';
  price.textContent = product.price ? new Intl.NumberFormat(english ? 'en' : 'uk').format(product.price) + ' ₴' : product.priceUah ? product.priceUah + ' ₴' : '';
  const order = button(english ? product.buttonTextEn : product.buttonTextUk);
  order.dataset.openOrder = '';
  order.disabled = product.buttonAction !== 'order';
  order.className = (order.disabled ? 'glass-sub' : 'btn-primary') + ' inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold';
  if (!order.disabled) {
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('width','16'); icon.setAttribute('height','16'); icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('fill','none'); icon.setAttribute('stroke','currentColor'); icon.setAttribute('stroke-width','1.8');
    icon.setAttribute('stroke-linecap','round'); icon.setAttribute('stroke-linejoin','round'); icon.setAttribute('aria-hidden','true');
    const path = document.createElementNS('http://www.w3.org/2000/svg','path');
    path.setAttribute('d','M4 8h16l1 13H3L4 8Zm4 0V6a4 4 0 0 1 8 0v2');
    icon.append(path); order.prepend(icon);
  }
  if (product.id === KEYCHAIN_FALLBACK.id) {
    const information = document.createElement('div');
    information.className = 'min-w-0';
    const edition = document.createElement('span');
    edition.className = 'tech-badge block mb-1 text-fg';
    edition.textContent = 'GTA Edition';
    category.textContent = english ? 'ACCESSORIES • KEYCHAIN' : 'АКСЕСУАРИ • БРЕЛОК';
    information.append(edition, category);
    header.append(information, status);
  } else header.append(category, status);
  const footer = document.createElement('div');
  footer.className = 'product-card-footer flex items-center justify-between gap-3 pt-4';
  footer.append(price, order);
  const bottom = document.createElement('div');
  bottom.className = 'product-card-bottom flex flex-col pt-6';
  bottom.append(footer);
  if (customPlate) {
    const custom = document.createElement('div');
    custom.className = 'flex flex-wrap items-center justify-between gap-2 pt-4';
    const customPrice = document.createElement('strong');
    customPrice.className = 'product-card-price product-card-custom-price';
    customPrice.textContent = `${plateSpec.basePrice} ₴`;
    const design = order.cloneNode(true) as HTMLButtonElement;
    delete design.dataset.openOrder;
    design.disabled = order.disabled;
    design.dataset.launchPlate = isStorm ? 'storm' : '';
    const text = [...design.childNodes].find(node => node.nodeType === Node.TEXT_NODE);
    if (text) text.textContent = english ? 'Design your plate' : 'Створити свій макет';

    custom.append(customPrice, design);
    bottom.append(custom);
  }
  card.append(header, media);
  if (hasModelSwitcher) card.append(switches);
  card.append(heading, description, bottom);
  return card;
}

export function renderCatalog(locale: Locale) {
  renderSubscribers(locale);
  const grid = document.getElementById('catalog-grid');
  if (!grid) return;
  for (const dispose of disposeKeychains) dispose();
  disposeKeychains.clear();
  grid.querySelectorAll('[data-managed-product]').forEach(card => card.remove());
  for (const child of grid.querySelectorAll<HTMLElement>('[data-product-card]')) {
    child.hidden = !products.some(product => product.id === child.dataset.productId && !product.managed);
    child.classList.toggle('hidden', child.hidden);
  }
  for (const product of products) {
    const existing = Array.from(grid.querySelectorAll<HTMLElement>('[data-product-card]'))
      .find(card => card.dataset.productId === product.id && !card.hasAttribute('data-managed-product'));
    const card = product.managed ? renderProduct(product, locale, grid.dataset.plateEditor === 'true' && ['scooter-shield-vst', stormProductId].includes(product.id)) : existing;
    if (!card) continue;
    grid.append(card);
  }
}

function renderSubscribers(locale: Locale) {
  if (subscribers !== null) {
    const formatted = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'uk-UA').format(subscribers);
    document.querySelectorAll('[data-i18n="hero.stat1Value"], [data-youtube-count]').forEach(el => { el.textContent = (subscriberStale ? '≈' : '') + formatted; });
    document.querySelectorAll('[data-i18n="social.youtube.sub"]').forEach(el => {
      el.textContent = (subscriberStale ? '≈' : '') + formatted + (locale === 'en' ? ' subscribers' : ' підписників');
    });
    const updated = subscriberUpdatedAt ? new Date(subscriberUpdatedAt * 1000).toLocaleString(locale === 'en' ? 'en-GB' : 'uk-UA') : '';
    const label = locale === 'en' ? 'Updated: ' : 'Оновлено: ';
    const staleLabel = subscriberStale ? (locale === 'en' ? ' · Refresh pending' : ' · Очікується оновлення') : '';
    document.querySelectorAll('[data-i18n="hero.stat1Value"], [data-youtube-count], [data-i18n="social.youtube.sub"]').forEach(el => {
      el.setAttribute('title', subscriberUpdatedAt ? label + updated + staleLabel : (locale === 'en' ? 'Historical fallback · awaiting YouTube update' : 'Резервне історичне значення · очікується оновлення YouTube'));
    });
  }
}

export async function refreshCatalog(locale: () => Locale) {
  const response = await fetch('/api/catalog');
  if (!response.ok) throw new Error('catalog-unavailable');
  const data = await response.json();
  if (!Array.isArray(data.products)) throw new Error('catalog-unavailable');
  products = data.products;
  renderCatalog(locale());
}

export async function refreshSubscribers(locale: () => Locale) {
  try {
    const response = await fetch('/api/catalog/subscribers', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!response.ok) { subscriberStale = true; return; }
    const { count, updatedAt, stale, source } = await response.json();
    if (!Number.isSafeInteger(count) || count < 0) { subscriberStale = true; return; }
    const timestamp = Number.isSafeInteger(updatedAt) && updatedAt > 0 ? updatedAt : null;
    if ((subscriberSource === 'manual' && source !== 'manual') ||
        (subscriberUpdatedAt && (!timestamp || timestamp < subscriberUpdatedAt))) { subscriberStale = true; return; }
    subscriberSource = source;
    subscribers = count;
    subscriberUpdatedAt = timestamp;
    subscriberStale = stale === true || timestamp === null;
    if (timestamp) {
      try { localStorage.setItem(subscriberStorageKey, JSON.stringify({count, updatedAt: timestamp})); } catch {}
    }
  } catch { subscriberStale = true; }
  finally { renderSubscribers(locale()); }
}

export function initSubscriberEditor(getInitData: () => string, isAdmin: () => boolean, locale: () => Locale) {
  const edit = document.querySelector<HTMLButtonElement>('#subscriber-edit');
  const dialog = document.querySelector<HTMLDialogElement>('#subscriber-editor');
  const form = dialog?.querySelector('form');
  const field = dialog?.querySelector<HTMLInputElement>('#subscriber-count-input');
  const status = dialog?.querySelector('#subscriber-editor-status');
  const save = dialog?.querySelector<HTMLButtonElement>('[type="submit"]');
  if (!edit || !dialog || !form || !field || !status || !save) return;

  const syncAccess = () => { edit.hidden = !isAdmin(); };
  document.addEventListener('alexov:profile-ready', syncAccess);
  document.addEventListener('astro:before-swap', () => {
    document.removeEventListener('alexov:profile-ready', syncAccess);
  }, {once: true});
  syncAccess();

  edit.addEventListener('click', () => {
    field.value = String(subscribers);
    status.textContent = '';
    dialog.showModal();
  });
  dialog.querySelector('[data-subscriber-cancel]')?.addEventListener('click', () => dialog.close());
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    status.textContent = '';
    try {
      const response = await fetch('/api/catalog/subscribers', {
        method: 'PUT',
        headers: {'Content-Type': 'application/json', 'X-Telegram-Init-Data': getInitData()},
        body: JSON.stringify({count: field.valueAsNumber}),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        status.textContent = response.status === 403
          ? (locale() === 'en' ? 'Open the Mini App as the admin.' : 'Відкрийте Mini App як адміністратор.')
          : (locale() === 'en' ? 'Could not save the count.' : 'Не вдалося зберегти кількість.');
        return;
      }
      const result = await response.json();
      subscribers = result.count;
      subscriberUpdatedAt = result.updatedAt;
      subscriberSource = 'manual';
      subscriberStale = false;
      try { localStorage.setItem(subscriberStorageKey, JSON.stringify(result)); } catch {}
      renderSubscribers(locale());
      dialog.close();
    } catch {
      status.textContent = locale() === 'en' ? 'Could not save the count.' : 'Не вдалося зберегти кількість.';
    } finally {
      save.disabled = false;
    }
  });
}

