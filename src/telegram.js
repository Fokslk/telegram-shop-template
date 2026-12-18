let tg = null;

export function tgSupports(version) {
  if (!tg) return false;
  try {
    if (typeof tg.isVersionAtLeast === 'function') return tg.isVersionAtLeast(version);
  } catch {
    /* ignore */
  }
  return true;
}

export function initTelegram() {
  try {
    tg = window.Telegram?.WebApp || null;
  } catch {
    tg = null;
  }
  if (tg) {
    try {
      tg.ready();
      tg.expand();
    } catch {
      /* older SDK versions */
    }
    if (tgSupports('6.1')) {
      try {
        tg.setHeaderColor?.('#070708');
        tg.setBackgroundColor?.('#070708');
      } catch {
        /* optional */
      }
    }
  }
  return tg;
}

export function getTelegram() {
  return tg;
}

export function getInitData() {
  try {
    return tg?.initData || '';
  } catch {
    return '';
  }
}
