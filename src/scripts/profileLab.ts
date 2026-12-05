import { ACHIEVEMENTS_CATALOG } from '../data/gamification';
import { createRoleBadge, type ShopRole } from './roleBadge';

type Slot = 'banner' | 'frame' | 'effect' | 'panel' | 'role';
type Outfit = Partial<Record<Slot, string>>;
export type PreviewLook = { outfit?: Outfit; status?: string; online?: boolean };
type LabItem = { id: string; kind: Slot; uk: string; en: string; price: number; role?: ShopRole };
type LabState = { ok: true; catalog: LabItem[]; balance: number; owned: string[]; equipped: Outfit; status: string };

declare const __ALEXOV_OWNER_PREVIEW__: boolean;
const endpoint = __ALEXOV_OWNER_PREVIEW__ ? '/api/owner-preview/profile-lab' : '/api/profile/appearance';
const slots = { banner: ['Фони', 'Banners'], frame: ['Рамки', 'Frames'], effect: ['Ефекти', 'Effects'], panel: ['Панелі', 'Nameplates'], role: ['Ролі', 'Roles'] } as const;
const engraved = new Set(["lancet","winglet","moonphase","rivets","flare","frostpoint","chapel","spectrum","tidal","gilt","reliquary","obsidian","sovereign","vesper","halo","reef","shift","forge","sleet","spire","facets"]);
const imageUrl = (id: string) => {
  const extension = id.startsWith('workshop-') ? 'png' : id.startsWith('crest-') || engraved.has(id) ? 'svg' : 'webp';
  return `/images/profile-preview/${encodeURIComponent(id)}.${extension}`;
};
const frameEdges: Record<string, string> = {
  reliquary: '#bdafce', obsidian: '#8a95ac', sovereign: '#efc36c', evergreen: '#729678', blackchrome: '#9197af', goldforge: '#c39652', violetarc: '#ad86ef',
  icecarve: '#8bc2e2', emberwire: '#d96b57', steelchain: '#8795a4', emeraldcut: '#4bb28a',
  copperweld: '#c68768', tealchrome: '#71b8ca',
  'crest-ice-frame': '#8cddff', 'crest-circuit-frame': '#5ea3ff', 'crest-rose-frame': '#f16d89', 'crest-iris-frame': '#ae91ee', 'crest-amber-frame': '#e3aa61',
  'workshop-silver-chain': '#9ca9b6', 'workshop-ember-iron': '#d97046',
  'workshop-brass-fir': '#ba9556', 'workshop-frost-steel': '#b3d4ee',
};

export function paintProfileStyle(card: HTMLElement | null, avatar: HTMLElement | null, outfit: Outfit = {}) {
  for (const [element, slot] of [[card, 'banner'], [card, 'effect'], [card, 'panel'], [avatar, 'frame']] as const) {
    if (!element) continue;
    const id = outfit[slot];
    if (id) element.style.setProperty(`--profile-${slot}`, `url("${imageUrl(id)}")`);
    else element.style.removeProperty(`--profile-${slot}`);
  }
  if (card) {
    card.toggleAttribute('data-nameplate', Boolean(outfit.panel));
    card.toggleAttribute('data-profile-decoration', Boolean(outfit.effect));
    const edge = outfit.frame && frameEdges[outfit.frame];
    card.toggleAttribute('data-profile-card-frame', Boolean(edge));
    if (edge) card.style.setProperty('--profile-card-edge', edge);
    else card.style.removeProperty('--profile-card-edge');
  }
  if (avatar) avatar.dataset.profileFrame = outfit.frame || '';
}

export function paintPresence(element: HTMLElement | null, online: boolean, english: boolean) {
  if (!element) return;
  element.hidden = !online;
  element.setAttribute('role', 'img');
  element.title = english ? 'Active in Alexov Shop' : 'Зараз в Alexov Shop';
  element.setAttribute('aria-label', element.title);
}

export function renderProfileMedals(target: HTMLElement | null, earned: string[], english: boolean) {
  if (!target) return;
  const ids = ['founder-50', 'top-100'].filter(id => earned.includes(id));
  const key = `${ids.join(',')}:${english}`;
  if (target.dataset.medals === key) return;
  target.dataset.medals = key;
  target.replaceChildren();
  if (!ids.length) return;
  const details = document.createElement('div');
  details.id = `${target.id}-details`;
  details.className = 'profile-medal-details';
  details.setAttribute('aria-hidden', 'true');
  const inner = document.createElement('div');
  const text = document.createElement('p');
  inner.append(text);
  details.append(inner);
  const buttons = ids.map(id => {
    const achievement = ACHIEVEMENTS_CATALOG.find(entry => entry.id === id)!;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'profile-medal';
    button.dataset.medal = id;
    button.textContent = id === 'founder-50' ? '50' : '100';
    button.setAttribute('aria-label', english ? achievement.titleEn : achievement.titleUk);
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', details.id);
    button.addEventListener('click', () => {
      const expanded = button.getAttribute('aria-expanded') !== 'true';
      for (const other of buttons) other.setAttribute('aria-expanded', String(expanded && button === other));
      if (expanded) text.textContent = english ? achievement.descEn : achievement.descUk;
      details.toggleAttribute('data-expanded', expanded);
      details.setAttribute('aria-hidden', String(!expanded));
    });
    return button;
  });
  target.append(...buttons, details);
}

export function initProfileLab(getLocale: () => string, getDefaultRole: () => ShopRole | null | undefined, refreshOwnRole: () => void) {
  const dialog = document.querySelector<HTMLDialogElement>('#profile-lab');
  if (!dialog) return;
  const panel = dialog;
  const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const opener = get<HTMLButtonElement>('profile-lab-open');
  const roleOpener = get<HTMLButtonElement>('profile-role-edit');
  const statusOpener = get<HTMLButtonElement>('profile-status-edit');
  const statusForm = get<HTMLFormElement>('profile-status-form');
  const statusInput = get<HTMLInputElement>('profile-status-input');
  const saveStatus = get<HTMLButtonElement>('profile-status-save');
  const statusMessage = get('profile-status-message');
  const preview = get('profile-lab-preview');
  const photo = get<HTMLImageElement>('profile-lab-photo');
  const initials = get('profile-lab-initials');
  const previewRole = get('profile-lab-role');
  const balance = get('profile-lab-balance');
  const tabs = get('profile-lab-tabs');
  const items = get('profile-lab-items');
  const status = get('profile-lab-status');
  const apply = get<HTMLButtonElement>('profile-lab-apply');
  const clear = get<HTMLButtonElement>('profile-lab-clear');
  const retry = get<HTMLButtonElement>('profile-lab-refresh');
  const text = (uk: string, en: string) => getLocale() === 'en' ? en : uk;
  const balanceUnit = () => __ALEXOV_OWNER_PREVIEW__ ? 'JET' : text('балів', 'pts');
  let state: LabState | undefined;
  let slot: Slot = 'banner';
  let selected: LabItem | undefined;
  let busy = false;
  let returnFocus: HTMLElement | null = null;
  let customStatus = '';
  let online = false;
  let presenceExpires = 0;
  let presencePending = false;
  let statusRevision = 0;

  function roleFor(id: string | undefined) {
    return state?.catalog.find(item => item.kind === 'role' && item.id === id)?.role;
  }
  function equippedLook(): Outfit {
    return { role: getDefaultRole()?.id, ...state?.equipped };
  }

  function renderStatus() {
    get('profile-custom-status').textContent = customStatus || text('Додати статус', 'Add status');
    statusOpener.setAttribute('aria-label', customStatus ? text('Змінити статус', 'Edit status') : text('Додати статус', 'Add status'));
    get('profile-status-label').textContent = text('Статус профілю', 'Profile status');
    get('profile-status-cancel').textContent = text('Скасувати', 'Cancel');
    saveStatus.textContent = text('Зберегти', 'Save');
    roleOpener.setAttribute('aria-label', text('Змінити роль', 'Edit role'));
    get('profile-role-edit-label').textContent = text('Ролі', 'Roles');
    paintPresence(get('profile-presence'), online, getLocale() === 'en');
  }

  function renderSelection() {
    const equipped = equippedLook();
    const outfit = selected ? { ...equipped, [slot]: selected.id } : equipped;
    paintProfileStyle(preview, photo.parentElement, outfit);
    const role = roleFor(outfit.role) ?? (outfit.role === getDefaultRole()?.id ? getDefaultRole() : null);
    previewRole.replaceChildren(...(role ? [createRoleBadge(role)] : []));
    const owned = selected && state?.owned.includes(selected.id);
    const active = selected && equipped[slot] === selected.id;
    apply.hidden = !selected;
    apply.disabled = busy || Boolean(active) || Boolean(selected && !owned && selected.price > (state?.balance ?? 0));
    apply.textContent = active ? text('Використовується', 'Equipped') : owned ? text('Застосувати', 'Equip') :
      `${text('Купити й застосувати', 'Buy and equip')} · ${selected?.price ?? 0} ${balanceUnit()}`;
    clear.hidden = !equipped[slot];
    clear.disabled = busy;
    clear.textContent = text('Зняти', 'Remove');
    for (const button of items.querySelectorAll('button')) {
      button.disabled = busy;
      button.setAttribute('aria-pressed', String(button.dataset.item === selected?.id));
    }
    for (const button of tabs.querySelectorAll('button')) button.disabled = busy;
  }

  function renderCatalog() {
    renderStatus();
    const title = text('Оформлення профілю', 'Profile appearance');
    get('profile-lab-title').textContent = title;
    opener.setAttribute('aria-label', title);
    opener.title = title;
    tabs.setAttribute('aria-label', text('Категорії', 'Categories'));
    get('profile-lab-balance-label').textContent = (__ALEXOV_OWNER_PREVIEW__ ? text('Тестовий баланс', 'Test balance') : text('Баланс оформлення', 'Appearance balance'));
    retry.textContent = text('Спробувати ще раз', 'Try again');
    balance.textContent = state ? `${state.balance.toLocaleString(getLocale())} ${balanceUnit()}` : '—';
    tabs.replaceChildren(...Object.entries(slots).filter(([key]) => __ALEXOV_OWNER_PREVIEW__ || key !== 'role').map(([key, labels]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'liquid-pill';
      button.dataset.slot = key;
      button.textContent = text(labels[0], labels[1]);
      button.setAttribute('aria-pressed', String(key === slot));
      return button;
    }));
    items.replaceChildren(...(state?.catalog ?? []).filter(item => item.kind === slot).map(item => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'liquid-pill';
      button.dataset.item = item.id;
      button.dataset.kind = item.kind;
      if (item.role) button.append(createRoleBadge(item.role));
      else {
        const image = new Image();
        image.src = imageUrl(item.id);
        image.alt = '';
        image.decoding = 'async';
        image.loading = 'lazy';
        button.append(image, document.createTextNode(text(item.uk, item.en)));
      }
      const detail = document.createElement('small');
      detail.textContent = equippedLook()[slot] === item.id ? text('Використовується', 'Equipped') :
        state?.owned.includes(item.id) ? text('Придбано', 'Owned') : `${item.price.toLocaleString(getLocale())} ${balanceUnit()}`;
      button.append(detail);
      return button;
    }));
    renderSelection();
  }

  async function load(change?: { action: 'buy' | 'equip' | 'clear'; kind: Slot; itemId?: string }) {
    if (busy) return;
    busy = true;
    retry.hidden = true;
    if (panel.open) {
      status.textContent = text('Завантаження…', 'Loading…');
      renderSelection();
    }
    const request = new AbortController();
    const revision = statusRevision;
    const timeout = window.setTimeout(() => request.abort(), 12000);
    try {
      const response = await fetch(endpoint, { cache: 'no-store', signal: request.signal, ...(change && {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change),
      }) });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error);
      state = data;
      if (revision === statusRevision) customStatus = data.status || '';
      if (change) selected = undefined;
      paintProfileStyle(get('profile-identity-card'), get('profile-avatar-frame'), state?.equipped);
      refreshOwnRole();
      status.textContent = change ? text('Зміни збережено.', 'Changes saved.') : '';
    } catch (error) {
      status.textContent = error instanceof Error && error.message === 'insufficient-jet'
        ? (__ALEXOV_OWNER_PREVIEW__ ? text('Недостатньо тестових JET.', 'Not enough test JET.') :
          text('Недостатньо балів оформлення.', 'Not enough appearance points.'))
        : text('Не вдалося оновити оформлення.', 'Could not load or update the appearance.');
      retry.hidden = false;
    } finally {
      window.clearTimeout(timeout);
      busy = false;
      renderCatalog();
    }
  }

  function open(category: Slot, trigger: HTMLElement | null) {
    if (panel.open) return;
    returnFocus = trigger;
    const savedPhoto = get<HTMLImageElement>('modal-user-avatar');
    photo.hidden = savedPhoto.classList.contains('hidden');
    initials.hidden = !photo.hidden;
    initials.textContent = get('modal-user-initials').textContent;
    if (!photo.hidden) photo.src = savedPhoto.src;
    slot = category;
    selected = undefined;
    panel.showModal();
    renderCatalog();
    void load();
  }
  opener.addEventListener('click', () => open('banner', opener));
  if (__ALEXOV_OWNER_PREVIEW__) roleOpener.addEventListener('click', () => open('role', roleOpener));
  if (__ALEXOV_OWNER_PREVIEW__) document.getElementById('role-shop')?.addEventListener('alexov:open-role-shop', () => open('role', document.getElementById('profile-role-edit')));

  function toggleStatusForm(open: boolean) {
    statusForm.hidden = !open;
    statusOpener.setAttribute('aria-expanded', String(open));
    if (open) {
      statusInput.value = customStatus;
      statusMessage.textContent = '';
      statusInput.focus();
    } else statusOpener.focus({ preventScroll: true });
  }
  statusOpener.addEventListener('click', () => toggleStatusForm(statusForm.hidden));
  get('profile-status-cancel').addEventListener('click', () => toggleStatusForm(false));
  statusForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (saveStatus.disabled) return;
    if ([...statusInput.value.trim()].length > 120) {
      statusMessage.textContent = text('Максимум 120 символів.', 'Maximum 120 characters.');
      return;
    }
    saveStatus.disabled = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'status', status: statusInput.value }), signal: controller.signal });
      if (!response.ok) throw new Error('status-save');
      customStatus = (await response.json()).status;
      statusRevision++;
      renderStatus();
      if (!statusForm.hidden) toggleStatusForm(false);
    } catch {
      statusMessage.textContent = text('Не вдалося зберегти статус.', 'Could not save the status.');
    } finally {
      window.clearTimeout(timer);
      saveStatus.disabled = false;
    }
  });

  async function updatePresence() {
    online = !document.hidden && Date.now() < presenceExpires;
    renderStatus();
    if (document.hidden || presencePending) return;
    presencePending = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'presence' }), signal: controller.signal });
      if (response.ok) presenceExpires = Date.now() + 120_000;
    } catch {} finally {
      window.clearTimeout(timer);
      presencePending = false;
      online = !document.hidden && Date.now() < presenceExpires;
      renderStatus();
    }
  }
  tabs.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-slot]');
    if (!button || busy) return;
    slot = button.dataset.slot as Slot;
    selected = undefined;
    status.textContent = '';
    renderCatalog();
    tabs.querySelector<HTMLButtonElement>(`[data-slot="${slot}"]`)?.focus();
  });
  items.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-item]');
    if (!button || busy) return;
    selected = state?.catalog.find(item => item.kind === slot && item.id === button.dataset.item);
    status.textContent = '';
    renderSelection();
  });
  apply.addEventListener('click', () => {
    if (selected) void load({ action: state?.owned.includes(selected.id) ? 'equip' : 'buy', kind: selected.kind, itemId: selected.id });
  });
  clear.addEventListener('click', () => void load({ action: 'clear', kind: slot }));
  retry.addEventListener('click', () => void load());
  panel.addEventListener('close', () => returnFocus?.focus({ preventScroll: true }));
  const localeObserver = new MutationObserver(renderCatalog);
  localeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  window.addEventListener('pageshow', event => { if (event.persisted) void load(); });
  const presenceTimer = window.setInterval(updatePresence, 45000);
  const refresh = () => { void load(); void updatePresence(); };
  document.addEventListener('alexov:profile-ready', refresh);
  document.addEventListener('visibilitychange', updatePresence);
  document.addEventListener('astro:before-swap', () => {
    window.clearInterval(presenceTimer);
    document.removeEventListener('visibilitychange', updatePresence);
    document.removeEventListener('alexov:profile-ready', refresh);
    localeObserver.disconnect();
  }, { once: true });
  document.documentElement.classList.add('profile-lab-ui');
  if (__ALEXOV_OWNER_PREVIEW__) refresh();

  return {
    get look(): PreviewLook { return { outfit: state?.equipped, status: customStatus, online }; },
    get role() { return state?.equipped.role === undefined ? undefined : roleFor(state.equipped.role) ?? null; },
  };
}
