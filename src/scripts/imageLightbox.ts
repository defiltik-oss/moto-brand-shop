export function initImageLightbox() {
  const dialog = document.querySelector<HTMLDialogElement>('#image-lightbox');
  const expanded = document.querySelector<HTMLImageElement>('#lightbox-image');
  const title = document.getElementById('lightbox-title');
  const order = document.querySelector<HTMLButtonElement>('#lightbox-order');
  const smaller = document.querySelector<HTMLButtonElement>('#lightbox-smaller');
  const larger = document.querySelector<HTMLButtonElement>('#lightbox-larger');
  const scale = document.querySelector<HTMLOutputElement>('#lightbox-scale');
  if (!dialog || !expanded || !title || !order || !smaller || !larger || !scale) return;

  const events = new AbortController();
  const options = { signal: events.signal };
  let sourceOrder: HTMLButtonElement | null = null;
  let zoom = 1;

  function setZoom(value: number) {
    zoom = Math.round(Math.min(2.5, Math.max(1, value)) * 100) / 100;
    expanded!.style.setProperty('--lightbox-zoom', String(zoom));
    scale!.value = Math.round(zoom * 100) + '%';
    smaller!.disabled = zoom === 1;
    larger!.disabled = zoom === 2.5;
  }

  function openImage(image: HTMLImageElement, card: HTMLElement | null) {
    if (dialog!.open || (!image.currentSrc && !image.src)) return;
    const english = document.documentElement.lang === 'en';
    expanded!.src = image.currentSrc || image.src;
    expanded!.alt = image.alt;
    title!.textContent = card?.querySelector('h3')?.textContent?.trim() || image.alt;
    sourceOrder = card?.querySelector<HTMLButtonElement>('button[data-open-order]:not(:disabled)') ?? null;
    order!.hidden = !sourceOrder;
    if (sourceOrder) order!.textContent = sourceOrder.textContent?.trim() || (english ? 'Order' : 'Замовити');
    smaller!.setAttribute('aria-label', english ? 'Zoom out' : 'Зменшити');
    larger!.setAttribute('aria-label', english ? 'Zoom in' : 'Збільшити');
    dialog!.querySelector('form button')?.setAttribute('aria-label', english ? 'Close' : 'Закрити');
    setZoom(1);
    dialog!.showModal();
  }

  document.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const card = event.target.closest<HTMLElement>('[data-product-card]');
    const image = event.target.closest<HTMLImageElement>('img[data-lightbox]');
    if (image) openImage(image, card);
    else if (event.target.closest('[data-expand-product]')) {
      const active = card?.querySelector<HTMLImageElement>('img[data-lightbox][tabindex="0"]')
        ?? card?.querySelector<HTMLImageElement>('img[data-lightbox]');
      if (active) openImage(active, card);
    }
  }, options);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (!(event.target instanceof HTMLImageElement) || !event.target.hasAttribute('data-lightbox')) return;
    event.preventDefault();
    openImage(event.target, event.target.closest('[data-product-card]'));
  }, options);
  smaller.addEventListener('click', () => setZoom(zoom - .25), options);
  larger.addEventListener('click', () => setZoom(zoom + .25), options);
  order.addEventListener('click', () => {
    const target = sourceOrder;
    dialog.close();
    target?.click();
  }, options);
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    sourceOrder = null;
    expanded.removeAttribute('src');
  }, options);
  document.addEventListener('astro:before-swap', () => {
    events.abort();
  }, { once: true });
}
