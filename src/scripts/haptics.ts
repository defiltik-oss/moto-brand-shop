type Feedback = 'press' | 'selection' | 'tap' | 'reward';

type TelegramHaptics = {
  platform?: string;
  isVersionAtLeast?: (version: string) => boolean;
  HapticFeedback?: {
    impactOccurred?: (style: 'soft' | 'light') => void;
    notificationOccurred?: (type: 'success') => void;
    selectionChanged?: () => void;
  };
};

const durations: Record<Feedback, number> = { press: 10, selection: 10, tap: 12, reward: 25 };
let lastPulse = -Infinity;

export function haptic(feedback: Feedback) {
  if (document.hidden || document.documentElement.classList.contains('performance-mode')) return;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData || matchMedia('(prefers-reduced-data: reduce)').matches) return;

  const now = performance.now();
  if (feedback !== 'reward' && now - lastPulse < 65) return;
  try {
    const app = (window as Window & { Telegram?: { WebApp?: TelegramHaptics } }).Telegram?.WebApp;
    const api = app?.platform !== 'unknown' && app?.isVersionAtLeast?.('6.1') !== false ? app?.HapticFeedback : undefined;
    if (feedback === 'reward' && typeof api?.notificationOccurred === 'function') api.notificationOccurred('success');
    else if (feedback === 'selection' && typeof api?.selectionChanged === 'function') api.selectionChanged();
    else if ((feedback === 'press' || feedback === 'tap') && typeof api?.impactOccurred === 'function') {
      api.impactOccurred(feedback === 'tap' ? 'light' : 'soft');
    } else {
      browserPulse(feedback, now);
      return;
    }
    lastPulse = now;
  } catch {
    browserPulse(feedback, now);
  }
}

function browserPulse(feedback: Feedback, now: number) {
  if (typeof navigator.vibrate !== 'function' || navigator.userActivation?.hasBeenActive === false) return;
  try {
    if (navigator.vibrate(durations[feedback])) lastPulse = now;
  } catch { /* Optional feedback must never affect the action. */ }
}

export function initHaptics() {
  const events = new AbortController();
  const options = { signal: events.signal };
  document.addEventListener('click', event => {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    const control = event.target.closest('button, a[href], [role="tab"], [role="switch"], [role="button"]');
    if (!control || control.id === 'jet-tap' || control.closest('[inert], :disabled, [aria-disabled="true"]')) return;
    haptic('press');
  }, options);
  document.addEventListener('change', event => {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    if (event.target.matches('select, input[type="checkbox"], input[type="radio"]')) haptic('selection');
  }, options);
  document.addEventListener('astro:before-swap', () => events.abort(), { once: true });
}
