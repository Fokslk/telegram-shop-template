const STORAGE_KEYS = {
  carts: 'tshop_v1_carts',
  favorites: 'tshop_v1_favorites',
  prefs: 'tshop_v1_prefs',
};

export const ORDER_STATUS_LABELS = {
  new: 'Новый',
  in_progress: 'В работе',
  done: 'Выполнен',
  cancelled: 'Отменён',
};

export const ORDER_MODE_LABELS = { retail: 'Розница', wholesale: 'Опт' };
export const DELIVERY_LABELS = { pickup: 'Самовывоз', courier: 'Доставка' };

function emptyOrderForm(withPromo = false) {
  return {
    name: '',
    contact: '',
    delivery: 'pickup',
    address: '',
    comment: '',
    ...(withPromo ? { promo: '' } : {}),
  };
}

export const state = {
  ready: false,
  settings: null,
  categories: [],
  products: [],
  me: null,

  view: 'home',
  category: 'all',
  search: '',
  sort: 'popular',
  profileTab: 'orders',

  carts: { retail: {}, wholesale: {} },
  favorites: [],
  prefs: { haptics: true },
  forms: {
    retail: emptyOrderForm(true),
    wholesale: emptyOrderForm(false),
  },
  busy: { retail: false, wholesale: false },

  orders: [],
  ordersLoaded: false,
  ordersError: null,
  ordersStale: false,

  admin: {
    tab: 'overview',
    loaded: {},
    data: { overview: null, products: [], orders: [], categories: [] },
    filters: { orderMode: 'all', productSearch: '' },
    error: null,
  },
};

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage may be unavailable inside some WebViews */
  }
}

export function loadPersisted() {
  const carts = readJson(STORAGE_KEYS.carts, null);
  if (carts && typeof carts === 'object') {
    for (const mode of ['retail', 'wholesale']) {
      const source = carts[mode];
      if (!source || typeof source !== 'object') continue;
      const clean = {};
      for (const [id, qty] of Object.entries(source)) {
        const n = Number(qty);
        if (Number.isInteger(n) && n > 0) clean[String(Number(id))] = Math.min(999, n);
      }
      state.carts[mode] = clean;
    }
  }
  const favorites = readJson(STORAGE_KEYS.favorites, []);
  if (Array.isArray(favorites)) {
    state.favorites = [...new Set(favorites.map(Number).filter((id) => Number.isInteger(id)))];
  }
  const prefs = readJson(STORAGE_KEYS.prefs, null);
  if (prefs && typeof prefs === 'object') {
    state.prefs.haptics = prefs.haptics !== false;
  }
}

export function persistCarts() {
  writeJson(STORAGE_KEYS.carts, state.carts);
}

export function persistFavorites() {
  writeJson(STORAGE_KEYS.favorites, state.favorites);
}

export function persistPrefs() {
  writeJson(STORAGE_KEYS.prefs, state.prefs);
}

export function sanitizeWithCatalog() {
  const known = new Set(state.products.map((p) => p.id));
  let changed = false;
  for (const mode of ['retail', 'wholesale']) {
    const next = {};
    for (const [id, qty] of Object.entries(state.carts[mode] || {})) {
      const numericId = Number(id);
      if (known.has(numericId)) {
        next[String(numericId)] = Math.max(1, Math.min(999, Number(qty) || 1));
      } else {
        changed = true;
      }
    }
    state.carts[mode] = next;
  }
  const nextFavorites = state.favorites.filter((id) => known.has(id));
  if (nextFavorites.length !== state.favorites.length) {
    state.favorites = nextFavorites;
    changed = true;
  }
  if (state.category !== 'all' && !state.categories.some((c) => c.slug === state.category)) {
    state.category = 'all';
  }
  if (changed) {
    persistCarts();
    persistFavorites();
  }
}

export function resetOrderForm(mode) {
  state.forms[mode] = emptyOrderForm(mode === 'retail');
}

/* ------------------------------------------------------------------ */
/* Money & text helpers                                                */
/* ------------------------------------------------------------------ */
const priceFormatter = new Intl.NumberFormat('ru-RU');

export function formatPrice(value) {
  const number = Number(value);
  return `${priceFormatter.format(Math.round(Number.isFinite(number) ? number : 0))} ₽`;
}

export function plural(count, one, few, many) {
  const abs = Math.abs(Number(count)) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}

/* ------------------------------------------------------------------ */
/* Catalog                                                             */
/* ------------------------------------------------------------------ */
export function findProduct(id) {
  return state.products.find((p) => p.id === Number(id)) || null;
}

export function filteredProducts() {
  const query = state.search.trim().toLowerCase();
  const items = state.products.filter((product) => {
    if (state.category !== 'all' && product.category_slug !== state.category) return false;
    if (!query) return true;
    const haystack = `${product.title} ${product.tagline} ${product.description}`.toLowerCase();
    return haystack.includes(query);
  });
  const sort = state.sort;
  items.sort((a, b) => {
    if (sort === 'price-asc') return a.price - b.price || a.id - b.id;
    if (sort === 'price-desc') return b.price - a.price || a.id - b.id;
    if (sort === 'wholesale-asc') return a.wholesale_price - b.wholesale_price || a.id - b.id;
    return b.popular - a.popular || a.id - b.id;
  });
  return items;
}

export function productsInCategory(categoryId) {
  return state.products.filter((p) => p.category_id === categoryId).length;
}

/* ------------------------------------------------------------------ */
/* Carts                                                               */
/* ------------------------------------------------------------------ */
export function cartEntries(mode) {
  const cart = state.carts[mode] || {};
  const result = [];
  for (const [id, qty] of Object.entries(cart)) {
    const product = state.products.find((p) => p.id === Number(id));
    if (!product) continue;
    const quantity = Math.max(1, Number(qty) || 1);
    const unit = mode === 'wholesale' ? product.wholesale_price : product.price;
    result.push({ product, qty: quantity, unit, lineTotal: unit * quantity });
  }
  return result;
}

export function cartCount(mode) {
  return cartEntries(mode).reduce((sum, entry) => sum + entry.qty, 0);
}

export function cartSubtotal(mode) {
  return cartEntries(mode).reduce((sum, entry) => sum + entry.lineTotal, 0);
}

export function totalCartCount() {
  return cartCount('retail') + cartCount('wholesale');
}

export function productQtyInCarts(productId) {
  const key = String(Number(productId));
  return (
    Number(state.carts.retail[key] || 0) + Number(state.carts.wholesale[key] || 0)
  );
}

export function cartHasUnavailable(mode) {
  return cartEntries(mode).some((entry) => !entry.product.in_stock);
}

export function addToCart(productId, mode, qty = 1) {
  const key = String(Number(productId));
  const current = Number(state.carts[mode][key] || 0);
  state.carts[mode][key] = Math.max(1, Math.min(999, current + qty));
  persistCarts();
}

export function setCartQty(productId, mode, qty) {
  const key = String(Number(productId));
  const next = Math.max(1, Math.min(999, Number(qty) || 1));
  state.carts[mode][key] = next;
  persistCarts();
}

export function removeFromCart(productId, mode) {
  delete state.carts[mode][String(Number(productId))];
  persistCarts();
}

export function clearCart(mode) {
  state.carts[mode] = {};
  persistCarts();
}

/* ------------------------------------------------------------------ */
/* Promo & totals                                                      */
/* ------------------------------------------------------------------ */
export function promoState() {
  const promo = state.settings?.promo || { active: false, code: '', percent: 0 };
  const input = String(state.forms.retail.promo || '').trim().toUpperCase();
  const code = String(promo.code || '').trim().toUpperCase();
  const active = Boolean(promo.active);
  const matched = Boolean(active && code && input === code);
  return { active, code, percent: Number(promo.percent) || 0, input, matched };
}

export function retailTotals() {
  const subtotal = cartSubtotal('retail');
  const promo = promoState();
  const discount = promo.matched ? Math.round((subtotal * promo.percent) / 100) : 0;
  return { subtotal, discount, total: subtotal - discount, promo };
}

export function wholesaleTotals() {
  const subtotal = cartSubtotal('wholesale');
  const minTotal = Math.max(0, Number(state.settings?.wholesale?.min_total) || 0);
  const remaining = Math.max(0, minTotal - subtotal);
  const met = subtotal >= minTotal;
  const progress = minTotal <= 0 ? 100 : Math.min(100, Math.round((subtotal / minTotal) * 100));
  return { subtotal, minTotal, remaining, met, progress };
}

/* ------------------------------------------------------------------ */
/* Favorites                                                           */
/* ------------------------------------------------------------------ */
export function isFavorite(productId) {
  return state.favorites.includes(Number(productId));
}

export function toggleFavorite(productId) {
  const id = Number(productId);
  if (state.favorites.includes(id)) {
    state.favorites = state.favorites.filter((item) => item !== id);
    persistFavorites();
    return false;
  }
  state.favorites = [...state.favorites, id];
  persistFavorites();
  return true;
}

/* ------------------------------------------------------------------ */
/* Draft message for the manager                                       */
/* ------------------------------------------------------------------ */
export function buildDraftText(mode) {
  const brand = state.settings?.brand?.name || 'Магазин';
  const entries = cartEntries(mode);
  if (!entries.length) {
    return `Здравствуйте! Хочу уточнить наличие и условия заказа в ${brand}.`;
  }
  const lines = [`${brand} — Заказ (${mode === 'retail' ? 'РОЗНИЦА' : 'ОПТ'})`, ''];
  entries.forEach((entry) => {
    lines.push(`• ${entry.product.title} × ${entry.qty} — ${formatPrice(entry.lineTotal)}`);
  });
  lines.push('');
  if (mode === 'retail') {
    const totals = retailTotals();
    lines.push(`Сумма: ${formatPrice(totals.subtotal)}`);
    if (totals.discount) {
      lines.push(`Скидка ${totals.promo.code}: −${formatPrice(totals.discount)}`);
    }
    lines.push(`Итого: ${formatPrice(totals.total)}`);
  } else {
    const totals = wholesaleTotals();
    lines.push(`Сумма: ${formatPrice(totals.subtotal)}`, `Итого: ${formatPrice(totals.subtotal)}`);
  }
  const form = state.forms[mode];
  lines.push(`Способ получения: ${form.delivery === 'courier' ? 'Доставка' : 'Самовывоз'}`);
  if (form.delivery === 'courier' && form.address.trim()) {
    lines.push(`Адрес: ${form.address.trim()}`);
  }
  const name = form.name.trim();
  const contact = form.contact.trim();
  if (name || contact) {
    lines.push(`Клиент: ${name}${contact ? ` (${contact})` : ''}`);
  }
  if (form.comment.trim()) {
    lines.push(`Комментарий: ${form.comment.trim()}`);
  }
  return lines.join('\n');
}
