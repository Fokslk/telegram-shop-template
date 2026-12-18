import '@fontsource-variable/manrope';
import '@fontsource-variable/unbounded';
import 'lenis/dist/lenis.css';
import './style.css';

import { animate } from 'motion';
import { api, apiDownload } from './api.js';
import { initTelegram, getTelegram, tgSupports } from './telegram.js';
import {
  state,
  loadPersisted,
  sanitizeWithCatalog,
  persistCarts,
  persistPrefs,
  addToCart,
  setCartQty,
  removeFromCart,
  clearCart,
  toggleFavorite,
  resetOrderForm,
  cartEntries,
  productQtyInCarts,
  cartHasUnavailable,
  retailTotals,
  wholesaleTotals,
  promoState,
  isFavorite,
  totalCartCount,
  formatPrice,
  plural,
  buildDraftText,
  findProduct,
  filteredProducts,
} from './store.js';
import { icon } from './icons.js';
import { escapeHtml, escapeAttr, copyText, adminImagePreviewHtml } from './ui.js';
import * as R from './render.js';
import {
  reduceMotion,
  scrollToTop,
  restoreScroll,
  scrollToElement,
  stopScroll,
  startScroll,
  refreshScroll,
  killScrollTriggers,
  revealElements,
  animateModalIn,
  animateToastIn,
  setupHeroScroll,
  runCounters,
} from './motion.js';

let heroController = null;
let cleanups = [];
let lastFocused = null;
let pendingConfirm = null;
let scrollHeaderBound = false;
let tgBackBound = false;

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */
function haptic(kind = 'light') {
  if (!state.prefs.haptics) return;
  const tg = getTelegram();
  try {
    if (kind === 'success' || kind === 'error' || kind === 'warning') {
      tg?.HapticFeedback?.notificationOccurred?.(kind);
    } else if (kind === 'selection') {
      tg?.HapticFeedback?.selectionChanged?.();
    } else {
      tg?.HapticFeedback?.impactOccurred?.(kind === 'medium' ? 'medium' : 'light');
    }
  } catch {
    /* haptics are optional */
  }
}

function modalOpen() {
  return Boolean(document.querySelector('#modal-root .modal'));
}

function syncBackButton() {
  const tg = getTelegram();
  if (!tg?.BackButton || !tgSupports('6.1')) return;
  try {
    const visible = modalOpen() || (state.ready && state.view === 'admin');
    if (visible && typeof tg.BackButton.show === 'function') tg.BackButton.show();
    else if (typeof tg.BackButton.hide === 'function') tg.BackButton.hide();
  } catch {
    /* optional */
  }
}

function wireTelegram() {
  const tg = getTelegram();
  if (!tg?.BackButton || !tg?.onEvent || tgBackBound || !tgSupports('6.1')) return;
  tgBackBound = true;
  try {
    tg.BackButton.hide();
    tg.onEvent('backButtonClicked', () => {
      if (modalOpen()) {
        closeModal();
        return;
      }
      if (state.view === 'admin') navigate('home');
    });
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* Toasts & modals                                                     */
/* ------------------------------------------------------------------ */
function showToast(message, { type = 'info', action = null, actionLabel = '', duration } = {}) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  while (root.children.length >= 3) root.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const actionHtml = action
    ? `<button type="button" class="toast-action" data-action="nav" data-view="${escapeAttr(action)}">${escapeHtml(actionLabel || 'Открыть')}</button>`
    : '';
  el.innerHTML = `<span class="toast-dot" aria-hidden="true"></span><p>${escapeHtml(message)}</p>${actionHtml}`;
  root.appendChild(el);
  if (!reduceMotion) animateToastIn(el);
  const ms = duration ?? (type === 'error' ? 5500 : 3600);
  window.setTimeout(() => {
    el.classList.add('is-leaving');
    window.setTimeout(() => el.remove(), 240);
  }, ms);
}

function openModal(html) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  if (!modalOpen()) lastFocused = document.activeElement;
  root.innerHTML = html;
  const backdrop = root.querySelector('.modal-backdrop');
  const modal = root.querySelector('.modal');
  if (modal) modal.setAttribute('tabindex', '-1');
  stopScroll();
  syncBackButton();
  if (modal) {
    if (!reduceMotion) {
      window.requestAnimationFrame(() => animateModalIn(backdrop, modal));
    }
    window.setTimeout(() => {
      try {
        modal.focus({ preventScroll: true });
      } catch {
        /* ignore */
      }
    }, 30);
  }
}

function closeModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.innerHTML = '';
  pendingConfirm = null;
  startScroll();
  syncBackButton();
  if (lastFocused && document.contains(lastFocused)) {
    try {
      lastFocused.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
  }
  lastFocused = null;
}

function openConfirm({ title, text = '', confirmLabel = 'Подтвердить', danger = false, onConfirm }) {
  pendingConfirm = onConfirm;
  openModal(R.confirmModalHtml({ title, text, confirmLabel, danger }));
}

/* ------------------------------------------------------------------ */
/* Shell / view rendering                                              */
/* ------------------------------------------------------------------ */
function syncNav() {
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    const active = btn.dataset.nav === state.view;
    btn.classList.toggle('is-active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
}

function updateNavBadge() {
  const count = totalCartCount();
  document.querySelectorAll('[data-nav-badge], [data-cart-total]').forEach((badge) => {
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.hidden = count === 0;
  });
}

function renderChrome() {
  const chrome = document.getElementById('chrome');
  if (!chrome) return;
  chrome.innerHTML = R.chromeHtml();
  syncNav();
  updateNavBadge();
}

function cleanupView() {
  cleanups.forEach((fn) => {
    try {
      fn();
    } catch {
      /* ignore */
    }
  });
  cleanups = [];
  if (heroController) {
    try {
      heroController.destroy();
    } catch {
      /* ignore */
    }
    heroController = null;
  }
  killScrollTriggers();
}

function animateHeroIntro(root) {
  if (reduceMotion) return;
  const items = root.querySelectorAll('.hero-kicker, .hero-title, .hero-text, .hero-actions, .hero-chips');
  items.forEach((el, index) => {
    animate(
      el,
      { opacity: [0, 1], y: [16, 0] },
      { duration: 0.6, delay: 0.04 + index * 0.07, ease: [0.22, 1, 0.36, 1] }
    );
  });
}

function animateCards(root = document) {
  if (reduceMotion) return;
  const cards = root.querySelectorAll('.product-grid .product-card');
  cards.forEach((card, index) => {
    animate(
      card,
      { opacity: [0, 1], y: [12, 0] },
      { duration: 0.4, delay: Math.min(index, 8) * 0.03, ease: [0.22, 1, 0.36, 1] }
    );
  });
}

async function initHeroThree() {
  if (reduceMotion) return;
  const canvas = document.getElementById('hero-canvas');
  if (!canvas) return;
  try {
    const mod = await import('./three-scenes.js');
    if (state.view !== 'home' || !document.body.contains(canvas)) return;
    if (heroController) {
      try {
        heroController.destroy();
      } catch {
        /* ignore */
      }
      heroController = null;
    }
    heroController = mod.initHeroScene(canvas);
  } catch (err) {
    console.warn('3D-фон недоступен', err);
  }
}

function setupViewAnimations() {
  const view = document.getElementById('view');
  if (!view) return;
  if (state.view === 'home') {
    cleanups.push(revealElements([...view.querySelectorAll('.reveal')]));
    animateHeroIntro(view);
    initHeroThree();
    const stopHeroScroll = setupHeroScroll();
    if (typeof stopHeroScroll === 'function') cleanups.push(stopHeroScroll);
  }
  if (state.view === 'profile' || state.view === 'admin') runCounters(view);
  refreshScroll();
}

function renderView({ keepScroll = false, initial = false } = {}) {
  if (!state.ready) return;
  const viewEl = document.getElementById('view');
  if (!viewEl) return;
  const previousY = window.scrollY;
  cleanupView();
  let html = '';
  if (state.view === 'home') html = R.homeHtml();
  else if (state.view === 'cart') html = R.cartHtml();
  else if (state.view === 'profile') html = R.profileHtml();
  else if (state.view === 'settings') html = R.settingsHtml();
  else if (state.view === 'admin') html = R.adminHtml();
  viewEl.innerHTML = html;
  syncNav();
  updateNavBadge();
  if (keepScroll) restoreScroll(previousY);
  else if (!initial) scrollToTop(true);
  setupViewAnimations();
  syncBackButton();
}

/* ------------------------------------------------------------------ */
/* Data loading                                                        */
/* ------------------------------------------------------------------ */
function applyBootstrap(bootData, products) {
  state.settings = bootData.settings;
  state.categories = bootData.categories;
  state.me = bootData.me;
  state.products = products;
  sanitizeWithCatalog();
}

async function loadMyOrders({ silent = false } = {}) {
  try {
    state.orders = await api('/api/orders/my');
    state.ordersError = null;
    state.ordersLoaded = true;
    state.ordersStale = false;
  } catch (err) {
    state.ordersError = err.message || 'Не удалось загрузить заказы';
    if (!silent && state.ready) showToast(state.ordersError, { type: 'error' });
  }
}

async function reloadPublicData() {
  const [bootData, products] = await Promise.all([api('/api/bootstrap'), api('/api/products')]);
  applyBootstrap(bootData, products);
  document.title = `${state.settings.brand.name} — ${state.settings.brand.badge || 'Mini App'}`;
  renderChrome();
  syncNav();
}

function bootLoadingHtml() {
  return `<div class="boot-screen">
    <div class="boot-mark">${icon('sparkles')}</div>
    <span class="spinner" aria-hidden="true"></span>
    <p class="boot-note">Загружаем витрину…</p>
  </div>`;
}

function bootErrorHtml(error) {
  const unauthorized = error?.status === 401;
  const title = unauthorized ? 'Откройте магазин через Telegram' : 'Магазин временно недоступен';
  const text = unauthorized
    ? 'Приложение работает внутри Telegram Mini App. Запустите его из чата с ботом.'
    : error?.message || 'Не удалось связаться с сервером.';
  return `<div class="boot-screen">
    <div class="boot-mark error">${icon('alert')}</div>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(text)}</p>
    <button type="button" class="btn btn-primary" data-action="retry-boot">${icon('refresh')}<span>Повторить</span></button>
  </div>`;
}

async function boot() {
  const app = document.getElementById('app');
  if (!app) return;
  state.ready = false;
  app.innerHTML = bootLoadingHtml();
  try {
    const [bootData, products] = await Promise.all([api('/api/bootstrap'), api('/api/products')]);
    applyBootstrap(bootData, products);
    await loadMyOrders({ silent: true });
    state.ready = true;
    state.loadError = null;
    state.view = 'home';
    document.title = `${state.settings.brand.name} — ${state.settings.brand.badge || 'Mini App'}`;
    app.innerHTML = '<div id="chrome"></div><main id="view" class="view" tabindex="-1"></main>';
    renderChrome();
    bindScrollHeader();
    renderView({ initial: true });
    wireTelegram();
  } catch (err) {
    state.ready = false;
    state.loadError = err.message || 'Не удалось загрузить магазин';
    app.innerHTML = bootErrorHtml(err);
  }
}

function bindScrollHeader() {
  if (scrollHeaderBound) return;
  scrollHeaderBound = true;
  const apply = () => {
    const chrome = document.getElementById('chrome');
    if (chrome) chrome.classList.toggle('is-scrolled', window.scrollY > 8);
  };
  window.addEventListener('scroll', apply, { passive: true });
  apply();
}

async function navigate(view) {
  if (!state.ready) return;
  if (view === 'admin' && !state.me?.is_admin) {
    showToast('Админ-панель доступна только администраторам', { type: 'error' });
    haptic('error');
    return;
  }
  if (modalOpen()) closeModal();
  state.view = view;
  renderView();
  if (view === 'profile' && (!state.ordersLoaded || state.ordersStale)) {
    await loadMyOrders();
    if (state.view === 'profile') renderView({ keepScroll: true });
  }
  if (view === 'admin') await loadAdminCurrent();
}

/* ------------------------------------------------------------------ */
/* Catalog filtering                                                   */
/* ------------------------------------------------------------------ */
function renderCatalogResults({ animate: animateFlag = true } = {}) {
  const results = document.getElementById('catalog-results');
  if (!results) return;
  const items = filteredProducts();
  results.innerHTML = R.productGridHtml();
  const count = document.getElementById('result-count');
  if (count) count.textContent = R.resultCountLabel(items.length);
  if (animateFlag) animateCards(results);
  refreshScroll();
}

function syncCategoryTiles() {
  document.querySelectorAll('[data-action="filter-category"]').forEach((tile) => {
    const active = tile.dataset.cat === state.category;
    tile.classList.toggle('is-active', active);
    tile.setAttribute('aria-pressed', String(active));
  });
}

function syncCatalogHeading() {
  const title = document.getElementById('catalog-title');
  if (!title) return;
  if (state.category === 'all') {
    title.textContent = 'Все товары';
  } else {
    const category = state.categories.find((cat) => cat.slug === state.category);
    title.textContent = category ? category.title : 'Все товары';
  }
}

function updateCatalogInPlace({ animate: animateFlag = true } = {}) {
  if (state.category !== 'all' && !state.categories.some((cat) => cat.slug === state.category)) {
    state.category = 'all';
  }
  syncCategoryTiles();
  syncCatalogHeading();
  renderCatalogResults({ animate: animateFlag });
}

function updateRetailPromoUI() {
  if (!document.getElementById('cart-retail')) return;
  const totals = retailTotals();
  const hint = document.getElementById('promo-hint');
  if (hint) {
    let text = 'Промокоды сейчас не активны';
    hint.className = 'field-hint';
    if (totals.promo.active) {
      if (!totals.promo.input) {
        text = `Введите промокод, например ${state.settings.promo.code}`;
      } else if (totals.promo.matched) {
        text = `Промокод применён: скидка ${state.settings.promo.percent}%`;
        hint.className = 'field-hint ok';
      } else {
        text = 'Промокод не найден';
        hint.className = 'field-hint warn';
      }
    }
    hint.textContent = text;
  }
  const discountRow = document.getElementById('retail-discount-row');
  const discountEl = document.getElementById('retail-discount');
  const totalEl = document.getElementById('retail-total');
  if (discountRow && discountEl) {
    discountRow.classList.toggle('hidden', !totals.discount);
    discountEl.textContent = `−${formatPrice(totals.discount)}`;
    const label = discountRow.querySelector('span');
    if (label) label.textContent = `Скидка ${totals.promo.code} (−${totals.promo.percent}%)`;
  }
  if (totalEl) totalEl.textContent = formatPrice(totals.total);
}

function filterAdminProducts(query) {
  const q = String(query || '').trim().toLowerCase();
  let visible = 0;
  const rows = document.querySelectorAll('[data-product-row]');
  rows.forEach((row) => {
    const match = !q || (row.dataset.title || '').includes(q);
    row.hidden = !match;
    if (match) visible += 1;
  });
  const empty = document.getElementById('admin-products-empty');
  if (empty) empty.classList.toggle('hidden', visible > 0 || rows.length === 0);
}

/* ------------------------------------------------------------------ */
/* Favorites / cart live sync                                          */
/* ------------------------------------------------------------------ */
function syncFavButtons(id) {
  const numericId = Number(id);
  const active = isFavorite(numericId);
  document.querySelectorAll(`[data-action="toggle-fav"][data-id="${numericId}"]`).forEach((btn) => {
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.setAttribute('aria-label', active ? 'Убрать из избранного' : 'В избранное');
    const label = btn.querySelector('[data-fav-label]');
    if (label) label.textContent = active ? 'В избранном' : 'В избранное';
  });
}

function syncCartButtons() {
  document.querySelectorAll('[data-action="add-to-cart"][data-cart-btn]').forEach((btn) => {
    const id = Number(btn.dataset.id);
    const product = findProduct(id);
    if (!product) return;
    const qty = productQtyInCarts(id);
    btn.disabled = !product.in_stock;
    btn.classList.toggle('has-items', qty > 0);
    if (!product.in_stock) {
      btn.textContent = 'Нет в наличии';
      return;
    }
    btn.textContent = qty > 0 ? `В корзинах (${qty})` : 'В корзину';
  });
}

/* ------------------------------------------------------------------ */
/* Orders                                                              */
/* ------------------------------------------------------------------ */
function setOrderButtonsBusy(mode, busy) {
  const panel = document.getElementById(mode === 'retail' ? 'cart-retail' : 'cart-wholesale');
  if (!panel) return;
  const submit = panel.querySelector(`[data-action="submit-order"][data-mode="${mode}"]`);
  if (submit) {
    submit.disabled = busy;
    if (busy) submit.textContent = 'Оформляем…';
  }
  const draft = panel.querySelector(`[data-action="manager-draft"][data-mode="${mode}"]`);
  if (draft) draft.disabled = busy;
}

function focusFieldError(mode, field, message) {
  showToast(message, { type: 'error' });
  haptic('error');
  const input = document.getElementById(`${mode}-${field}`);
  if (input) {
    input.focus({ preventScroll: false });
    input.classList.add('input-error');
    window.setTimeout(() => input.classList.remove('input-error'), 1800);
  }
}

async function submitOrder(mode) {
  if (state.busy[mode]) return;
  if (mode !== 'retail' && mode !== 'wholesale') return;
  const form = state.forms[mode];
  const entries = cartEntries(mode);
  if (!entries.length) {
    showToast('Корзина пуста — добавьте товары из каталога', { type: 'error' });
    haptic('error');
    return;
  }
  if (!form.name.trim()) return focusFieldError(mode, 'name', 'Укажите имя');
  if (!form.contact.trim()) return focusFieldError(mode, 'contact', 'Укажите телефон или @username');
  if (form.delivery === 'courier' && !form.address.trim()) {
    return focusFieldError(mode, 'address', 'Укажите адрес доставки');
  }
  if (cartHasUnavailable(mode)) {
    showToast('В корзине есть товар без наличия — уберите его, чтобы оформить заказ', { type: 'error' });
    haptic('error');
    return;
  }
  if (mode === 'wholesale') {
    const totals = wholesaleTotals();
    if (!totals.met) {
      showToast(`Минимальная сумма опта — ${formatPrice(totals.minTotal)}`, { type: 'error' });
      haptic('error');
      return;
    }
  }
  const promo = promoState();
  const payload = {
    mode,
    items: entries.map((entry) => ({ product_id: entry.product.id, qty: entry.qty })),
    customer_name: form.name.trim(),
    contact: form.contact.trim(),
    delivery: form.delivery,
    address: form.delivery === 'courier' ? form.address.trim() : '',
    comment: form.comment.trim(),
    promo_code: mode === 'retail' && promo.matched ? promo.code : '',
  };

  state.busy[mode] = true;
  setOrderButtonsBusy(mode, true);
  try {
    const order = await api('/api/orders', { method: 'POST', body: payload });
    clearCart(mode);
    resetOrderForm(mode);
    state.busy[mode] = false;
    state.orders = [order, ...state.orders.filter((item) => item.id !== order.id)];
    state.ordersLoaded = true;
    state.ordersStale = false;
    updateNavBadge();
    if (state.view === 'cart') renderView({ keepScroll: true });
    haptic('success');
    openModal(
      R.managerModalHtml({
        eyebrow: `Заказ ${order.number}`,
        title: 'Заказ оформлен',
        lead: 'Заказ сохранён и отправлен менеджеру. Скопируйте текст или откройте чат с менеджером, чтобы ускорить подтверждение.',
        text: order.manager_text,
        manager: state.settings.contacts.manager,
      })
    );
    showToast('Заказ оформлен и передан менеджеру', { type: 'success', duration: 4500 });
    loadMyOrders({ silent: true }).then(() => {
      if (state.view === 'profile') renderView({ keepScroll: true });
    });
  } catch (err) {
    state.busy[mode] = false;
    if (state.view === 'cart') renderView({ keepScroll: true });
    haptic('error');
    showToast(err.message || 'Не удалось оформить заказ', { type: 'error', duration: 6500 });
    if (err.status === 400 && /наличи/i.test(err.message || '')) {
      reloadPublicData()
        .then(() => {
          if (state.view === 'cart') renderView({ keepScroll: true });
        })
        .catch(() => {});
    }
  }
}

/* ------------------------------------------------------------------ */
/* Admin                                                               */
/* ------------------------------------------------------------------ */
async function ensureAdminData(tab, { force = false } = {}) {
  const admin = state.admin;
  admin.error = null;
  try {
    if ((tab === 'products' || tab === 'categories') && (force || !admin.loaded.categories)) {
      admin.data.categories = await api('/api/admin/categories');
      admin.loaded.categories = true;
    }
    if (tab === 'products' && (force || !admin.loaded.products)) {
      admin.data.products = await api('/api/admin/products');
      admin.loaded.products = true;
    }
    if (tab === 'overview' && (force || !admin.loaded.overview)) {
      admin.data.overview = await api('/api/admin/overview');
      admin.loaded.overview = true;
    }
    if (tab === 'orders' && (force || !admin.loaded.orders)) {
      const filter = admin.filters.orderMode;
      const query = filter && filter !== 'all' ? `?mode=${encodeURIComponent(filter)}` : '';
      admin.data.orders = await api(`/api/admin/orders${query}`);
      admin.loaded.orders = true;
    }
  } catch (err) {
    admin.error = err.message || 'Не удалось загрузить данные';
  }
}

function refreshAdminContent() {
  const container = document.getElementById('admin-content');
  if (!container) return;
  container.innerHTML = R.adminTabHtml();
  runCounters(container);
}

async function loadAdminCurrent() {
  const tab = state.admin.tab;
  state.admin.error = null;
  if (R.isAdminTabLoaded(tab)) {
    refreshAdminContent();
    return;
  }
  refreshAdminContent();
  await ensureAdminData(tab);
  if (state.view === 'admin' && state.admin.tab === tab) refreshAdminContent();
}

async function switchAdminTab(tab) {
  if (!tab) return;
  const changed = state.admin.tab !== tab;
  state.admin.tab = tab;
  state.admin.error = null;
  document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    const active = btn.dataset.adminTab === tab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  refreshAdminContent();
  if (changed) scrollToElement(document.querySelector('.admin-tabs'), -12);
  if (!R.isAdminTabLoaded(tab)) {
    await ensureAdminData(tab);
    if (state.view === 'admin' && state.admin.tab === tab) refreshAdminContent();
  }
  haptic('selection');
}

async function reloadAdmin(tab = state.admin.tab) {
  state.admin.tab = tab;
  state.admin.loaded = {};
  state.admin.data = { overview: null, products: [], orders: [], categories: [] };
  state.admin.error = null;
  if (state.view !== 'admin') return;
  document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    const active = btn.dataset.adminTab === tab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  refreshAdminContent();
  if (!R.isAdminTabLoaded(tab)) {
    await ensureAdminData(tab);
    if (state.view === 'admin' && state.admin.tab === tab) refreshAdminContent();
  } else {
    runCounters(document.getElementById('admin-content'));
  }
}

async function refreshAllAfterAdminChange(tab = state.admin.tab) {
  try {
    await reloadPublicData();
  } catch (err) {
    showToast(err.message || 'Не удалось обновить витрину', { type: 'error' });
  }
  await reloadAdmin(tab);
}

async function ensureAdminCategories() {
  if (state.admin.loaded.categories) return true;
  try {
    state.admin.data.categories = await api('/api/admin/categories');
    state.admin.loaded.categories = true;
    return true;
  } catch (err) {
    showToast(err.message || 'Не удалось загрузить категории', { type: 'error' });
    return false;
  }
}

function findAdminProduct(id) {
  return (state.admin.data.products || []).find((product) => product.id === Number(id)) || null;
}

function findAdminOrder(id) {
  const numeric = Number(id);
  const data = state.admin.data;
  return (
    (data.orders || []).find((order) => order.id === numeric) ||
    (data.overview?.latest_orders || []).find((order) => order.id === numeric) ||
    null
  );
}

function productPayloadFromAdmin(product, overrides = {}) {
  return {
    title: product.title,
    category_id: product.category_id,
    price: product.price,
    wholesale_price: product.wholesale_price_raw ?? null,
    tagline: product.tagline,
    description: product.description,
    image_url: product.image_url,
    in_stock: product.in_stock,
    popular: product.popular,
    ...overrides,
  };
}

async function openProductForm(product = null) {
  const ok = await ensureAdminCategories();
  if (!ok) return;
  const categories = state.admin.data.categories || [];
  if (!categories.length) {
    showToast('Сначала создайте хотя бы одну категорию', { type: 'error' });
    await switchAdminTab('categories');
    return;
  }
  openModal(R.productFormModalHtml(product));
  haptic('light');
}

function formFieldError(form, name, message) {
  showToast(message, { type: 'error' });
  haptic('error');
  const field = form.elements?.[name];
  if (field && typeof field.focus === 'function') {
    field.focus({ preventScroll: false });
    field.classList.add('input-error');
    window.setTimeout(() => field.classList.remove('input-error'), 1800);
  }
}

function setSubmitBusy(form, busy, busyText = 'Сохраняем…') {
  const submit = form.querySelector('button[type="submit"]');
  if (!submit) return;
  if (busy) {
    submit.dataset.original = submit.innerHTML;
    submit.disabled = true;
    submit.textContent = busyText;
  } else {
    submit.disabled = false;
    if (submit.dataset.original) {
      submit.innerHTML = submit.dataset.original;
      delete submit.dataset.original;
    }
  }
}

async function saveProductForm(form) {
  const fd = new FormData(form);
  const id = Number(form.dataset.productId || 0);
  const title = String(fd.get('title') || '').trim();
  const categoryId = Number(fd.get('category_id') || 0);
  const priceRaw = String(fd.get('price') ?? '').trim();
  const wholesaleRaw = String(fd.get('wholesale_price') ?? '').trim();
  const price = Number(priceRaw);
  const wholesale = wholesaleRaw === '' ? null : Number(wholesaleRaw);
  const popularRaw = Number(fd.get('popular'));
  const popular = Number.isFinite(popularRaw) ? Math.round(popularRaw) : 50;
  const payload = {
    title,
    category_id: categoryId,
    price,
    wholesale_price: wholesale,
    tagline: String(fd.get('tagline') || '').trim(),
    description: String(fd.get('description') || '').trim(),
    image_url: String(fd.get('image_url') || '').trim(),
    in_stock: fd.get('in_stock') === 'on',
    popular: Math.max(0, Math.min(100, popular)),
  };
  if (!title) return formFieldError(form, 'title', 'Укажите название товара');
  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    return formFieldError(form, 'category_id', 'Выберите категорию');
  }
  if (priceRaw === '' || !Number.isInteger(price) || price < 0) {
    return formFieldError(form, 'price', 'Укажите корректную розничную цену');
  }
  if (wholesale !== null && (!Number.isInteger(wholesale) || wholesale < 0)) {
    return formFieldError(form, 'wholesale_price', 'Оптовая цена должна быть целым числом или пустой');
  }
  if (payload.image_url && !/^(https?:\/\/|\/uploads\/)/i.test(payload.image_url)) {
    return formFieldError(form, 'image_url', 'Ссылка должна начинаться с http(s):// или /uploads/');
  }

  setSubmitBusy(form, true);
  try {
    if (id) await api(`/api/admin/products/${id}`, { method: 'PUT', body: payload });
    else await api('/api/admin/products', { method: 'POST', body: payload });
    closeModal();
    showToast(id ? 'Товар обновлён' : 'Товар добавлен', { type: 'success' });
    haptic('success');
    await refreshAllAfterAdminChange('products');
  } catch (err) {
    setSubmitBusy(form, false);
    showToast(err.message || 'Не удалось сохранить товар', { type: 'error', duration: 6000 });
    haptic('error');
  }
}

function updateProductImagePreview(url) {
  const preview = document.getElementById('product-image-preview');
  if (!preview) return;
  preview.innerHTML = adminImagePreviewHtml((url || '').trim());
}

async function uploadProductImage(file) {
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    showToast('Файл больше 5 МБ', { type: 'error' });
    haptic('error');
    return;
  }
  const button = document.querySelector('[data-action="trigger-upload"]');
  let original = '';
  if (button) {
    original = button.innerHTML;
    button.disabled = true;
    button.textContent = 'Загружаем…';
  }
  try {
    const data = new FormData();
    data.append('file', file);
    const result = await api('/api/admin/upload', { method: 'POST', form: data });
    const urlInput = document.getElementById('product-image-url');
    if (urlInput) urlInput.value = result.url || '';
    updateProductImagePreview(result.url || '');
    showToast('Изображение загружено', { type: 'success' });
    haptic('success');
  } catch (err) {
    showToast(err.message || 'Не удалось загрузить изображение', { type: 'error' });
    haptic('error');
  } finally {
    if (button) {
      button.disabled = false;
      button.innerHTML = original;
    }
  }
}

async function toggleProductStock(product) {
  try {
    await api(`/api/admin/products/${product.id}`, {
      method: 'PUT',
      body: productPayloadFromAdmin(product, { in_stock: !product.in_stock }),
    });
    showToast(product.in_stock ? 'Товар снят с наличия' : 'Товар снова в наличии', {
      type: 'success',
    });
    haptic('success');
    await refreshAllAfterAdminChange('products');
  } catch (err) {
    showToast(err.message || 'Не удалось изменить наличие', { type: 'error' });
    haptic('error');
  }
}

async function duplicateProduct(product) {
  try {
    await api(`/api/admin/products/${product.id}/duplicate`, { method: 'POST' });
    showToast('Товар продублирован', { type: 'success' });
    haptic('success');
    await refreshAllAfterAdminChange('products');
  } catch (err) {
    showToast(err.message || 'Не удалось дублировать товар', { type: 'error' });
    haptic('error');
  }
}

async function deleteProduct(product) {
  try {
    await api(`/api/admin/products/${product.id}`, { method: 'DELETE' });
    showToast('Товар удалён', { type: 'success' });
    haptic('success');
    await refreshAllAfterAdminChange('products');
  } catch (err) {
    showToast(err.message || 'Не удалось удалить товар', { type: 'error' });
    haptic('error');
  }
}

function openCategoryForm(category = null) {
  openModal(R.categoryFormModalHtml(category));
  haptic('light');
}

async function saveCategoryForm(form) {
  const fd = new FormData(form);
  const id = Number(form.dataset.categoryId || 0);
  const title = String(fd.get('title') || '').trim();
  const slug = String(fd.get('slug') || '').trim().toLowerCase();
  const icon = String(fd.get('icon') || 'box').trim() || 'box';
  const sortRaw = Number(fd.get('sort_order'));
  const sortOrder = Number.isFinite(sortRaw) ? Math.max(0, Math.round(sortRaw)) : 0;
  const payload = {
    title,
    slug,
    icon,
    sort_order: sortOrder,
    is_active: fd.get('is_active') === 'on',
  };
  if (!title) return formFieldError(form, 'title', 'Укажите название категории');
  if (slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return formFieldError(form, 'slug', 'Slug: только строчная латиница, цифры и дефис');
  }
  setSubmitBusy(form, true);
  try {
    if (id) await api(`/api/admin/categories/${id}`, { method: 'PUT', body: payload });
    else await api('/api/admin/categories', { method: 'POST', body: payload });
    closeModal();
    showToast(id ? 'Категория обновлена' : 'Категория добавлена', { type: 'success' });
    haptic('success');
    await refreshAllAfterAdminChange('categories');
  } catch (err) {
    setSubmitBusy(form, false);
    showToast(err.message || 'Не удалось сохранить категорию', { type: 'error' });
    haptic('error');
  }
}

async function deleteCategory(category) {
  try {
    await api(`/api/admin/categories/${category.id}`, { method: 'DELETE' });
    showToast('Категория удалена', { type: 'success' });
    haptic('success');
    await refreshAllAfterAdminChange('categories');
  } catch (err) {
    showToast(err.message || 'Не удалось удалить категорию', { type: 'error' });
    haptic('error');
  }
}

function replaceAdminOrder(updated) {
  const data = state.admin.data;
  data.orders = (data.orders || []).map((order) => (order.id === updated.id ? updated : order));
  if (data.overview?.latest_orders) {
    data.overview.latest_orders = data.overview.latest_orders.map((order) =>
      order.id === updated.id ? updated : order
    );
  }
}

async function changeOrderStatus(id, status) {
  try {
    const updated = await api(`/api/admin/orders/${id}/status`, {
      method: 'PATCH',
      body: { status },
    });
    replaceAdminOrder(updated);
    state.admin.loaded.overview = false;
    state.admin.data.overview = null;
    state.ordersStale = true;
    showToast('Статус заказа обновлён', { type: 'success' });
    haptic('success');
  } catch (err) {
    showToast(err.message || 'Не удалось изменить статус заказа', { type: 'error' });
    haptic('error');
  }
  refreshAdminContent();
}

async function filterAdminOrders(mode) {
  state.admin.filters.orderMode = mode || 'all';
  state.admin.loaded.orders = false;
  state.admin.error = null;
  refreshAdminContent();
  await ensureAdminData('orders');
  if (state.view === 'admin' && state.admin.tab === 'orders') refreshAdminContent();
  haptic('selection');
}

async function saveAdminSettings(form) {
  const fd = new FormData(form);
  const text = (name) => String(fd.get(name) || '').trim();
  const payload = {
    brand: {
      name: text('brand_name'),
      badge: text('brand_badge') || 'MINI APP',
      logo_text: text('brand_logo_text').toUpperCase(),
      tagline: text('brand_tagline'),
      hero_title: text('brand_hero_title'),
      hero_text: text('brand_hero_text'),
    },
    contacts: {
      manager: text('contacts_manager'),
      channel: text('contacts_channel'),
      support: text('contacts_support'),
      bot: text('contacts_bot'),
    },
    promo: {
      active: fd.get('promo_active') === 'on',
      code: text('promo_code').toUpperCase(),
      percent: Math.round(Number(fd.get('promo_percent'))),
    },
    wholesale: {
      min_total: Math.round(Number(fd.get('wholesale_min_total'))),
      fallback_percent: Math.round(Number(fd.get('wholesale_fallback_percent'))),
    },
  };
  if (!payload.brand.name) return formFieldError(form, 'brand_name', 'Укажите название магазина');
  if (!payload.brand.logo_text || payload.brand.logo_text.length > 4) {
    return formFieldError(form, 'brand_logo_text', 'Знак бренда: от 1 до 4 символов');
  }
  if (!payload.brand.hero_title) {
    return formFieldError(form, 'brand_hero_title', 'Укажите заголовок на главной');
  }
  if (payload.promo.active && payload.promo.code.length < 3) {
    return formFieldError(form, 'promo_code', 'Активный промокод должен быть не короче 3 символов');
  }
  if (!Number.isInteger(payload.promo.percent) || payload.promo.percent < 1 || payload.promo.percent > 90) {
    return formFieldError(form, 'promo_percent', 'Скидка по промокоду: от 1 до 90%');
  }
  if (!Number.isFinite(payload.wholesale.min_total) || payload.wholesale.min_total < 0) {
    return formFieldError(form, 'wholesale_min_total', 'Минимальная сумма опта не может быть отрицательной');
  }
  if (
    !Number.isFinite(payload.wholesale.fallback_percent) ||
    payload.wholesale.fallback_percent < 1 ||
    payload.wholesale.fallback_percent > 100
  ) {
    return formFieldError(form, 'wholesale_fallback_percent', 'Автоопт: от 1 до 100% от розницы');
  }

  setSubmitBusy(form, true, 'Сохраняем настройки…');
  try {
    const saved = await api('/api/admin/settings', { method: 'PUT', body: payload });
    state.settings = saved;
    showToast('Настройки сохранены', { type: 'success' });
    haptic('success');
    await refreshAllAfterAdminChange('settings');
  } catch (err) {
    setSubmitBusy(form, false);
    showToast(err.message || 'Не удалось сохранить настройки', { type: 'error', duration: 6000 });
    haptic('error');
  }
}

async function exportData() {
  try {
    const blob = await apiDownload('/api/admin/export');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'shop-template-export.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Экспорт готов', { type: 'success' });
    haptic('success');
  } catch (err) {
    showToast(err.message || 'Не удалось экспортировать данные', { type: 'error' });
    haptic('error');
  }
}

async function resetDemoData() {
  try {
    await api('/api/admin/reset-demo', { method: 'POST' });
    showToast('Демо-данные восстановлены', { type: 'success' });
    haptic('success');
    await refreshAllAfterAdminChange(state.admin.tab);
  } catch (err) {
    showToast(err.message || 'Не удалось сбросить данные', { type: 'error' });
    haptic('error');
  }
}

/* ------------------------------------------------------------------ */
/* Click handling                                                      */
/* ------------------------------------------------------------------ */
async function handleClick(event) {
  const tgLink = event.target.closest('a[data-tg-link]');
  if (tgLink) {
    const tg = getTelegram();
    const href = tgLink.getAttribute('href') || '';
    if (tg && href.startsWith('https://t.me/') && typeof tg.openTelegramLink === 'function') {
      event.preventDefault();
      try {
        tg.openTelegramLink(href);
      } catch {
        window.open(href, '_blank', 'noopener');
      }
      return;
    }
  }

  const el = event.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;

  if (action === 'close-modal-backdrop') {
    if (event.target === el) closeModal();
    return;
  }
  if (el.tagName === 'SELECT') return;
  if (el.disabled) return;

  switch (action) {
    case 'nav': {
      event.preventDefault();
      await navigate(el.dataset.view || 'home');
      haptic('selection');
      return;
    }
    case 'retry-boot': {
      boot();
      return;
    }
    case 'close-modal': {
      closeModal();
      return;
    }
    case 'confirm-cancel': {
      closeModal();
      return;
    }
    case 'confirm-ok': {
      const callback = pendingConfirm;
      closeModal();
      if (typeof callback === 'function') {
        try {
          await callback();
        } catch (err) {
          showToast(err.message || 'Не удалось выполнить действие', { type: 'error' });
        }
      }
      return;
    }
    case 'scroll-catalog': {
      scrollToElement(document.getElementById('catalog'));
      haptic('selection');
      return;
    }
    case 'scroll-to': {
      const target = document.querySelector(el.dataset.target || '');
      scrollToElement(target);
      haptic('selection');
      return;
    }
    case 'filter-category': {
      state.category = el.dataset.cat || 'all';
      updateCatalogInPlace();
      haptic('selection');
      scrollToElement(document.getElementById('catalog'));
      return;
    }
    case 'reset-category': {
      state.category = 'all';
      updateCatalogInPlace();
      haptic('selection');
      scrollToElement(document.getElementById('catalog'));
      return;
    }
    case 'reset-filters': {
      state.search = '';
      state.category = 'all';
      const searchInput = document.getElementById('catalog-search');
      if (searchInput) searchInput.value = '';
      updateCatalogInPlace();
      haptic('selection');
      return;
    }
    case 'open-product': {
      const product = findProduct(el.dataset.id);
      if (!product) return;
      openModal(R.productModalHtml(product));
      haptic('light');
      return;
    }
    case 'toggle-fav': {
      const id = Number(el.dataset.id);
      const product = findProduct(id);
      if (!product) return;
      const added = toggleFavorite(id);
      syncFavButtons(id);
      if (state.view === 'profile') renderView({ keepScroll: true });
      haptic('light');
      showToast(added ? 'Добавлено в избранное' : 'Удалено из избранного', { duration: 2000 });
      return;
    }
    case 'add-to-cart': {
      const product = findProduct(el.dataset.id);
      if (!product) return;
      if (!product.in_stock) {
        showToast('Товара нет в наличии', { type: 'error' });
        haptic('error');
        return;
      }
      openModal(R.chooseCartModalHtml(product));
      haptic('light');
      return;
    }
    case 'choose-cart': {
      const product = findProduct(el.dataset.id);
      const mode = el.dataset.mode;
      if (!product || (mode !== 'retail' && mode !== 'wholesale')) return;
      if (!product.in_stock) {
        showToast('Товара нет в наличии', { type: 'error' });
        haptic('error');
        return;
      }
      addToCart(product.id, mode, 1);
      closeModal();
      updateNavBadge();
      syncCartButtons();
      haptic('success');
      showToast(
        `${product.title} → ${mode === 'retail' ? 'в розничную корзину' : 'в оптовую корзину'}`,
        { action: 'cart', actionLabel: 'Корзины' }
      );
      return;
    }
    case 'set-delivery': {
      const mode = el.dataset.mode;
      if ((mode === 'retail' || mode === 'wholesale') && state.forms[mode]) {
        state.forms[mode].delivery = el.dataset.delivery === 'courier' ? 'courier' : 'pickup';
        haptic('selection');
        renderView({ keepScroll: true });
      }
      return;
    }
    case 'qty': {
      const mode = el.dataset.mode;
      const id = Number(el.dataset.id);
      const delta = Number(el.dataset.delta);
      if ((mode !== 'retail' && mode !== 'wholesale') || !Number.isFinite(delta)) return;
      const current = Number(state.carts[mode]?.[String(id)] || 0);
      const next = current + delta;
      if (next < 1 || next > 999) return;
      setCartQty(id, mode, next);
      updateNavBadge();
      haptic('selection');
      renderView({ keepScroll: true });
      return;
    }
    case 'remove-from-cart': {
      const mode = el.dataset.mode;
      if (mode !== 'retail' && mode !== 'wholesale') return;
      removeFromCart(Number(el.dataset.id), mode);
      updateNavBadge();
      haptic('selection');
      renderView({ keepScroll: true });
      return;
    }
    case 'clear-cart': {
      const mode = el.dataset.mode;
      if (mode !== 'retail' && mode !== 'wholesale') return;
      openConfirm({
        title: 'Очистить корзину?',
        text:
          mode === 'retail'
            ? 'Все товары из розничной корзины будут удалены.'
            : 'Все товары из оптовой корзины будут удалены.',
        confirmLabel: 'Очистить',
        danger: true,
        onConfirm: () => {
          clearCart(mode);
          updateNavBadge();
          if (state.view === 'cart') renderView({ keepScroll: true });
          showToast('Корзина очищена');
          haptic('success');
        },
      });
      return;
    }
    case 'manager-draft': {
      const mode = el.dataset.mode || 'general';
      const brandName = state.settings.brand.name;
      const text =
        mode === 'general'
          ? `Здравствуйте! Подскажите по ассортименту «${brandName}».`
          : buildDraftText(mode);
      openModal(
        R.managerModalHtml({
          eyebrow: 'Связь с менеджером',
          title: mode === 'general' ? 'Написать менеджеру' : 'Черновик заказа',
          lead: 'Проверьте текст и отправьте его менеджеру в Telegram — он подтвердит наличие, доставку и оплату.',
          text,
          manager: state.settings.contacts.manager,
        })
      );
      haptic('light');
      return;
    }
    case 'submit-order': {
      await submitOrder(el.dataset.mode);
      return;
    }
    case 'profile-tab': {
      state.profileTab = el.dataset.tab === 'favorites' ? 'favorites' : 'orders';
      haptic('selection');
      renderView({ keepScroll: true });
      return;
    }
    case 'reload-orders': {
      await loadMyOrders();
      if (state.view === 'profile') renderView({ keepScroll: true });
      return;
    }
    case 'show-order-text': {
      const order = state.orders.find((item) => item.id === Number(el.dataset.orderId));
      if (!order) return;
      openModal(
        R.managerModalHtml({
          eyebrow: `Заказ ${order.number}`,
          title: 'Текст заказа',
          lead: 'Скопируйте текст или отправьте его менеджеру в Telegram.',
          text: order.manager_text,
          manager: state.settings.contacts.manager,
        })
      );
      haptic('light');
      return;
    }
    case 'copy-order-text': {
      let text = '';
      if (el.dataset.target) {
        const source = document.querySelector(el.dataset.target);
        text = source?.value || source?.textContent || '';
      } else if (el.dataset.orderId) {
        const order = el.dataset.adminOrder
          ? findAdminOrder(el.dataset.orderId)
          : state.orders.find((item) => item.id === Number(el.dataset.orderId));
        text = order?.manager_text || '';
      }
      const ok = await copyText(text);
      if (ok) {
        showToast('Текст скопирован', { type: 'success' });
        haptic('success');
      } else {
        showToast('Не удалось скопировать — выделите текст вручную', { type: 'error' });
        haptic('error');
      }
      return;
    }
    case 'open-admin': {
      await navigate('admin');
      haptic('light');
      return;
    }
    case 'admin-tab': {
      await switchAdminTab(el.dataset.tab);
      return;
    }
    case 'admin-retry': {
      state.admin.error = null;
      await loadAdminCurrent();
      return;
    }
    case 'admin-new-product': {
      await openProductForm(null);
      return;
    }
    case 'admin-edit-product': {
      const product = findAdminProduct(el.dataset.id);
      if (product) await openProductForm(product);
      return;
    }
    case 'admin-toggle-stock': {
      const product = findAdminProduct(el.dataset.id);
      if (product) await toggleProductStock(product);
      return;
    }
    case 'admin-duplicate-product': {
      const product = findAdminProduct(el.dataset.id);
      if (product) await duplicateProduct(product);
      return;
    }
    case 'admin-delete-product': {
      const product = findAdminProduct(el.dataset.id);
      if (!product) return;
      openConfirm({
        title: 'Удалить товар?',
        text: `«${product.title}» исчезнет из каталога. Уже оформленные заказы сохранятся.`,
        confirmLabel: 'Удалить',
        danger: true,
        onConfirm: () => deleteProduct(product),
      });
      return;
    }
    case 'admin-order-filter': {
      await filterAdminOrders(el.dataset.mode);
      return;
    }
    case 'admin-new-category': {
      openCategoryForm(null);
      return;
    }
    case 'admin-edit-category': {
      const category = (state.admin.data.categories || []).find(
        (item) => item.id === Number(el.dataset.id)
      );
      if (category) openCategoryForm(category);
      return;
    }
    case 'admin-delete-category': {
      const category = (state.admin.data.categories || []).find(
        (item) => item.id === Number(el.dataset.id)
      );
      if (!category) return;
      if (category.product_count > 0) {
        const count = category.product_count;
        showToast(
          `В категории «${category.title}» ещё ${count} ${plural(count, 'товар', 'товара', 'товаров')} — сначала перенесите или удалите их`,
          { type: 'error', duration: 5500 }
        );
        haptic('error');
        return;
      }
      openConfirm({
        title: 'Удалить категорию?',
        text: `Категория «${category.title}» будет удалена из витрины.`,
        confirmLabel: 'Удалить',
        danger: true,
        onConfirm: () => deleteCategory(category),
      });
      return;
    }
    case 'trigger-upload': {
      document.getElementById('product-image-file')?.click();
      return;
    }
    case 'admin-export': {
      await exportData();
      return;
    }
    case 'admin-reset-demo': {
      openConfirm({
        title: 'Сбросить к демо-данным?',
        text: 'Каталог, категории и настройки вернутся к белым заглушкам шаблона. Заказы останутся на сервере.',
        confirmLabel: 'Сбросить',
        danger: true,
        onConfirm: resetDemoData,
      });
      return;
    }
    default:
      return;
  }
}

/* ------------------------------------------------------------------ */
/* Input / change / submit / keyboard                                  */
/* ------------------------------------------------------------------ */
function handleInput(event) {
  const target = event.target;
  if (!target) return;

  if (target.id === 'catalog-search') {
    state.search = target.value;
    renderCatalogResults({ animate: false });
    return;
  }
  if (target.id === 'admin-product-search') {
    state.admin.filters.productSearch = target.value;
    filterAdminProducts(target.value);
    return;
  }
  if (target.dataset?.form && target.dataset?.field) {
    const mode = target.dataset.form;
    const field = target.dataset.field;
    if (state.forms[mode] && Object.prototype.hasOwnProperty.call(state.forms[mode], field)) {
      state.forms[mode][field] = target.value;
      if (mode === 'retail' && field === 'promo') updateRetailPromoUI();
    }
    return;
  }
  if (target.id === 'product-popular') {
    const output = document.getElementById('product-popular-out');
    if (output) output.textContent = target.value;
    return;
  }
  if (target.id === 'product-image-url') {
    updateProductImagePreview(target.value);
  }
}

async function handleChange(event) {
  const target = event.target;
  if (!target) return;

  if (target.id === 'pref-haptics') {
    state.prefs.haptics = Boolean(target.checked);
    persistPrefs();
    if (state.prefs.haptics) haptic('light');
    return;
  }
  if (target.id === 'catalog-sort') {
    state.sort = target.value;
    haptic('selection');
    renderCatalogResults();
    return;
  }
  if (target.dataset?.action === 'admin-order-status') {
    await changeOrderStatus(Number(target.dataset.id), target.value);
    return;
  }
  if (target.id === 'product-image-file') {
    const file = target.files?.[0];
    if (file) await uploadProductImage(file);
    target.value = '';
  }
}

async function handleSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.id === 'product-form') {
    event.preventDefault();
    await saveProductForm(form);
    return;
  }
  if (form.id === 'category-form') {
    event.preventDefault();
    await saveCategoryForm(form);
    return;
  }
  if (form.id === 'admin-settings-form') {
    event.preventDefault();
    await saveAdminSettings(form);
  }
}

function focusableIn(root) {
  return [...root.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )].filter((node) => node.offsetParent !== null);
}

function handleKeydown(event) {
  if (!modalOpen()) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    closeModal();
    return;
  }
  if (event.key === 'Tab') {
    const modal = document.querySelector('#modal-root .modal');
    if (!modal) return;
    const focusable = focusableIn(modal);
    if (!focusable.length) {
      event.preventDefault();
      modal.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!modal.contains(document.activeElement)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }
    if (event.shiftKey) {
      if (document.activeElement === first || document.activeElement === modal) {
        event.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
}

/* ------------------------------------------------------------------ */
/* Boot & listeners                                                    */
/* ------------------------------------------------------------------ */
function isTelegramWebView() {
  try {
    return (
      /tgWebAppData=|tgWebAppPlatform=/.test(window.location.hash) ||
      /tgWebAppData=|tgWebAppPlatform=/.test(window.location.search) ||
      Boolean(window.TelegramWebviewProxy)
    );
  } catch {
    return false;
  }
}

function loadTelegramSdk() {
  if (window.Telegram?.WebApp) return Promise.resolve();
  const timeoutMs = isTelegramWebView() ? 8000 : 2000;
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    try {
      const script = document.createElement('script');
      script.src = 'https://telegram.org/js/telegram-web-app.js';
      script.async = true;
      script.onload = finish;
      script.onerror = finish;
      document.head.appendChild(script);
    } catch {
      finish();
      return;
    }
    window.setTimeout(finish, timeoutMs);
  });
}

loadPersisted();

document.addEventListener('click', (event) => {
  handleClick(event).catch((err) => {
    console.error(err);
    showToast('Что-то пошло не так. Попробуйте ещё раз.', { type: 'error' });
  });
});
document.addEventListener('input', handleInput);
document.addEventListener('change', (event) => {
  handleChange(event).catch((err) => {
    console.error(err);
    showToast(err.message || 'Не удалось выполнить действие', { type: 'error' });
  });
});
document.addEventListener('submit', (event) => {
  handleSubmit(event).catch((err) => {
    console.error(err);
    showToast(err.message || 'Не удалось сохранить данные', { type: 'error' });
  });
});
document.addEventListener('keydown', handleKeydown);
document.addEventListener(
  'error',
  (event) => {
    const target = event.target;
    if (target && target.tagName === 'IMG' && target.classList.contains('media-img')) {
      target.style.display = 'none';
    }
  },
  true
);

loadTelegramSdk().then(() => {
  initTelegram();
  boot();
});
