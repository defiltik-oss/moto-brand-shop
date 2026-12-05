/// <reference types="vite/client" />
import type { ProductColorOption, ProductItem } from '../data/products';

type AdminProduct = ProductItem & { hidden: boolean; previewOnly?: boolean };
const uploadTypes = 'image/jpeg,image/png,image/webp';
const adminProductsUrl = '/api/admin/products';
const adminId = '5905168657';
const catalogManagers = new Set([adminId, '1584563923']);

export function watchCatalogAdmin(getInitData: () => string, refresh: () => Promise<void>) {
  let pending = false;
  let authorized = false;
  const check = async () => {
    if (pending || authorized || document.hidden) return;
    pending = true;
    try {
      const response = await fetch(adminProductsUrl, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'X-Telegram-Init-Data': getInitData() },
      });
      if (!response.ok) return;
      const data = await response.json();
      if (data.isAdmin !== true || !catalogManagers.has(String(data.telegram_id)) || !Array.isArray(data.products)) return;
      initCatalogAdmin(getInitData, refresh, data.products);
      authorized = true;
    } catch {
      // Keep the controls hidden while authorization is unavailable.
    } finally {
      pending = false;
    }
  };
  document.addEventListener('alexov:profile-ready', check);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  document.addEventListener('astro:before-swap', () => {
    document.removeEventListener('alexov:profile-ready', check);
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('focus', check);
  }, { once: true });
  check();
}

function initCatalogAdmin(getInitData: () => string, refresh: () => Promise<void>, products: AdminProduct[]) {
  const controls = document.getElementById('catalog-admin-controls');
  if (!controls?.hidden) return;
  const headers = () => ({ 'X-Telegram-Init-Data': getInitData() });

  const open = document.querySelector<HTMLButtonElement>('#catalog-admin-open')!;
  const dialog = document.querySelector<HTMLDialogElement>('#catalog-admin')!;
  const form = document.querySelector<HTMLFormElement>('#catalog-admin-form')!;
  const picker = document.querySelector<HTMLSelectElement>('#catalog-admin-pick')!;
  const variants = document.getElementById('catalog-admin-variants')!;
  const gallery = document.getElementById('catalog-admin-gallery')!;
  const addColor = document.getElementById('catalog-admin-add-color')!;
  const status = document.getElementById('catalog-admin-status')!;
  const title = document.getElementById('catalog-admin-title')!;
  const feedback = document.getElementById('catalog-admin-feedback')!;
  const grid = document.getElementById('catalog-grid')!;
  const actions = document.querySelector<HTMLElement>('#product-admin-actions > [data-product-admin]')!;
  if (!open || !dialog || !form || !picker || !variants || !gallery || !addColor || !status || !title || !feedback || !grid || !actions) return;
  const next = document.querySelector<HTMLButtonElement>('#admin-next')!;
  const back = document.querySelector<HTMLButtonElement>('#admin-back')!;
  const submitButton = form.querySelector<HTMLButtonElement>('.admin-submit')!;
  const removeCurrent = document.querySelector<HTMLButtonElement>('#admin-delete-current')!;
  const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  const notifyOption = document.getElementById('admin-notify-option')!;
  const notifyHint = document.getElementById('admin-notify-hint')!;
  const notifyInput = input('notifyUsers') as HTMLInputElement;
  const updateNotifyOption = () => {
    const previous = products.find(item => item.id === picker.value);
    const eligible = input('statusType').value === 'in_stock' && !input('hidden').checked
      && !previous?.previewOnly && (!previous || previous.statusType === 'out_of_stock');
    notifyOption.hidden = notifyHint.hidden = !eligible;
    if (!eligible) notifyInput.checked = false;
  };
  input('statusType').addEventListener('change', updateNotifyOption);
  input('hidden').addEventListener('change', updateNotifyOption);
  const preview = document.querySelector<HTMLImageElement>('#admin-image-preview')!;
  const previewEmpty = document.getElementById('admin-preview-empty')!;
  let previewUrl: string | undefined;
  const showStep = (step: 1 | 2) => {
    form.querySelectorAll<HTMLElement>('[data-admin-step]').forEach(section => { section.hidden = section.dataset.adminStep !== String(step); });
    form.querySelectorAll<HTMLElement>('[data-admin-progress]').forEach(label => {
      if (label.dataset.adminProgress === String(step)) label.setAttribute('aria-current', 'step');
      else label.removeAttribute('aria-current');
    });
    back.hidden = step === 1;
    submitButton.hidden = step === 1;
    if (step === 2) selectLanguage('uk');
    dialog.querySelector('.admin-body')?.scrollTo({ top: 0, behavior: 'instant' });
  };
  const updatePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
    const file = gallery.querySelector<HTMLInputElement>('[data-photo-files]')?.files?.[0];
    const saved = gallery.querySelector<HTMLElement>('[data-saved-photo]')?.dataset.savedPhoto;
    if (file?.type.startsWith('image/')) previewUrl = URL.createObjectURL(file);
    const src = previewUrl || saved;
    if (src) preview.src = src;
    else preview.removeAttribute('src');
    preview.hidden = !src;
    previewEmpty.hidden = Boolean(src);
  };
  gallery.addEventListener('change', updatePreview);
  gallery.addEventListener('click', event => {
    if ((event.target as HTMLElement).closest('[data-saved-photos] button')) queueMicrotask(updatePreview);
  });
  dialog.addEventListener('close', () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
  });
  next.onclick = () => {
    if (!picker.value && !gallery.querySelector('[data-saved-photo]') && !gallery.querySelector<HTMLInputElement>('[data-photo-files]')?.files?.length) {
      status.textContent = 'Спершу додайте фото товару.';
      gallery.querySelector<HTMLInputElement>('[data-photo-files]')?.focus();
      return;
    }
    status.textContent = '';
    showStep(2);
  };
  back.onclick = () => showStep(1);
  const fields = ['titleUk', 'titleEn', 'categoryUk', 'categoryEn', 'descriptionUk', 'descriptionEn'] as const;
  const languageTabs = Array.from(form.querySelectorAll<HTMLButtonElement>('[data-admin-language]'));
  const languagePanels = Array.from(form.querySelectorAll<HTMLElement>('[data-admin-language-panel]'));
  function selectLanguage(language: string, focus = false) {
    for (const tab of languageTabs) {
      const active = tab.dataset.adminLanguage === language;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      if (active && focus) tab.focus();
    }
    for (const panel of languagePanels) panel.hidden = panel.dataset.adminLanguagePanel !== language;
  }
  for (const [index, tab] of languageTabs.entries()) {
    tab.addEventListener('click', () => selectLanguage(tab.dataset.adminLanguage!));
    tab.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const next = (index + (event.key === 'ArrowRight' ? 1 : -1) + languageTabs.length) % languageTabs.length;
      selectLanguage(languageTabs[next].dataset.adminLanguage!, true);
    });
  }
  form.addEventListener('invalid', event => {
    const panel = (event.target as HTMLElement).closest<HTMLElement>('[data-admin-language-panel]');
    if (panel) selectLanguage(panel.dataset.adminLanguagePanel!);
  }, true);

  function photoInputs(parent: HTMLElement, urls: string[]) {
    const saved = document.createElement('div');
    saved.className = 'admin-photo-list';
    saved.dataset.savedPhotos = '';
    urls.filter(Boolean).forEach((url, index) => {
      const item = document.createElement('div');
      item.dataset.savedPhoto = url;
      const preview = document.createElement('img');
      preview.src = url;
      preview.alt = `Фото ${index + 1}`;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'liquid-pill';
      remove.textContent = '×';
      remove.setAttribute('aria-label', `Прибрати фото ${index + 1}`);
      remove.onclick = () => item.remove();
      item.append(preview, remove);
      saved.append(item);
    });
    const files = document.createElement('input');
    files.type = 'file';
    files.accept = uploadTypes;
    files.multiple = true;
    files.dataset.photoFiles = '';
    const upload = document.createElement('label');
    upload.textContent = 'Вибрати зображення · JPG, PNG, WebP до 1,5 МБ';
    upload.append(files);
    parent.append(saved, upload);
  }

  function colorFieldset(color?: ProductColorOption) {
    const group = document.createElement('section');
    group.dataset.variant = '';
    group.className = 'glass-sub grid gap-2 rounded-xl p-3';
    const legend = document.createElement('h3');
    legend.textContent = 'Варіант кольору';
    group.append(legend);
    for (const [key, text, type, value] of [
      ['id', 'ID кольору', 'text', color?.id || ''],
      ['nameUk', 'Назва кольору (UA)', 'text', color?.nameUk || ''],
      ['nameEn', 'Назва кольору (EN)', 'text', color?.nameEn || ''],
      ['colorCode', 'Зразок кольору', 'color', color?.colorCode || '#111111'],
    ]) {
      const label = document.createElement('label');
      label.textContent = text;
      const field = document.createElement('input');
      field.type = type;
      field.value = value;
      field.dataset.colorField = key;
      field.required = key !== 'nameEn';
      field.maxLength = key === 'id' ? 64 : 40;
      label.append(field);
      group.append(label);
    }
    photoInputs(group, color ? color.photos ?? [color.image] : []);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'liquid-pill py-2';
    remove.textContent = 'Видалити цей колір';
    remove.onclick = () => group.remove();
    group.append(remove);
    return group;
  }

  function editProduct() {
    showStep(1);
    selectLanguage('uk');
    const product = products.find(item => item.id === picker.value);
    removeCurrent.hidden = !product;
    title.textContent = 'Товар';
    form.reset();
    input('id').value = product?.id ?? '';
    input('id').readOnly = Boolean(product);
    for (const field of fields) input(field).value = product?.[field] ?? '';
    input('hidden').checked = product?.hidden ?? false;
    input('statusType').value = product?.statusType ?? 'coming_soon';
    updateNotifyOption();
    input('price').value = product?.price ? String(product.price) : product?.priceUah?.replace(/\s/g, '') ?? '';
    gallery.querySelectorAll('label, [data-saved-photos]').forEach(element => element.remove());
    photoInputs(gallery, product?.gallery ?? (product && !product.colorVariants?.length
      ? [product.image, product.secondaryImage].filter((url): url is string => Boolean(url)) : []));
    updatePreview();
    variants.replaceChildren(...(product?.colorVariants ?? []).map(colorFieldset));
    status.textContent = '';
  }

  function populate(selected = '') {
    picker.replaceChildren(new Option('Новий товар', ''));
    for (const item of products) picker.add(new Option(item.titleUk + (item.hidden ? ' (приховано)' : ''), item.id));
    picker.value = selected;
    picker.closest<HTMLElement>('.admin-picker')!.hidden = products.length === 0;
    editProduct();
  }

  function remember(product: AdminProduct) {
    const index = products.findIndex(item => item.id === product.id);
    if (index === -1) products.unshift(product);
    else products[index] = product;
  }

  async function showEditor(id = '') {
    if (dialog.open || open.disabled) return;
    dialog.showModal();
    const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
    form.hidden = true;
    picker.disabled = true;
    const notice = document.createElement('p');
    notice.setAttribute('role', 'status');
    notice.textContent = 'Завантаження товарів…';
    form.before(notice);
    open.disabled = true;
    try {
      const response = await fetch(adminProductsUrl, { headers: headers(), cache: 'no-store' });
      if (response.status === 403) throw new Error('Сервер не підтвердив права на редагування. Перезапустіть Mini App у Telegram.');
      if (!response.ok) throw new Error('Не вдалося завантажити каталог.');
      const data = await response.json();
      if (!Array.isArray(data.products)) throw new Error('Не вдалося завантажити каталог.');
      if (id && !data.products.some((product: AdminProduct) => product.id === id)) throw new Error('Товар більше не доступний.');
      products.splice(0, products.length, ...data.products);
      populate(id);
      picker.disabled = false;
      submit.disabled = false;
      form.hidden = false;
      notice.remove();
    } catch (error) {
      notice.textContent = error instanceof Error ? error.message : 'Не вдалося завантажити каталог.';
    } finally {
      open.disabled = false;
      if (dialog.open) dialog.addEventListener('close', () => notice.remove(), { once: true });
      else notice.remove();
    }
  }

  removeCurrent.onclick = async () => {
    const id = picker.value;
    const product = products.find(item => item.id === id);
    if (!product || !window.confirm(`Видалити «${product.titleUk}» назавжди? Фото та варіанти буде видалено.`)) return;
    removeCurrent.disabled = true;
    try {
      const response = await fetch(adminProductsUrl, {
        method: 'DELETE', headers: { ...headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, confirmId: id }),
      });
      if (!response.ok) throw new Error(response.status === 403 ? 'Немає прав на видалення.' : 'Не вдалося видалити товар.');
      products.splice(products.findIndex(item => item.id === id), 1);
      populate();
      status.textContent = 'Товар видалено.';
      await refresh().catch(() => { status.textContent = 'Товар видалено. Оновіть сторінку для перевірки.'; });
    } catch (error) { status.textContent = error instanceof Error ? error.message : 'Не вдалося видалити товар.'; }
    finally { removeCurrent.disabled = false; }
  };

  function mountCardActions() {
    grid.querySelectorAll<HTMLElement>('[data-product-admin-host]:not([hidden])').forEach(card => {
      const id = card.dataset.productId;
      const product = products.find(item => item.id === id);
      if (!id || product?.hidden || card.querySelector('[data-product-admin]')) return;
      const controls = actions.cloneNode(true) as HTMLElement;
      const edit = controls.querySelector<HTMLButtonElement>('[data-edit-product]')!;
      const remove = controls.querySelector<HTMLButtonElement>('[data-delete-product]')!;
      const select = controls.querySelector<HTMLSelectElement>('[data-product-status]')!;
      edit.onclick = () => { void showEditor(id); };
      remove.onclick = async () => {
        const name = product?.titleUk || id;
        if (!window.confirm(`Видалити «${name}» назавжди? Фото та варіанти також буде видалено.`)) return;
        edit.disabled = remove.disabled = select.disabled = true;
        feedback.hidden = false;
        feedback.textContent = 'Видаляємо товар…';
        try {
          const response = await fetch(adminProductsUrl, {
            method: 'DELETE', headers: { ...headers(), 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, confirmId: id }),
          });
          if (!response.ok) throw new Error(response.status === 403 ? 'Немає прав на видалення.' : 'Не вдалося видалити товар.');
          const index = products.findIndex(item => item.id === id);
          if (index !== -1) products.splice(index, 1);
          card.hidden = true;
          feedback.textContent = 'Товар видалено.';
          await refresh().catch(() => { feedback.textContent = 'Товар видалено. Оновіть сторінку для перевірки каталогу.'; });
        } catch (error) {
          feedback.textContent = error instanceof Error ? error.message : 'Не вдалося видалити товар.';
        } finally { edit.disabled = remove.disabled = select.disabled = false; }
      };
      select.value = product?.statusType ?? card.dataset.catalogStatus ?? 'coming_soon';
      let savedStatus = select.value;
      select.onchange = async () => {
        const notifyUsers = !product?.previewOnly && savedStatus === 'out_of_stock' && select.value === 'in_stock'
          && window.confirm('Надіслати сповіщення всім користувачам бота про повернення товару в наявність?');
        select.disabled = true;
        edit.disabled = true;
        feedback.hidden = false;
        feedback.textContent = 'Оновлюю статус…';
        try {
          const response = await fetch(adminProductsUrl, {
            method: 'PATCH',
            headers: { ...headers(), 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, statusType: select.value, notifyUsers }),
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error === 'price-required'
            ? 'Спочатку вкажіть ціну товару.'
            : response.status === 403 ? 'Знову відкрийте магазин у Telegram.' : 'Не вдалося змінити статус.');
          remember(data.product);
          select.value = data.product.statusType;
          savedStatus = select.value;
          card.dataset.catalogStatus = savedStatus;
          feedback.textContent = data.broadcastId ? 'Статус оновлено. Розсилку поставлено в чергу.' : 'Статус оновлено.';
          await refresh().catch(() => { feedback.textContent = 'Статус збережено. Оновіть сторінку.'; });
        } catch (error) {
          select.value = savedStatus;
          feedback.textContent = error instanceof Error ? error.message : 'Не вдалося змінити статус.';
        } finally {
          select.disabled = false;
          edit.disabled = false;
        }
      };
      (card.querySelector('.product-card-bottom') ?? card).append(controls);
    });
  }

  const observer = new MutationObserver(mountCardActions);
  observer.observe(grid, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('astro:before-swap', () => observer.disconnect(), { once: true });
  mountCardActions();

  picker.onchange = editProduct;
  addColor.onclick = () => {
    if (variants.children.length < 8) variants.append(colorFieldset());
    else status.textContent = 'Максимум 8 кольорів на товар.';
  };
  open.onclick = () => { void showEditor(); };
  form.onsubmit = async event => {
    event.preventDefault();
    const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
    if (submit.disabled) return;
    submit.disabled = true;
    picker.disabled = true;
    status.textContent = 'Зберігаю…';
    try {
      const body = new FormData();
      let upload = 0;
      const photos = (group: HTMLElement) => {
        const paths = Array.from(group.querySelectorAll<HTMLElement>('[data-saved-photo]'), photo => photo.dataset.savedPhoto!);
        for (const file of group.querySelector<HTMLInputElement>('[data-photo-files]')!.files ?? []) {
          if (file.size > 1_500_000 || upload >= 12) throw new Error('Максимум 12 нових фото за раз, до 1,5 МБ кожне.');
          const key = 'upload:' + upload++;
          body.append(key, file);
          paths.push(key);
        }
        if (paths.length > 6) throw new Error('Максимум 6 фото в одній галереї.');
        return paths;
      };
      const id = input('id').value.trim();
      if (!picker.value && products.some(product => product.id === id)) throw new Error('Товар із таким ID вже існує.');
      const colorVariants = Array.from(variants.querySelectorAll<HTMLElement>('[data-variant]'), group => ({
        ...Object.fromEntries(Array.from(group.querySelectorAll<HTMLInputElement>('[data-color-field]'), el => [el.dataset.colorField, el.value.trim()])),
        photos: photos(group),
      }));
      body.set('product', JSON.stringify({
        ...Object.fromEntries(fields.map(name => [name, input(name).value.trim()])),
        id, create: !picker.value, hidden: input('hidden').checked, statusType: input('statusType').value,
        notifyUsers: notifyInput.checked,
        price: input('price').value ? Number(input('price').value) : null,
        gallery: photos(gallery), colorVariants,
      }));
      const result = await fetch(adminProductsUrl, { method: 'PUT', headers: headers(), body });
      const data = await result.json();
      if (!result.ok) throw new Error(result.status === 403 ? 'Сервер не підтвердив права на збереження. Перезапустіть Mini App у Telegram.' : 'Помилка збереження: ' + data.error);
      remember(data.product);
      populate(id);
      status.textContent = data.broadcastId ? 'Збережено. Сповіщення поставлено в чергу.' : 'Збережено.';
      await refresh().catch(() => { status.textContent = 'Збережено. Оновіть сторінку, щоб побачити зміни.'; });
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Не вдалося зберегти товар.';
    } finally {
      submit.disabled = false;
      picker.disabled = false;
    }
  };
  controls.hidden = false;
}
