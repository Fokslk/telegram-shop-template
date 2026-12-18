import { getInitData } from './telegram.js';

export class ApiError extends Error {
  constructor(message, status = 0, detail = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

function extractMessage(detail) {
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    if (typeof detail.message === 'string' && detail.message.trim()) return detail.message;
    return JSON.stringify(detail);
  }
  if (Array.isArray(detail) && detail.length) {
    const first = detail[0];
    const raw = String(first?.msg || 'Проверьте заполнение полей');
    return raw.replace(/^Value error,\s*/i, '');
  }
  return '';
}

function authHeaders() {
  const headers = {};
  const initData = getInitData();
  if (initData) headers['X-Telegram-Init-Data'] = initData;
  return headers;
}

export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = authHeaders();
  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, { method, headers, body: payload });
  } catch {
    throw new ApiError('Нет связи с сервером. Проверьте подключение и попробуйте ещё раз.', 0);
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else {
    try {
      data = await response.text();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const detail = data && typeof data === 'object' ? data.detail : null;
    let message = extractMessage(detail);
    if (!message && response.status === 401) message = 'Откройте приложение через Telegram-бота';
    if (!message && response.status === 403) message = 'Недостаточно прав для этого действия';
    if (!message && response.status === 404) message = 'Данные не найдены';
    if (!message && response.status >= 500) message = 'Ошибка на сервере. Попробуйте позже';
    throw new ApiError(message || 'Не удалось выполнить запрос', response.status, detail);
  }

  return data;
}

export async function apiDownload(path) {
  let response;
  try {
    response = await fetch(path, { headers: authHeaders() });
  } catch {
    throw new ApiError('Нет связи с сервером. Проверьте подключение.', 0);
  }
  if (!response.ok) {
    let message = 'Не удалось скачать файл';
    try {
      const data = await response.json();
      message = extractMessage(data?.detail) || message;
    } catch {
      /* ignore */
    }
    throw new ApiError(message, response.status);
  }
  return response.blob();
}
