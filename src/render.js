import {
  state,
  cartEntries,
  cartCount,
  totalCartCount,
  productQtyInCarts,
  retailTotals,
  wholesaleTotals,
  isFavorite,
  formatPrice,
  plural,
  ORDER_STATUS_LABELS,
  ORDER_MODE_LABELS,
  DELIVERY_LABELS,
  filteredProducts,
  productsInCategory,
  cartHasUnavailable,
} from './store.js';
import { icon } from './icons.js';
import {
  escapeHtml as e,
  escapeAttr as a,
  mediaHtml,
  formatDateTime,
  initials,
  adminImagePreviewHtml,
} from './ui.js';

/* ------------------------------------------------------------------ */
/* Chrome (header + navigation)                                        */
/* ------------------------------------------------------------------ */
export function chromeHtml() {
  const brand = state.settings?.brand || {
    name: 'YOUR SHOP',
    badge: 'MINI APP',
    logo_text: 'Y',
    tagline: '',
  };
  const total = totalCartCount();
  const items = [
    { view: 'home', label: 'Главная', icon: 'home' },
    { view: 'cart', label: 'Корзина', icon: 'cart' },
    { view: 'profile', label: 'Профиль', icon: 'user' },
    { view: 'settings', label: 'Настройки', icon: 'settings' },
  ];
  return `<div class="chrome-inner">
    <header class="topbar">
      <button type="button" class="brand" data-action="nav" data-view="home" aria-label="${a(brand.name)} — на главную">
        <span class="brand-mark" aria-hidden="true">${e(brand.logo_text || 'Y')}</span>
        <span class="brand-text">
          <span class="brand-name">${e(brand.name)}</span>
          <span class="brand-tag">${e(brand.tagline || 'Витрина в Telegram')}</span>
        </span>
      </button>
      <div class="topbar-actions">
        <span class="badge">${e(brand.badge || 'MINI APP')}</span>
        ${state.me?.is_admin
          ? `<button type="button" class="chip-btn" data-action="open-admin">${icon('shield')}<span>Админ</span></button>`
          : ''}
      </div>
    </header>
    <nav class="main-nav" aria-label="Основная навигация">
      ${items
        .map(
          (item) => `<button type="button" class="nav-btn" data-action="nav" data-view="${item.view}" data-nav="${item.view}" aria-label="${a(item.label)}">
            <span class="nav-ico">${icon(item.icon)}${
              item.view === 'cart'
                ? `<span class="nav-badge" data-nav-badge ${total ? '' : 'hidden'}>${total > 99 ? '99+' : total}</span>`
                : ''
            }</span>
            <span class="nav-label">${e(item.label)}</span>
          </button>`
        )
        .join('')}
    </nav>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Home                                                                */
/* ------------------------------------------------------------------ */
export function resultCountLabel(count) {
  return `${count} ${plural(count, 'товар', 'товара', 'товаров')}`;
}

export function homeHtml() {
  const { brand, promo, wholesale } = state.settings;
  const activeCategory =
    state.category === 'all'
      ? null
      : state.categories.find((cat) => cat.slug === state.category) || null;
  const categoryTitle = activeCategory ? activeCategory.title : 'Все товары';
  const tiles = [
    { slug: 'all', title: 'Все товары', icon: 'grid', count: state.products.length },
    ...state.categories.map((cat) => ({
      slug: cat.slug,
      title: cat.title,
      icon: cat.icon,
      count: productsInCategory(cat.id),
    })),
  ];
  const total = totalCartCount();
  const sortOptions = [
    ['popular', 'По популярности'],
    ['price-asc', 'Сначала дешевле'],
    ['price-desc', 'Сначала дороже'],
    ['wholesale-asc', 'Опт: дешевле'],
  ];

  return `<section class="view-enter home-view">
    <section class="hero" aria-labelledby="hero-title">
      <canvas class="hero-canvas" id="hero-canvas" aria-hidden="true"></canvas>
      <div class="hero-orbs" aria-hidden="true"><span></span><span></span><span></span></div>
      <div class="hero-content">
        <p class="hero-kicker"><span class="pulse-dot" aria-hidden="true"></span>${e(brand.name)} <span class="sep">/</span> ${e(brand.badge || 'MINI APP')}</p>
        <h1 class="hero-title" id="hero-title">${e(brand.hero_title || brand.name)}</h1>
        <p class="hero-text">${e(brand.hero_text || '')}</p>
        <div class="hero-actions">
          <button type="button" class="btn btn-primary btn-lg" data-action="scroll-catalog">${icon('arrowDown')}<span>В каталог</span></button>
          <button type="button" class="btn btn-ghost btn-lg" data-action="nav" data-view="cart">${icon('cart')}<span>Корзины</span><span class="btn-count" data-cart-total ${total ? '' : 'hidden'}>${total}</span></button>
        </div>
        <ul class="hero-chips" aria-label="Условия магазина">
          <li>${icon('check')}<span>Розница без минималки</span></li>
          <li>${icon('check')}<span>Опт от ${formatPrice(wholesale.min_total)}</span></li>
          ${promo.active && promo.code ? `<li>${icon('tag')}<span>Промокод ${e(promo.code)}: −${promo.percent}%</span></li>` : ''}
        </ul>
      </div>
    </section>

    <section class="section reveal" aria-labelledby="categories-title">
      <div class="section-head">
        <div><p class="eyebrow">Навигация</p><h2 id="categories-title">Категории</h2></div>
        <button type="button" class="link-btn" data-action="reset-category">Все товары ${icon('arrowRight')}</button>
      </div>
      <div class="category-grid">
        ${tiles
          .map(
            (tile) => `<button type="button" class="category-tile ${state.category === tile.slug ? 'is-active' : ''}" data-action="filter-category" data-cat="${a(tile.slug)}" aria-pressed="${state.category === tile.slug}">
              <span class="cat-icon">${icon(tile.icon)}</span>
              <span class="cat-title">${e(tile.title)}</span>
              <span class="cat-count">${tile.count} ${plural(tile.count, 'товар', 'товара', 'товаров')}</span>
            </button>`
          )
          .join('')}
      </div>
    </section>

    <section class="section catalog reveal" id="catalog" aria-labelledby="catalog-title">
      <div class="section-head">
        <div><p class="eyebrow">Витрина</p><h2 id="catalog-title">${e(categoryTitle)}</h2></div>
        <span class="result-count" id="result-count">${resultCountLabel(filteredProducts().length)}</span>
      </div>
      <div class="catalog-tools">
        <label class="search-box" for="catalog-search">
          ${icon('search')}
          <input type="search" id="catalog-search" placeholder="Поиск по названию и описанию" value="${a(state.search)}" autocomplete="off" aria-label="Поиск товаров" />
        </label>
        <label class="sort-box" for="catalog-sort">
          <span class="sr-only">Сортировка</span>
          <select id="catalog-sort" aria-label="Сортировка товаров">
            ${sortOptions
              .map(
                ([value, label]) =>
                  `<option value="${value}" ${state.sort === value ? 'selected' : ''}>${label}</option>`
              )
              .join('')}
          </select>
        </label>
      </div>
      <div id="catalog-results">${productGridHtml()}</div>
    </section>
  </section>`;
}

export function productGridHtml() {
  const products = filteredProducts();
  if (!products.length) {
    if (!state.products.length) {
      return `<div class="empty-state">
        <span class="empty-icon">${icon('box')}</span>
        <h3>В каталоге пока нет товаров</h3>
        <p>Добавьте товары в админ-панели — они сразу появятся на витрине.</p>
      </div>`;
    }
    return `<div class="empty-state">
      <span class="empty-icon">${icon('search')}</span>
      <h3>Ничего не найдено</h3>
      <p>Попробуйте изменить запрос или выбрать другую категорию.</p>
      <button type="button" class="btn btn-primary" data-action="reset-filters">${icon('refresh')}<span>Сбросить фильтры</span></button>
    </div>`;
  }
  return `<div class="product-grid" id="product-grid">${products.map(productCardHtml).join('')}</div>`;
}

export function productCardHtml(product) {
  const fav = isFavorite(product.id);
  const qty = productQtyInCarts(product.id);
  const label = !product.in_stock
    ? 'Нет в наличии'
    : qty > 0
      ? `В корзинах (${qty})`
      : 'В корзину';
  return `<article class="product-card" data-product-id="${product.id}">
    <div class="product-media">
      ${mediaHtml(product)}
      <button type="button" class="fav-btn ${fav ? 'is-active' : ''}" data-action="toggle-fav" data-id="${product.id}" aria-label="${fav ? 'Убрать из избранного' : 'В избранное'}" aria-pressed="${fav}">${icon('heart')}</button>
      ${!product.in_stock ? '<span class="stock-badge out">Нет в наличии</span>' : product.popular >= 90 ? '<span class="stock-badge hit">Хит</span>' : ''}
    </div>
    <div class="product-body">
      <p class="product-cat">${e(product.category_title || '')}</p>
      <h3 class="product-name"><button type="button" class="text-btn" data-action="open-product" data-id="${product.id}">${e(product.title)}</button></h3>
      <p class="product-tagline">${e(product.tagline || product.category_title || '')}</p>
      <div class="product-prices">
        <span class="price-retail">${formatPrice(product.price)}</span>
        <span class="price-wholesale">Опт ${formatPrice(product.wholesale_price)}</span>
      </div>
      <button type="button" class="btn btn-card ${qty > 0 ? 'has-items' : ''}" data-action="add-to-cart" data-id="${product.id}" data-cart-btn="1" ${!product.in_stock ? 'disabled' : ''}>${label}</button>
    </div>
  </article>`;
}

/* ------------------------------------------------------------------ */
/* Product modal & choose-cart modal                                   */
/* ------------------------------------------------------------------ */
export function productModalHtml(product) {
  const fav = isFavorite(product.id);
  const qty = productQtyInCarts(product.id);
  const { promo, wholesale } = state.settings;
  const description = product.description || product.tagline || 'Описание пока не заполнено.';
  const addLabel = !product.in_stock
    ? 'Нет в наличии'
    : qty > 0
      ? `Добавить ещё · в корзинах ${qty}`
      : 'В корзину';
  return `<div class="modal-backdrop" data-action="close-modal-backdrop">
    <section class="modal product-modal" role="dialog" aria-modal="true" aria-labelledby="product-modal-title">
      <button type="button" class="modal-close" data-action="close-modal" aria-label="Закрыть">${icon('close')}</button>
      <div class="modal-media">${mediaHtml(product)}</div>
      <div class="modal-body">
        <p class="eyebrow">${e(product.category_title || 'Товар')}</p>
        <h2 id="product-modal-title">${e(product.title)}</h2>
        ${product.tagline ? `<p class="modal-tagline">${e(product.tagline)}</p>` : ''}
        <p class="modal-desc">${e(description)}</p>
        <div class="price-pair">
          <div class="price-box">
            <span>Розница</span>
            <strong>${formatPrice(product.price)}</strong>
            <small>Без минимальной суммы</small>
          </div>
          <div class="price-box accent">
            <span>Опт</span>
            <strong>${formatPrice(product.wholesale_price)}</strong>
            <small>От ${formatPrice(wholesale.min_total)}${product.wholesale_is_fallback ? ' · расчётная цена' : ''}</small>
          </div>
        </div>
        ${promo.active && promo.code ? `<p class="modal-note">${icon('tag')}<span>Промокод ${e(promo.code)} даёт −${promo.percent}% на розничный заказ.</span></p>` : ''}
        ${!product.in_stock ? `<p class="notice warn">Товара сейчас нет в наличии. Уточните поступление у менеджера.</p>` : ''}
        <div class="modal-actions">
          <button type="button" class="btn btn-primary btn-lg" data-action="add-to-cart" data-id="${product.id}" data-cart-btn="1" ${!product.in_stock ? 'disabled' : ''}>${icon('cart')}<span>${addLabel}</span></button>
          <button type="button" class="btn btn-ghost fav-toggle ${fav ? 'is-active' : ''}" data-action="toggle-fav" data-id="${product.id}" aria-pressed="${fav}" aria-label="${fav ? 'Убрать из избранного' : 'В избранное'}">${icon('heart')}<span data-fav-label>${fav ? 'В избранном' : 'В избранное'}</span></button>
        </div>
      </div>
    </section>
  </div>`;
}

export function chooseCartModalHtml(product) {
  const { promo, wholesale } = state.settings;
  const retailQty = Number(state.carts.retail[String(product.id)] || 0);
  const wholesaleQty = Number(state.carts.wholesale[String(product.id)] || 0);
  return `<div class="modal-backdrop" data-action="close-modal-backdrop">
    <section class="modal choose-modal" role="dialog" aria-modal="true" aria-labelledby="choose-title">
      <button type="button" class="modal-close" data-action="close-modal" aria-label="Закрыть">${icon('close')}</button>
      <div class="modal-body">
        <p class="eyebrow">${e(product.title)}</p>
        <h2 id="choose-title">Куда добавить товар?</h2>
        <p class="modal-desc">У товара две цены и две независимые корзины. Выберите, куда добавить позицию.</p>
        <div class="choose-grid">
          <button type="button" class="choose-card" data-action="choose-cart" data-mode="retail" data-id="${product.id}">
            <span class="choose-tag">Корзина 1 · Розница</span>
            <strong>${formatPrice(product.price)}</strong>
            <span class="choose-note">${icon('check')}<span>Без минималки</span></span>
            ${promo.active && promo.code ? `<span class="choose-note">${icon('tag')}<span>Промокод ${e(promo.code)} −${promo.percent}%</span></span>` : ''}
            ${retailQty ? `<span class="choose-current">Уже в розничной корзине: ${retailQty} шт.</span>` : ''}
          </button>
          <button type="button" class="choose-card wholesale" data-action="choose-cart" data-mode="wholesale" data-id="${product.id}">
            <span class="choose-tag">Корзина 2 · Опт</span>
            <strong>${formatPrice(product.wholesale_price)}</strong>
            <span class="choose-note">${icon('check')}<span>От ${formatPrice(wholesale.min_total)}</span></span>
            ${product.wholesale_is_fallback ? `<span class="choose-note">${icon('info')}<span>Расчётная оптовая цена</span></span>` : ''}
            ${wholesaleQty ? `<span class="choose-current">Уже в оптовой корзине: ${wholesaleQty} шт.</span>` : ''}
          </button>
        </div>
      </div>
    </section>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Manager & confirm modals                                            */
/* ------------------------------------------------------------------ */
export function managerModalHtml({ eyebrow = '', title, lead = '', text = '', manager = '' }) {
  const cleanManager = String(manager || '').replace(/^@+/, '');
  const link = cleanManager
    ? `https://t.me/${encodeURIComponent(cleanManager)}${text ? `?text=${encodeURIComponent(text)}` : ''}`
    : '';
  return `<div class="modal-backdrop" data-action="close-modal-backdrop">
    <section class="modal manager-modal" role="dialog" aria-modal="true" aria-labelledby="manager-modal-title">
      <button type="button" class="modal-close" data-action="close-modal" aria-label="Закрыть">${icon('close')}</button>
      <div class="modal-body">
        <p class="eyebrow">${e(eyebrow || 'Связь с менеджером')}</p>
        <h2 id="manager-modal-title">${e(title || 'Написать менеджеру')}</h2>
        ${lead ? `<p class="modal-desc">${e(lead)}</p>` : ''}
        <div class="field">
          <label class="field-label" for="order-text">Текст сообщения</label>
          <textarea class="textarea order-text" id="order-text" rows="10" readonly>${e(text)}</textarea>
        </div>
        <div class="modal-actions two">
          <button type="button" class="btn btn-primary" data-action="copy-order-text" data-target="#order-text">${icon('copy')}<span>Скопировать текст</span></button>
          ${link
            ? `<a class="btn btn-ghost" href="${a(link)}" target="_blank" rel="noopener" data-tg-link>${icon('external')}<span>Открыть чат</span></a>`
            : ''}
        </div>
        ${
          cleanManager
            ? `<p class="modal-footnote">Менеджер: <a class="inline-link" href="https://t.me/${a(cleanManager)}" target="_blank" rel="noopener" data-tg-link>@${e(cleanManager)}</a></p>`
            : `<p class="modal-footnote">Контакт менеджера не заполнен в настройках магазина — скопируйте текст и отправьте его удобным способом.</p>`
        }
      </div>
    </section>
  </div>`;
}

export function confirmModalHtml({ title, text = '', confirmLabel = 'Подтвердить', danger = false }) {
  return `<div class="modal-backdrop" data-action="close-modal-backdrop">
    <section class="modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
      <div class="modal-body">
        <h2 id="confirm-title">${e(title)}</h2>
        ${text ? `<p class="modal-desc">${e(text)}</p>` : ''}
        <div class="modal-actions two">
          <button type="button" class="btn btn-ghost" data-action="confirm-cancel">Отмена</button>
          <button type="button" class="btn ${danger ? 'btn-danger-solid' : 'btn-primary'}" data-action="confirm-ok">${e(confirmLabel)}</button>
        </div>
      </div>
    </section>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Cart                                                                */
/* ------------------------------------------------------------------ */
function fieldHtml({
  mode,
  field,
  label,
  value = '',
  placeholder = '',
  type = 'text',
  inputmode = '',
  autocomplete = 'off',
}) {
  const id = `${mode}-${field}`;
  return `<div class="field">
    <label class="field-label" for="${id}">${e(label)}</label>
    <input class="input" id="${id}" type="${type}" value="${a(value)}" placeholder="${a(placeholder)}" data-form="${mode}" data-field="${field}" autocomplete="${a(autocomplete)}"${inputmode ? ` inputmode="${a(inputmode)}"` : ''} />
  </div>`;
}

function textareaHtml({ mode, field, label, value = '', placeholder = '' }) {
  const id = `${mode}-${field}`;
  return `<div class="field">
    <label class="field-label" for="${id}">${e(label)}</label>
    <textarea class="textarea" id="${id}" rows="3" placeholder="${a(placeholder)}" data-form="${mode}" data-field="${field}">${e(value)}</textarea>
  </div>`;
}

function segmentedHtml(mode, delivery) {
  return `<div class="segmented" role="group" aria-label="Способ получения">
    <button type="button" class="seg-btn ${delivery === 'pickup' ? 'is-active' : ''}" data-action="set-delivery" data-mode="${mode}" data-delivery="pickup" aria-pressed="${delivery === 'pickup'}">Самовывоз</button>
    <button type="button" class="seg-btn ${delivery === 'courier' ? 'is-active' : ''}" data-action="set-delivery" data-mode="${mode}" data-delivery="courier" aria-pressed="${delivery === 'courier'}">Доставка</button>
  </div>`;
}

function cartItemHtml(mode, entry) {
  const { product, qty, unit, lineTotal } = entry;
  const meta =
    mode === 'wholesale'
      ? `${formatPrice(unit)} опт${product.price > unit ? ` · <s>${formatPrice(product.price)}</s>` : ''}`
      : `${formatPrice(unit)} / шт.`;
  return `<div class="cart-item" data-cart-item="${product.id}">
    <div class="cart-thumb">${mediaHtml(product, true)}</div>
    <div class="cart-info">
      <div class="cart-item-top">
        <span class="cart-title">${e(product.title)}</span>
        <button type="button" class="cart-remove" data-action="remove-from-cart" data-mode="${mode}" data-id="${product.id}" aria-label="Удалить ${a(product.title)} из корзины">${icon('close')}</button>
      </div>
      <div class="cart-meta">${meta}${!product.in_stock ? ' · <span class="meta-warn">нет в наличии</span>' : ''}</div>
      <div class="cart-controls">
        <div class="stepper" role="group" aria-label="Количество товара ${a(product.title)}">
          <button type="button" data-action="qty" data-mode="${mode}" data-id="${product.id}" data-delta="-1" ${qty <= 1 ? 'disabled' : ''} aria-label="Уменьшить количество">${icon('minus')}</button>
          <span aria-live="polite">${qty}</span>
          <button type="button" data-action="qty" data-mode="${mode}" data-id="${product.id}" data-delta="1" ${qty >= 999 ? 'disabled' : ''} aria-label="Увеличить количество">${icon('plus')}</button>
        </div>
        <span class="cart-line-total">${formatPrice(lineTotal)}</span>
      </div>
    </div>
  </div>`;
}

function emptyCartHtml(mode) {
  const isWholesale = mode === 'wholesale';
  return `<div class="empty-state">
    <span class="empty-icon">${icon(isWholesale ? 'layers' : 'cart')}</span>
    <h3>${isWholesale ? 'Оптовая корзина пуста' : 'Розничная корзина пуста'}</h3>
    <p>${
      isWholesale
        ? `Добавьте товары в оптовую корзину — минимальная сумма заказа ${formatPrice(state.settings.wholesale.min_total)}.`
        : 'Добавьте товары из каталога — розничный заказ можно оформить без минимальной суммы.'
    }</p>
    <button type="button" class="btn btn-primary" data-action="nav" data-view="home">${icon('grid')}<span>Перейти в каталог</span></button>
  </div>`;
}

function retailPanelHtml() {
  const entries = cartEntries('retail');
  const totals = retailTotals();
  const form = state.forms.retail;
  const promo = state.settings.promo;
  const count = cartCount('retail');
  const busy = state.busy.retail;
  const unavailable = cartHasUnavailable('retail');

  let promoHint = 'Промокоды сейчас не активны';
  let hintClass = '';
  if (promo.active) {
    if (!totals.promo.input) {
      promoHint = `Введите промокод, например ${promo.code}`;
    } else if (totals.promo.matched) {
      promoHint = `Промокод применён: скидка ${promo.percent}%`;
      hintClass = ' ok';
    } else {
      promoHint = 'Промокод не найден';
      hintClass = ' warn';
    }
  }

  return `<section class="cart-panel retail" id="cart-retail" aria-labelledby="retail-title">
    <header class="panel-head">
      <div class="panel-title">
        <span class="panel-icon">${icon('cart')}</span>
        <div>
          <h2 id="retail-title">Розничная корзина</h2>
          <p class="panel-sub">Без минимальной суммы${promo.active && promo.code ? ` · промокод ${e(promo.code)} −${promo.percent}%` : ''}</p>
        </div>
      </div>
      <div class="panel-head-actions">
        <span class="pill">${count} шт.</span>
        ${entries.length ? `<button type="button" class="link-btn danger" data-action="clear-cart" data-mode="retail">Очистить</button>` : ''}
      </div>
    </header>
    ${
      entries.length
        ? `<div class="cart-items">${entries.map((entry) => cartItemHtml('retail', entry)).join('')}</div>
      <div class="cart-layout">
        <div class="cart-form">
          <div class="field-row">
            ${fieldHtml({ mode: 'retail', field: 'name', label: 'Имя или ник *', value: form.name, placeholder: 'Например, Анна', autocomplete: 'name' })}
            ${fieldHtml({ mode: 'retail', field: 'contact', label: 'Телефон или @username *', value: form.contact, placeholder: '+7 900 000-00-00 или @nickname', autocomplete: 'tel' })}
          </div>
          <div class="field">
            <span class="field-label">Способ получения</span>
            ${segmentedHtml('retail', form.delivery)}
          </div>
          ${form.delivery === 'courier' ? fieldHtml({ mode: 'retail', field: 'address', label: 'Адрес доставки *', value: form.address, placeholder: 'Город, улица, дом, квартира', autocomplete: 'street-address' }) : ''}
          <div class="field">
            <label class="field-label" for="retail-promo">Промокод</label>
            <input class="input" id="retail-promo" type="text" value="${a(form.promo)}" placeholder="${promo.active ? a(promo.code) : 'Промокоды не настроены'}" data-form="retail" data-field="promo" autocomplete="off" ${promo.active ? '' : 'disabled'} />
            <div class="field-hint${hintClass}" id="promo-hint">${e(promoHint)}</div>
          </div>
          ${textareaHtml({ mode: 'retail', field: 'comment', label: 'Комментарий к заказу', value: form.comment, placeholder: 'Например, удобное время доставки' })}
        </div>
        <aside class="cart-summary" aria-label="Итоги розничного заказа">
          <div class="summary-row"><span>Товары</span><strong>${formatPrice(totals.subtotal)}</strong></div>
          <div class="summary-row discount ${totals.discount ? '' : 'hidden'}" id="retail-discount-row"><span>Скидка ${e(totals.promo.code)} (−${totals.promo.percent}%)</span><strong id="retail-discount">−${formatPrice(totals.discount)}</strong></div>
          <div class="summary-row total"><span>Итого</span><strong id="retail-total">${formatPrice(totals.total)}</strong></div>
          ${unavailable ? '<p class="notice warn">В корзине есть товар без наличия — уберите его, чтобы оформить заказ.</p>' : ''}
          <div class="summary-actions">
            <button type="button" class="btn btn-primary btn-lg" data-action="submit-order" data-mode="retail" ${unavailable || busy ? 'disabled' : ''}>${busy ? 'Оформляем…' : 'Оформить заказ'}</button>
            <button type="button" class="btn btn-ghost" data-action="manager-draft" data-mode="retail" ${busy ? 'disabled' : ''}>${icon('copy')}<span>Написать менеджеру</span></button>
          </div>
          <p class="summary-note">Заказ сохранится на сервере и уйдёт менеджеру в Telegram. Оплата — после подтверждения заказа.</p>
        </aside>
      </div>`
        : emptyCartHtml('retail')
    }
  </section>`;
}

function wholesalePanelHtml() {
  const entries = cartEntries('wholesale');
  const totals = wholesaleTotals();
  const form = state.forms.wholesale;
  const wholesale = state.settings.wholesale;
  const count = cartCount('wholesale');
  const busy = state.busy.wholesale;
  const unavailable = cartHasUnavailable('wholesale');
  const progress = Math.max(0, Math.min(100, totals.progress));
  const buttonLabel = busy ? 'Оформляем…' : totals.met ? 'Оформить опт' : `От ${formatPrice(totals.minTotal)}`;

  return `<section class="cart-panel wholesale" id="cart-wholesale" aria-labelledby="wholesale-title">
    <header class="panel-head">
      <div class="panel-title">
        <span class="panel-icon wholesale">${icon('layers')}</span>
        <div>
          <h2 id="wholesale-title">Оптовая корзина</h2>
          <p class="panel-sub">Минимальная сумма: ${formatPrice(wholesale.min_total)}</p>
        </div>
      </div>
      <div class="panel-head-actions">
        <span class="pill">${count} шт.</span>
        ${entries.length ? `<button type="button" class="link-btn danger" data-action="clear-cart" data-mode="wholesale">Очистить</button>` : ''}
      </div>
    </header>
    ${
      entries.length
        ? `<div class="cart-items">${entries.map((entry) => cartItemHtml('wholesale', entry)).join('')}</div>
      <div class="progress-block" aria-live="polite">
        <div class="progress-top"><span>Прогресс до опта</span><strong>${formatPrice(totals.subtotal)} / ${formatPrice(totals.minTotal)}</strong></div>
        <div class="progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="${totals.minTotal}" aria-valuenow="${Math.min(totals.subtotal, totals.minTotal)}" aria-label="Сумма оптовой корзины"><div class="progress-bar" style="width:${progress}%"></div></div>
        <div class="progress-hint ${totals.met ? 'ok' : ''}">${totals.met ? `${icon('check')}<span>Минимум ${formatPrice(totals.minTotal)} выполнен — опт доступен</span>` : `<span>Добавьте товаров ещё на ${formatPrice(totals.remaining)}</span>`}</div>
      </div>
      <div class="cart-layout">
        <div class="cart-form">
          <div class="field-row">
            ${fieldHtml({ mode: 'wholesale', field: 'name', label: 'Имя или название точки *', value: form.name, placeholder: 'Например, ИП Иванов или точка на Невском', autocomplete: 'organization' })}
            ${fieldHtml({ mode: 'wholesale', field: 'contact', label: 'Телефон или @username *', value: form.contact, placeholder: '+7 900 000-00-00 или @nickname', autocomplete: 'tel' })}
          </div>
          <div class="field">
            <span class="field-label">Способ получения</span>
            ${segmentedHtml('wholesale', form.delivery)}
          </div>
          ${form.delivery === 'courier' ? fieldHtml({ mode: 'wholesale', field: 'address', label: 'Адрес доставки / ТК *', value: form.address, placeholder: 'Город, адрес или пункт выдачи транспортной компании', autocomplete: 'street-address' }) : ''}
          ${textareaHtml({ mode: 'wholesale', field: 'comment', label: 'Комментарий к оптовому заказу', value: form.comment, placeholder: 'Например, удобная дата отгрузки' })}
        </div>
        <aside class="cart-summary" aria-label="Итоги оптового заказа">
          <div class="summary-row"><span>Товары (опт)</span><strong>${formatPrice(totals.subtotal)}</strong></div>
          <div class="summary-row total"><span>Итого (опт)</span><strong>${formatPrice(totals.subtotal)}</strong></div>
          ${!totals.met ? `<p class="notice">Добавьте товаров ещё на ${formatPrice(totals.remaining)}, чтобы оформить оптовый заказ.</p>` : ''}
          ${unavailable ? '<p class="notice warn">В корзине есть товар без наличия — уберите его, чтобы оформить заказ.</p>' : ''}
          <div class="summary-actions">
            <button type="button" class="btn btn-primary btn-lg" data-action="submit-order" data-mode="wholesale" ${!totals.met || unavailable || busy ? 'disabled' : ''}>${buttonLabel}</button>
            <button type="button" class="btn btn-ghost" data-action="manager-draft" data-mode="wholesale" ${busy ? 'disabled' : ''}>${icon('copy')}<span>Написать менеджеру</span></button>
          </div>
          <p class="summary-note">Оптовая цена фиксируется в момент оформления. Заказ сохранится на сервере и уйдёт менеджеру в Telegram.</p>
        </aside>
      </div>`
        : emptyCartHtml('wholesale')
    }
  </section>`;
}

export function cartHtml() {
  return `<section class="view-enter cart-view">
    <div class="page-head">
      <div>
        <p class="eyebrow">Оформление</p>
        <h1>Корзины</h1>
        <p class="page-sub">Розница и опт считаются независимо: оформите нужную корзину или обе по очереди.</p>
      </div>
      <div class="cart-jump">
        <button type="button" class="chip-link" data-action="scroll-to" data-target="#cart-retail">Розница <span>${cartCount('retail')}</span></button>
        <button type="button" class="chip-link" data-action="scroll-to" data-target="#cart-wholesale">Опт <span>${cartCount('wholesale')}</span></button>
      </div>
    </div>
    ${retailPanelHtml()}
    ${wholesalePanelHtml()}
  </section>`;
}

/* ------------------------------------------------------------------ */
/* Profile                                                             */
/* ------------------------------------------------------------------ */
function orderCardHtml(order) {
  const qty = order.items.reduce((sum, item) => sum + item.qty, 0);
  return `<article class="order-card">
    <div class="order-card-head">
      <div>
        <div class="order-number">${e(order.number)}</div>
        <div class="order-date">${e(formatDateTime(order.created_at))}</div>
      </div>
      <div class="order-badges">
        <span class="pill">${e(ORDER_MODE_LABELS[order.mode] || order.mode)}</span>
        <span class="status status-${a(order.status)}">${e(ORDER_STATUS_LABELS[order.status] || order.status)}</span>
      </div>
    </div>
    <ul class="order-items-list">
      ${order.items.map((item) => `<li><span>${e(item.title)} × ${item.qty}</span><span>${formatPrice(item.line_total)}</span></li>`).join('')}
    </ul>
    <div class="order-foot">
      <span>${qty} ${plural(qty, 'товар', 'товара', 'товаров')}${order.discount ? ` · скидка ${formatPrice(order.discount)}` : ''}</span>
      <strong>${formatPrice(order.total)}</strong>
    </div>
    <div class="order-actions">
      <button type="button" class="btn btn-ghost btn-sm" data-action="show-order-text" data-order-id="${order.id}">${icon('copy')}<span>Текст заказа</span></button>
    </div>
  </article>`;
}

function favoriteRowHtml(product) {
  return `<div class="mini-row">
    <div class="mini-thumb">${mediaHtml(product, true)}</div>
    <div class="mini-info">
      <strong>${e(product.title)}</strong>
      <span>${formatPrice(product.price)} · опт ${formatPrice(product.wholesale_price)}</span>
      ${!product.in_stock ? '<span class="meta-warn">нет в наличии</span>' : ''}
    </div>
    <div class="mini-actions">
      <button type="button" class="icon-btn" data-action="open-product" data-id="${product.id}" aria-label="Открыть ${a(product.title)}" title="Открыть">${icon('eye')}</button>
      <button type="button" class="btn btn-primary btn-sm" data-action="add-to-cart" data-id="${product.id}" ${!product.in_stock ? 'disabled' : ''}>${product.in_stock ? 'В корзину' : 'Нет'}</button>
      <button type="button" class="icon-btn" data-action="toggle-fav" data-id="${product.id}" aria-label="Убрать из избранного" title="Убрать из избранного">${icon('heart')}</button>
    </div>
  </div>`;
}

export function profileHtml() {
  const me = state.me;
  const orders = state.orders || [];
  const favorites = state.favorites.map((id) => state.products.find((p) => p.id === id)).filter(Boolean);
  const totalSpent = orders
    .filter((order) => order.status !== 'cancelled')
    .reduce((sum, order) => sum + order.total, 0);
  const activeTab = state.profileTab === 'favorites' ? 'favorites' : 'orders';

  let ordersContent = '';
  if (state.ordersError) {
    ordersContent = `<div class="empty-state">
      <span class="empty-icon">${icon('alert')}</span>
      <h3>Не удалось загрузить заказы</h3>
      <p>${e(state.ordersError)}</p>
      <button type="button" class="btn btn-primary" data-action="reload-orders">${icon('refresh')}<span>Повторить</span></button>
    </div>`;
  } else if (!orders.length) {
    ordersContent = `<div class="empty-state">
      <span class="empty-icon">${icon('clock')}</span>
      <h3>Заказов пока нет</h3>
      <p>Оформленные заказы сохраняются на сервере и появятся в этой истории.</p>
      <button type="button" class="btn btn-primary" data-action="nav" data-view="home">${icon('grid')}<span>В каталог</span></button>
    </div>`;
  } else {
    ordersContent = orders.map(orderCardHtml).join('');
  }

  const favoritesContent = favorites.length
    ? `<div class="mini-list">${favorites.map(favoriteRowHtml).join('')}</div>`
    : `<div class="empty-state">
        <span class="empty-icon">${icon('heart')}</span>
        <h3>В избранном пока пусто</h3>
        <p>Нажимайте на сердечко в карточке товара, чтобы сохранить его здесь.</p>
        <button type="button" class="btn btn-primary" data-action="nav" data-view="home">${icon('grid')}<span>В каталог</span></button>
      </div>`;

  return `<section class="view-enter profile-view">
    <div class="profile-card">
      <div class="avatar" aria-hidden="true">${e(initials(me.display_name))}</div>
      <div class="profile-main">
        <p class="eyebrow">Профиль</p>
        <h1>${e(me.display_name)}</h1>
        <p class="muted">${me.username ? `@${e(me.username)}` : 'Telegram-пользователь'}</p>
        <div class="profile-badges">
          <span class="pill">${icon('user')} ID ${me.id}</span>
          ${me.dev ? `<span class="pill dev">${icon('info')} Демо-режим: initData не передан</span>` : `<span class="pill">${icon('check')} Telegram Mini App</span>`}
          ${me.is_admin ? `<span class="pill admin">${icon('shield')} Администратор</span>` : ''}
        </div>
      </div>
    </div>

    <div class="stats-grid">
      <div class="stat-card"><strong data-count="${orders.length}">${orders.length}</strong><span>Заказов</span></div>
      <div class="stat-card"><strong data-count="${favorites.length}">${favorites.length}</strong><span>В избранном</span></div>
      <div class="stat-card"><strong>${formatPrice(totalSpent)}</strong><span>Сумма заказов</span></div>
    </div>

    <div class="tabs" role="tablist" aria-label="Профиль">
      <button type="button" role="tab" aria-selected="${activeTab === 'orders'}" class="tab ${activeTab === 'orders' ? 'is-active' : ''}" data-action="profile-tab" data-tab="orders">История заказов <span>${orders.length}</span></button>
      <button type="button" role="tab" aria-selected="${activeTab === 'favorites'}" class="tab ${activeTab === 'favorites' ? 'is-active' : ''}" data-action="profile-tab" data-tab="favorites">Избранное <span>${favorites.length}</span></button>
    </div>
    <div class="tab-panel" role="tabpanel">${activeTab === 'orders' ? ordersContent : favoritesContent}</div>
  </section>`;
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */
export function settingsHtml() {
  const { brand, contacts, promo, wholesale } = state.settings;
  const manager = String(contacts.manager || '').replace(/^@+/, '');
  const channel = String(contacts.channel || '').replace(/^@+/, '');
  const support = String(contacts.support || '').replace(/^@+/, '');
  const me = state.me;

  return `<section class="view-enter settings-view">
    <div class="page-head">
      <div>
        <p class="eyebrow">Приложение</p>
        <h1>Настройки</h1>
        <p class="page-sub">Контакты магазина, предпочтения и доступ к управлению витриной.</p>
      </div>
    </div>
    <div class="settings-grid">
      <section class="panel">
        <h2>${icon('sparkles')} Интерфейс</h2>
        <label class="switch-row" for="pref-haptics">
          <span class="switch-copy"><strong>Виброотклик</strong><span>Короткая вибрация при нажатиях в Telegram</span></span>
          <input type="checkbox" id="pref-haptics" ${state.prefs.haptics ? 'checked' : ''} />
          <span class="switch" aria-hidden="true"></span>
        </label>
      </section>

      <section class="panel">
        <h2>${icon('user')} Менеджер</h2>
        <p class="muted">${manager ? `@${e(manager)}` : 'Контакт менеджера не заполнен.'}</p>
        <div class="row-actions">
          <button type="button" class="btn btn-primary btn-sm" data-action="manager-draft" data-mode="general">${icon('copy')}<span>Написать менеджеру</span></button>
          ${manager ? `<a class="btn btn-ghost btn-sm" href="https://t.me/${a(manager)}" target="_blank" rel="noopener" data-tg-link>${icon('external')}<span>Открыть чат</span></a>` : ''}
        </div>
      </section>

      <section class="panel">
        <h2>${icon('megaphone')} Сообщество</h2>
        ${
          channel || support
            ? `<div class="link-list">
                ${channel ? `<a class="link-row" href="https://t.me/${a(channel)}" target="_blank" rel="noopener" data-tg-link><span>${icon('tag')} Канал магазина</span><span>@${e(channel)} ${icon('arrowUpRight')}</span></a>` : ''}
                ${support ? `<a class="link-row" href="https://t.me/${a(support)}" target="_blank" rel="noopener" data-tg-link><span>${icon('info')} Поддержка</span><span>@${e(support)} ${icon('arrowUpRight')}</span></a>` : ''}
              </div>`
            : '<p class="muted">Канал и поддержка не заполнены — укажите их в админ-панели.</p>'
        }
      </section>

      <section class="panel">
        <h2>${icon('tag')} Условия магазина</h2>
        <ul class="facts-list">
          <li><span>Розница</span><strong>Без минимальной суммы</strong></li>
          <li><span>Опт</span><strong>От ${formatPrice(wholesale.min_total)}</strong></li>
          <li><span>Промокод</span><strong>${promo.active && promo.code ? `${e(promo.code)} · −${promo.percent}%` : 'Не активен'}</strong></li>
          <li><span>Оптовая цена по умолчанию</span><strong>${wholesale.fallback_percent}% от розницы</strong></li>
        </ul>
      </section>

      <section class="panel admin-cta">
        <div>
          <h2>${icon('shield')} Админ-панель</h2>
          <p class="muted">${
            me?.is_admin
              ? 'Управляйте товарами, категориями, заказами и оформлением магазина.'
              : 'Доступна пользователям, чей Telegram ID указан в ADMIN_IDS на сервере.'
          }</p>
        </div>
        <button type="button" class="btn ${me?.is_admin ? 'btn-primary' : 'btn-ghost'}" data-action="open-admin" ${me?.is_admin ? '' : 'disabled'}>${me?.is_admin ? 'Открыть админ-панель' : 'Нет доступа'}</button>
      </section>

      <section class="panel about-panel">
        <h2>${e(brand.name)}</h2>
        <p class="muted">${e(brand.tagline || 'Витрина товаров в Telegram')} · шаблон Telegram Mini App с серверными заказами.</p>
      </section>
    </div>
  </section>`;
}

/* ------------------------------------------------------------------ */
/* Admin                                                               */
/* ------------------------------------------------------------------ */
const ADMIN_TABS = [
  { key: 'overview', label: 'Обзор' },
  { key: 'products', label: 'Товары' },
  { key: 'orders', label: 'Заказы' },
  { key: 'categories', label: 'Категории' },
  { key: 'settings', label: 'Настройки' },
  { key: 'data', label: 'Данные' },
];

function adminLoadingHtml() {
  return `<div class="admin-loading"><span class="spinner spinner-sm" aria-hidden="true"></span><p>Загружаем данные…</p></div>`;
}

function adminErrorHtml(message) {
  return `<div class="empty-state">
    <span class="empty-icon">${icon('alert')}</span>
    <h3>Не удалось загрузить данные</h3>
    <p>${e(message)}</p>
    <button type="button" class="btn btn-primary" data-action="admin-retry">${icon('refresh')}<span>Повторить</span></button>
  </div>`;
}

export function isAdminTabLoaded(tab) {
  const admin = state.admin;
  if (tab === 'overview') return Boolean(admin.loaded.overview);
  if (tab === 'products') return Boolean(admin.loaded.products && admin.loaded.categories);
  if (tab === 'orders') return Boolean(admin.loaded.orders);
  if (tab === 'categories') return Boolean(admin.loaded.categories);
  return true;
}

export function adminHtml() {
  const tab = state.admin.tab;
  return `<section class="view-enter admin-view">
    <div class="admin-head">
      <button type="button" class="icon-btn" data-action="nav" data-view="home" aria-label="Вернуться в магазин">${icon('arrowLeft')}</button>
      <div><p class="eyebrow">Управление магазином</p><h1>Админ-панель</h1></div>
      <span class="pill admin">${icon('shield')} ADMIN</span>
    </div>
    <div class="admin-tabs" role="tablist" aria-label="Разделы админ-панели">
      ${ADMIN_TABS.map(
        (item) => `<button type="button" role="tab" aria-selected="${tab === item.key}" class="admin-tab ${tab === item.key ? 'is-active' : ''}" data-action="admin-tab" data-tab="${item.key}" data-admin-tab="${item.key}">${e(item.label)}</button>`
      ).join('')}
    </div>
    <div class="admin-content" id="admin-content">${adminTabHtml()}</div>
  </section>`;
}

export function adminTabHtml() {
  const admin = state.admin;
  const tab = admin.tab;
  if (!isAdminTabLoaded(tab) && !admin.error) {
    return tab === 'settings' ? adminSettingsHtml() : tab === 'data' ? adminDataHtml() : adminLoadingHtml();
  }
  if (admin.error) return adminErrorHtml(admin.error);
  if (tab === 'overview') return adminOverviewHtml();
  if (tab === 'products') return adminProductsHtml();
  if (tab === 'orders') return adminOrdersHtml();
  if (tab === 'categories') return adminCategoriesHtml();
  if (tab === 'settings') return adminSettingsHtml();
  if (tab === 'data') return adminDataHtml();
  return '';
}

function kpiCard(label, value, className = '', count = false) {
  return `<div class="kpi-card ${className}">
    <strong ${count ? `data-count="${Number(value) || 0}"` : ''}>${count ? Number(value) || 0 : value}</strong>
    <span>${e(label)}</span>
  </div>`;
}

function adminOrderSummaryHtml(order) {
  return `<div class="order-card compact">
    <div class="order-card-head">
      <div>
        <div class="order-number">${e(order.number)}</div>
        <div class="order-date">${e(formatDateTime(order.created_at))} · ${e(order.customer_name)}</div>
      </div>
      <div class="order-badges">
        <span class="pill">${e(ORDER_MODE_LABELS[order.mode] || order.mode)}</span>
        <span class="status status-${a(order.status)}">${e(ORDER_STATUS_LABELS[order.status] || order.status)}</span>
        <strong class="compact-total">${formatPrice(order.total)}</strong>
      </div>
    </div>
  </div>`;
}

function adminOverviewHtml() {
  const overview = state.admin.data.overview;
  if (!overview) return adminLoadingHtml();
  const latest = overview.latest_orders || [];
  return `<div class="kpi-grid">
      ${kpiCard('Товаров всего', overview.products_total, '', true)}
      ${kpiCard('В наличии', overview.products_in_stock, 'accent', true)}
      ${kpiCard('Нет в наличии', overview.products_out_of_stock, '', true)}
      ${kpiCard('Заказов всего', overview.orders_total, 'purple', true)}
      ${kpiCard('Новых заказов', overview.orders_new, '', true)}
      ${kpiCard('Выручка без отменённых', formatPrice(overview.orders_revenue))}
    </div>
    <div class="panel">
      <div class="section-head compact-head">
        <div><p class="eyebrow">Продажи</p><h2>Последние заказы</h2></div>
        <button type="button" class="link-btn" data-action="admin-tab" data-tab="orders">Все заказы ${icon('arrowRight')}</button>
      </div>
      ${
        latest.length
          ? `<div class="admin-list">${latest.map(adminOrderSummaryHtml).join('')}</div>`
          : `<div class="empty-state compact"><span class="empty-icon">${icon('clock')}</span><h3>Заказов пока нет</h3><p>Оформленные заказы появятся здесь и придут в Telegram администраторам.</p></div>`
      }
    </div>
    <div class="row-actions">
      <button type="button" class="btn btn-primary" data-action="admin-new-product">${icon('plus')}<span>Добавить товар</span></button>
      <button type="button" class="btn btn-ghost" data-action="admin-tab" data-tab="settings">${icon('settings')}<span>Настройки магазина</span></button>
    </div>`;
}

function adminProductRowHtml(product, search) {
  const title = product.title.toLowerCase();
  const hidden = Boolean(search) && !title.includes(search.toLowerCase());
  const rawNote =
    product.wholesale_price_raw == null
      ? ` · авто ${state.settings.wholesale.fallback_percent}%`
      : '';
  return `<div class="admin-row" data-product-row data-title="${a(title)}" ${hidden ? 'hidden' : ''}>
    <div class="admin-row-media">${mediaHtml(product, true)}</div>
    <div class="admin-row-main">
      <div class="admin-row-title">
        <strong>${e(product.title)}</strong>
        <span class="pill">${e(product.category_title)}</span>
        <span class="status status-${product.in_stock ? 'done' : 'cancelled'}">${product.in_stock ? 'В наличии' : 'Нет в наличии'}</span>
      </div>
      <div class="admin-row-meta">Розница ${formatPrice(product.price)} · Опт ${formatPrice(product.wholesale_price)}${rawNote} · Популярность ${product.popular}</div>
    </div>
    <div class="admin-row-actions">
      <button type="button" class="icon-btn" data-action="admin-toggle-stock" data-id="${product.id}" title="${product.in_stock ? 'Снять с наличия' : 'Вернуть в наличие'}" aria-label="${product.in_stock ? 'Снять с наличия' : 'Вернуть в наличие'}">${icon(product.in_stock ? 'eyeOff' : 'eye')}</button>
      <button type="button" class="icon-btn" data-action="admin-edit-product" data-id="${product.id}" title="Редактировать" aria-label="Редактировать ${a(product.title)}">${icon('edit')}</button>
      <button type="button" class="icon-btn" data-action="admin-duplicate-product" data-id="${product.id}" title="Дублировать" aria-label="Дублировать ${a(product.title)}">${icon('copy')}</button>
      <button type="button" class="icon-btn danger" data-action="admin-delete-product" data-id="${product.id}" title="Удалить" aria-label="Удалить ${a(product.title)}">${icon('trash')}</button>
    </div>
  </div>`;
}

function adminProductsHtml() {
  const products = state.admin.data.products || [];
  const search = state.admin.filters.productSearch || '';
  if (!products.length) {
    return `<div class="empty-state">
      <span class="empty-icon">${icon('box')}</span>
      <h3>Товаров пока нет</h3>
      <p>Добавьте первый товар — он сразу появится в каталоге.</p>
      <button type="button" class="btn btn-primary" data-action="admin-new-product">${icon('plus')}<span>Добавить товар</span></button>
    </div>`;
  }
  const visible = products.filter(
    (product) => !search || product.title.toLowerCase().includes(search.toLowerCase())
  ).length;
  return `<div class="toolbar">
      <label class="search-box" for="admin-product-search">
        ${icon('search')}
        <input type="search" id="admin-product-search" placeholder="Поиск по товарам" value="${a(search)}" autocomplete="off" aria-label="Поиск товаров в админке" />
      </label>
      <button type="button" class="btn btn-primary btn-sm" data-action="admin-new-product">${icon('plus')}<span>Добавить товар</span></button>
    </div>
    <div class="admin-list" id="admin-product-list">${products.map((product) => adminProductRowHtml(product, search)).join('')}</div>
    <p class="admin-no-results ${visible ? 'hidden' : ''}" id="admin-products-empty">Ничего не найдено — попробуйте другой запрос.</p>`;
}

function adminOrderCardHtml(order) {
  const qty = order.items.reduce((sum, item) => sum + item.qty, 0);
  const contact = String(order.contact || '');
  const tgMatch = /^@([A-Za-z0-9_]{3,32})$/.exec(contact);
  const contactHtml = tgMatch
    ? `<a class="inline-link" href="https://t.me/${a(tgMatch[1])}" target="_blank" rel="noopener" data-tg-link>${e(contact)}</a>`
    : e(contact);
  const statusOptions = Object.entries(ORDER_STATUS_LABELS)
    .map(
      ([value, label]) =>
        `<option value="${value}" ${order.status === value ? 'selected' : ''}>${label}</option>`
    )
    .join('');
  return `<article class="order-card admin-order">
    <div class="order-card-head">
      <div>
        <div class="order-number">${e(order.number)}</div>
        <div class="order-date">${e(formatDateTime(order.created_at))} · ${e(order.customer_name)} · ${contactHtml}</div>
      </div>
      <div class="order-badges">
        <span class="pill">${e(ORDER_MODE_LABELS[order.mode] || order.mode)}</span>
        <span class="status status-${a(order.status)}">${e(ORDER_STATUS_LABELS[order.status] || order.status)}</span>
      </div>
    </div>
    <ul class="order-items-list">
      ${order.items
        .map(
          (item) =>
            `<li><span>${e(item.title)} × ${item.qty} <span class="muted">(${formatPrice(item.unit_price)})</span></span><span>${formatPrice(item.line_total)}</span></li>`
        )
        .join('')}
    </ul>
    <div class="order-details">
      <span>${icon('wallet')}<span>${e(DELIVERY_LABELS[order.delivery] || order.delivery)}${
        order.delivery === 'courier' && order.address ? `: ${e(order.address)}` : ''
      }</span></span>
      ${order.comment ? `<span>${icon('edit')}<span>Комментарий: ${e(order.comment)}</span></span>` : ''}
      ${order.promo_code ? `<span>${icon('tag')}<span>${e(order.promo_code)} · скидка ${formatPrice(order.discount)}</span></span>` : ''}
      <span>${icon('user')}<span>ID ${order.user_id}${order.username ? ` · @${e(order.username)}` : ''}</span></span>
    </div>
    <div class="order-foot">
      <span>${qty} ${plural(qty, 'товар', 'товара', 'товаров')}${order.discount ? ` · скидка ${formatPrice(order.discount)}` : ''}</span>
      <strong>${formatPrice(order.total)}</strong>
    </div>
    <div class="admin-order-actions">
      <label class="status-select-wrap">
        <span class="sr-only">Статус заказа ${a(order.number)}</span>
        <select class="select" data-action="admin-order-status" data-id="${order.id}">${statusOptions}</select>
      </label>
      <button type="button" class="btn btn-ghost btn-sm" data-action="copy-order-text" data-order-id="${order.id}" data-admin-order="1">${icon('copy')}<span>Скопировать</span></button>
    </div>
  </article>`;
}

function adminOrdersHtml() {
  const orders = state.admin.data.orders || [];
  const modeFilter = state.admin.filters.orderMode || 'all';
  const filters = [
    ['all', 'Все'],
    ['retail', 'Розница'],
    ['wholesale', 'Опт'],
  ];
  return `<div class="toolbar">
      <div class="segmented" role="group" aria-label="Фильтр заказов по типу">
        ${filters
          .map(
            ([value, label]) =>
              `<button type="button" class="seg-btn ${modeFilter === value ? 'is-active' : ''}" data-action="admin-order-filter" data-mode="${value}" aria-pressed="${modeFilter === value}">${label}</button>`
          )
          .join('')}
      </div>
      <span class="muted">${orders.length} ${plural(orders.length, 'заказ', 'заказа', 'заказов')}</span>
    </div>
    ${
      orders.length
        ? `<div class="admin-list" id="admin-orders-list">${orders.map(adminOrderCardHtml).join('')}</div>`
        : `<div class="empty-state">
            <span class="empty-icon">${icon('clock')}</span>
            <h3>Заказов пока нет</h3>
            <p>Когда покупатели оформят заказ, он появится здесь и придёт менеджеру в Telegram.</p>
          </div>`
    }`;
}

function adminCategoriesHtml() {
  const categories = state.admin.data.categories || [];
  return `<div class="toolbar">
      <p class="muted toolbar-note">Категории показываются на главной. Скрытые категории не видны в витрине.</p>
      <button type="button" class="btn btn-primary btn-sm" data-action="admin-new-category">${icon('plus')}<span>Добавить категорию</span></button>
    </div>
    ${
      categories.length
        ? `<div class="admin-list">${categories
            .map(
              (category) => `<div class="admin-row">
                <span class="cat-icon small">${icon(category.icon)}</span>
                <div class="admin-row-main">
                  <div class="admin-row-title">
                    <strong>${e(category.title)}</strong>
                    <span class="pill">${category.product_count} ${plural(category.product_count, 'товар', 'товара', 'товаров')}</span>
                    <span class="status status-${category.is_active ? 'done' : 'cancelled'}">${category.is_active ? 'Показана' : 'Скрыта'}</span>
                  </div>
                  <div class="admin-row-meta">slug: ${e(category.slug)} · иконка: ${e(category.icon)} · порядок: ${category.sort_order}</div>
                </div>
                <div class="admin-row-actions">
                  <button type="button" class="icon-btn" data-action="admin-edit-category" data-id="${category.id}" title="Редактировать" aria-label="Редактировать ${a(category.title)}">${icon('edit')}</button>
                  <button type="button" class="icon-btn danger" data-action="admin-delete-category" data-id="${category.id}" title="Удалить" aria-label="Удалить ${a(category.title)}">${icon('trash')}</button>
                </div>
              </div>`
            )
            .join('')}</div>`
        : `<div class="empty-state">
            <span class="empty-icon">${icon('grid')}</span>
            <h3>Категорий пока нет</h3>
            <p>Создайте хотя бы одну категорию, чтобы добавлять в неё товары.</p>
            <button type="button" class="btn btn-primary" data-action="admin-new-category">${icon('plus')}<span>Добавить категорию</span></button>
          </div>`
    }`;
}

function adminSettingsHtml() {
  const { brand, contacts, promo, wholesale } = state.settings;
  return `<form id="admin-settings-form" class="form-stack" novalidate>
    <section class="form-section">
      <div><p class="eyebrow">Бренд</p><h2>Оформление магазина</h2></div>
      <div class="form-grid two">
        <div class="field">
          <label class="field-label" for="brand_name">Название магазина *</label>
          <input class="input" id="brand_name" name="brand_name" type="text" value="${a(brand.name)}" placeholder="YOUR SHOP" autocomplete="off" />
        </div>
        <div class="field">
          <label class="field-label" for="brand_badge">Бейдж в шапке</label>
          <input class="input" id="brand_badge" name="brand_badge" type="text" value="${a(brand.badge)}" placeholder="MINI APP" autocomplete="off" />
        </div>
        <div class="field">
          <label class="field-label" for="brand_logo_text">Знак бренда (1–4 символа) *</label>
          <input class="input" id="brand_logo_text" name="brand_logo_text" type="text" maxlength="4" value="${a(brand.logo_text)}" placeholder="Y" autocomplete="off" />
        </div>
        <div class="field">
          <label class="field-label" for="brand_tagline">Подпись под названием</label>
          <input class="input" id="brand_tagline" name="brand_tagline" type="text" value="${a(brand.tagline)}" placeholder="Витрина товаров в Telegram" autocomplete="off" />
        </div>
        <div class="field span-2">
          <label class="field-label" for="brand_hero_title">Заголовок на главной *</label>
          <input class="input" id="brand_hero_title" name="brand_hero_title" type="text" value="${a(brand.hero_title)}" autocomplete="off" />
        </div>
        <div class="field span-2">
          <label class="field-label" for="brand_hero_text">Текст на главной</label>
          <textarea class="textarea" id="brand_hero_text" name="brand_hero_text" rows="3">${e(brand.hero_text)}</textarea>
        </div>
      </div>
    </section>

    <section class="form-section">
      <div><p class="eyebrow">Контакты</p><h2>Куда писать покупателям</h2></div>
      <div class="form-grid two">
        ${[
          ['manager', 'Менеджер', contacts.manager],
          ['channel', 'Канал магазина', contacts.channel],
          ['support', 'Поддержка', contacts.support],
          ['bot', 'Бот магазина', contacts.bot],
        ]
          .map(
            ([key, label, value]) => `<div class="field">
              <label class="field-label" for="contacts_${key}">${label}</label>
              <div class="input-group"><span aria-hidden="true">@</span><input class="input" id="contacts_${key}" name="contacts_${key}" type="text" value="${a(value)}" placeholder="username" autocomplete="off" /></div>
            </div>`
          )
          .join('')}
      </div>
      <p class="field-hint">Username без @ и без ссылки. Можно указать ссылку t.me/username — сервер приведёт её к нужному виду.</p>
    </section>

    <section class="form-section">
      <div><p class="eyebrow">Акции</p><h2>Промокод на розницу</h2></div>
      <div class="form-grid two">
        <label class="checkbox-row span-2" for="promo_active">
          <input type="checkbox" id="promo_active" name="promo_active" ${promo.active ? 'checked' : ''} />
          <span>Промокод активен</span>
        </label>
        <div class="field">
          <label class="field-label" for="promo_code">Код промокода</label>
          <input class="input" id="promo_code" name="promo_code" type="text" value="${a(promo.code)}" placeholder="DEMO10" autocomplete="off" />
          <div class="field-hint">Минимум 3 символа, если промокод активен.</div>
        </div>
        <div class="field">
          <label class="field-label" for="promo_percent">Скидка, %</label>
          <input class="input" id="promo_percent" name="promo_percent" type="number" min="1" max="90" step="1" inputmode="numeric" value="${a(promo.percent)}" />
          <div class="field-hint">Только для розничной корзины.</div>
        </div>
      </div>
    </section>

    <section class="form-section">
      <div><p class="eyebrow">Опт</p><h2>Оптовая корзина</h2></div>
      <div class="form-grid two">
        <div class="field">
          <label class="field-label" for="wholesale_min_total">Минимальная сумма опта, ₽</label>
          <input class="input" id="wholesale_min_total" name="wholesale_min_total" type="number" min="0" step="1" inputmode="numeric" value="${a(wholesale.min_total)}" />
        </div>
        <div class="field">
          <label class="field-label" for="wholesale_fallback_percent">Автоопт, % от розницы</label>
          <input class="input" id="wholesale_fallback_percent" name="wholesale_fallback_percent" type="number" min="1" max="100" step="1" inputmode="numeric" value="${a(wholesale.fallback_percent)}" />
          <div class="field-hint">Используется, если у товара не задана оптовая цена.</div>
        </div>
      </div>
    </section>

    <div class="form-actions sticky-actions">
      <button type="submit" class="btn btn-primary btn-lg">${icon('check')}<span>Сохранить настройки</span></button>
    </div>
  </form>`;
}

function adminDataHtml() {
  return `<div class="form-stack">
    <section class="form-section">
      <div><p class="eyebrow">Данные</p><h2>Экспорт каталога и настроек</h2></div>
      <p class="muted">Скачайте JSON с брендом, контактами, категориями, товарами и условиями. Удобно для резервной копии или переноса между окружениями.</p>
      <div class="row-actions"><button type="button" class="btn btn-primary" data-action="admin-export">${icon('download')}<span>Скачать JSON</span></button></div>
    </section>

    <section class="form-section danger-section">
      <div><p class="eyebrow">Сброс</p><h2>Вернуть демо-данные</h2></div>
      <p class="muted">Каталог, категории и настройки вернутся к белым заглушкам шаблона. Оформленные заказы сохранятся.</p>
      <div class="row-actions"><button type="button" class="btn btn-danger" data-action="admin-reset-demo">${icon('refresh')}<span>Сбросить к демо-данным</span></button></div>
    </section>

    <section class="form-section">
      <div><p class="eyebrow">Служебное</p><h2>Доступ и окружение</h2></div>
      <ul class="facts-list">
        <li><span>Ваш Telegram ID</span><strong>${state.me.id}</strong></li>
        <li><span>Режим авторизации</span><strong>${state.me.dev ? 'DEV: initData не проверяется' : 'Telegram initData'}</strong></li>
        <li><span>Права</span><strong>Администратор</strong></li>
        <li><span>Заказы</span><strong>Хранятся на сервере (БД)</strong></li>
      </ul>
    </section>
  </div>`;
}

const CATEGORY_ICONS = [
  ['box', 'Коробка'],
  ['device', 'Устройство'],
  ['drop', 'Капля'],
  ['leaf', 'Лист'],
  ['star', 'Звезда'],
  ['tag', 'Ярлык'],
  ['flame', 'Огонь'],
  ['gift', 'Подарок'],
  ['layers', 'Слои'],
  ['grid', 'Сетка'],
  ['sparkles', 'Искры'],
  ['heart', 'Сердце'],
];

export function productFormModalHtml(product = null) {
  const categories = state.admin.data.categories || [];
  const popular = product ? Number(product.popular) || 0 : 50;
  const selectedCategory = product ? Number(product.category_id) : Number(categories[0]?.id) || 0;
  return `<div class="modal-backdrop" data-action="close-modal-backdrop">
    <section class="modal form-modal" role="dialog" aria-modal="true" aria-labelledby="product-form-title">
      <button type="button" class="modal-close" data-action="close-modal" aria-label="Закрыть">${icon('close')}</button>
      <div class="modal-body">
        <p class="eyebrow">Каталог</p>
        <h2 id="product-form-title">${product ? 'Редактировать товар' : 'Новый товар'}</h2>
        <form id="product-form" class="form-stack" data-product-id="${product?.id ?? ''}" novalidate>
          <div class="form-grid two">
            <div class="field span-2">
              <label class="field-label" for="product-title">Название *</label>
              <input class="input" id="product-title" name="title" type="text" value="${a(product?.title || '')}" placeholder="Например, Товар 01" autocomplete="off" />
            </div>
            <div class="field">
              <label class="field-label" for="product-category">Категория *</label>
              <select class="select" id="product-category" name="category_id">
                ${categories
                  .map(
                    (category) =>
                      `<option value="${category.id}" ${selectedCategory === category.id ? 'selected' : ''}>${e(category.title)}${category.is_active ? '' : ' (скрыта)'}</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div class="field">
              <label class="field-label" for="product-popular">Популярность: <output id="product-popular-out" for="product-popular">${popular}</output></label>
              <input class="range" id="product-popular" name="popular" type="range" min="0" max="100" step="1" value="${popular}" />
            </div>
            <div class="field">
              <label class="field-label" for="product-price">Розничная цена, ₽ *</label>
              <input class="input" id="product-price" name="price" type="number" min="0" step="1" inputmode="numeric" value="${product ? a(product.price) : ''}" placeholder="990" />
            </div>
            <div class="field">
              <label class="field-label" for="product-wholesale">Оптовая цена, ₽</label>
              <input class="input" id="product-wholesale" name="wholesale_price" type="number" min="0" step="1" inputmode="numeric" value="${product && product.wholesale_price_raw != null ? a(product.wholesale_price_raw) : ''}" placeholder="Авто: ${state.settings.wholesale.fallback_percent}% от розницы" />
              <div class="field-hint">Оставьте пустым — рассчитаем автоматически.</div>
            </div>
            <div class="field span-2">
              <label class="field-label" for="product-tagline">Короткая подпись</label>
              <input class="input" id="product-tagline" name="tagline" type="text" value="${a(product?.tagline || '')}" placeholder="Одна строка для карточки товара" autocomplete="off" />
            </div>
            <div class="field span-2">
              <label class="field-label" for="product-description">Описание</label>
              <textarea class="textarea" id="product-description" name="description" rows="4" placeholder="Расскажите о товаре">${e(product?.description || '')}</textarea>
            </div>
            <div class="field span-2">
              <label class="field-label" for="product-image-url">Изображение</label>
              <div class="image-preview" id="product-image-preview">${adminImagePreviewHtml(product?.image_url || '')}</div>
              <div class="input-with-button">
                <input class="input" id="product-image-url" name="image_url" type="text" value="${a(product?.image_url || '')}" placeholder="https://… или загрузите файл" autocomplete="off" />
                <button type="button" class="btn btn-ghost btn-sm" data-action="trigger-upload">${icon('upload')}<span>Загрузить</span></button>
                <input type="file" id="product-image-file" accept="image/png,image/jpeg,image/webp,image/gif" hidden />
              </div>
              <div class="field-hint">JPG, PNG, WebP или GIF. Файл сохраняется в папку uploads на сервере.</div>
            </div>
            <label class="checkbox-row span-2" for="product-in-stock">
              <input type="checkbox" id="product-in-stock" name="in_stock" ${product ? (product.in_stock ? 'checked' : '') : 'checked'} />
              <span>В наличии</span>
            </label>
          </div>
          <div class="modal-form-actions">
            <button type="button" class="btn btn-ghost" data-action="close-modal">Отмена</button>
            <button type="submit" class="btn btn-primary">${product ? 'Сохранить изменения' : 'Добавить товар'}</button>
          </div>
        </form>
      </div>
    </section>
  </div>`;
}

export function categoryFormModalHtml(category = null) {
  const icons = [...CATEGORY_ICONS];
  if (category && !icons.some(([name]) => name === category.icon)) {
    icons.push([category.icon, category.icon]);
  }
  return `<div class="modal-backdrop" data-action="close-modal-backdrop">
    <section class="modal form-modal form-modal-sm" role="dialog" aria-modal="true" aria-labelledby="category-form-title">
      <button type="button" class="modal-close" data-action="close-modal" aria-label="Закрыть">${icon('close')}</button>
      <div class="modal-body">
        <p class="eyebrow">Каталог</p>
        <h2 id="category-form-title">${category ? 'Редактировать категорию' : 'Новая категория'}</h2>
        <form id="category-form" class="form-stack" data-category-id="${category?.id ?? ''}" novalidate>
          <div class="form-grid two">
            <div class="field span-2">
              <label class="field-label" for="category-title">Название *</label>
              <input class="input" id="category-title" name="title" type="text" value="${a(category?.title || '')}" placeholder="Например, Категория 1" autocomplete="off" />
            </div>
            <div class="field">
              <label class="field-label" for="category-slug">Slug</label>
              <input class="input" id="category-slug" name="slug" type="text" value="${a(category?.slug || '')}" placeholder="category-1" autocomplete="off" />
              <div class="field-hint">${category ? 'Оставьте как есть или измените.' : 'Пусто — сгенерируем автоматически.'} Латиница, цифры, дефис.</div>
            </div>
            <div class="field">
              <label class="field-label" for="category-icon">Иконка</label>
              <select class="select" id="category-icon" name="icon">
                ${icons
                  .map(
                    ([name, label]) =>
                      `<option value="${a(name)}" ${(category?.icon || 'box') === name ? 'selected' : ''}>${e(label)}</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div class="field">
              <label class="field-label" for="category-sort">Порядок</label>
              <input class="input" id="category-sort" name="sort_order" type="number" min="0" step="1" inputmode="numeric" value="${category ? a(category.sort_order) : 0}" />
            </div>
            <label class="checkbox-row" for="category-active">
              <input type="checkbox" id="category-active" name="is_active" ${!category || category.is_active ? 'checked' : ''} />
              <span>Показывать в витрине</span>
            </label>
          </div>
          <div class="modal-form-actions">
            <button type="button" class="btn btn-ghost" data-action="close-modal">Отмена</button>
            <button type="submit" class="btn btn-primary">${category ? 'Сохранить' : 'Добавить категорию'}</button>
          </div>
        </form>
      </div>
    </section>
  </div>`;
}
