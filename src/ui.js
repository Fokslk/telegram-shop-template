import { icon } from './icons.js';
import { state } from './store.js';

const ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPE_MAP[ch]);
}

export const escapeAttr = escapeHtml;

export function initials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  let text = String(iso);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(text)) text += 'Z';
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return String(iso);
  try {
    return date.toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return date.toLocaleString();
  }
}

export function mediaHtml(product, compact = false) {
  const category =
    state.categories.find((c) => c.slug === product.category_slug || c.id === product.category_id) || null;
  const iconName = category?.icon || 'box';
  const variant = Math.abs(Number(product.id) || 0) % 4;
  const code = `#${String(Number(product.id) || 0).padStart(2, '0')}`;
  const image = product.image_url
    ? `<img class="media-img" src="${escapeAttr(product.image_url)}" alt="${escapeAttr(product.title || 'Товар')}" loading="lazy" decoding="async" />`
    : '';
  return `<div class="media">
    <div class="media-placeholder variant-${variant}">
      <span class="ph-icon">${icon(iconName)}</span>
      ${compact ? '' : `<span class="ph-code">${escapeHtml(code)}</span>`}
    </div>
    ${image}
  </div>`;
}

export function adminImagePreviewHtml(url) {
  const image = url
    ? `<img class="media-img" src="${escapeAttr(url)}" alt="Предпросмотр изображения" />`
    : '';
  return `<div class="media">
    <div class="media-placeholder variant-0">
      <span class="ph-icon">${icon('image')}</span>
      <span class="ph-code">Предпросмотр</span>
    </div>
    ${image}
  </div>`;
}

export async function copyText(text) {
  const value = String(text ?? '');
  if (!value) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    /* fall back to execCommand below */
  }
  try {
    const area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}
