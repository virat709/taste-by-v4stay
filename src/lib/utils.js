// Shared pure utilities: secure tokens, URL normalization, HTML escaping,
// currency mapping, and local-timezone date keys.

const URL_SAFE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function randomString(length) {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    throw new Error('Secure random generator is unavailable in this environment.');
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += URL_SAFE_CHARS[bytes[i] % URL_SAFE_CHARS.length];
  }
  return out;
}

/**
 * Generates an unguessable URL-safe table access token (132+ bits of entropy).
 */
export function generateTableToken() {
  return randomString(24);
}

/**
 * Generates a cryptographically random V4Stay hotel integration key.
 */
export function generateIntegrationKey(uid = '') {
  const prefix = uid ? uid.slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X') : 'HOTEL';
  return `DP-${prefix}-${randomString(16)}`;
}

/**
 * Normalizes any user-pasted image URL so valid images render instead of coming up blank:
 * - trims whitespace
 * - converts Google Drive share links to direct thumbnail URLs
 * - converts Dropbox share links (?dl=0) to direct image URLs (?raw=1)
 * - upgrades protocol-relative URLs (//...) to https://
 * - prepends https:// if the user omitted the protocol (e.g. "images.example.com/a.jpg")
 * - preserves data:image/*, blob:, http://, https://, and same-origin /paths
 */
export function normalizeImageUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  let url = rawUrl.trim();
  if (!url) return '';

  // Block dangerous non-image schemes while accepting standard web/data/blob URLs
  const lower = url.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:')) return '';
  if (lower.startsWith('data:')) {
    return lower.startsWith('data:image/') ? url : '';
  }
  if (lower.startsWith('blob:') || (url.startsWith('/') && !url.startsWith('//'))) {
    return url;
  }

  if (url.startsWith('//')) {
    url = `https:${url}`;
  } else if (!/^https?:\/\//i.test(url)) {
    url = `https://${url}`;
  }

  // Convert common cloud-drive share pages into direct image URLs
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();

    if (host === 'drive.google.com') {
      const fileMatch = parsed.pathname.match(/\/file\/d\/([^/]+)/);
      const id = fileMatch?.[1] || parsed.searchParams.get('id');
      if (id) {
        return `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w1000`;
      }
    }

    if (host === 'www.dropbox.com' || host === 'dropbox.com') {
      parsed.searchParams.delete('dl');
      parsed.searchParams.set('raw', '1');
      return parsed.toString();
    }

    return parsed.toString();
  } catch {
    return url;
  }
}

/**
 * Escapes untrusted text before interpolating into HTML (receipts, kitchen tickets).
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const CURRENCY_OPTIONS = [
  { symbol: '₹', code: 'INR', label: 'INR (₹) — Indian Rupee' },
  { symbol: '$', code: 'USD', label: 'USD ($) — US Dollar' },
  { symbol: '€', code: 'EUR', label: 'EUR (€) — Euro' },
  { symbol: '£', code: 'GBP', label: 'GBP (£) — British Pound' },
  { symbol: 'AED', code: 'AED', label: 'AED — UAE Dirham' },
  { symbol: 'SGD', code: 'SGD', label: 'SGD — Singapore Dollar' },
  { symbol: 'AUD', code: 'AUD', label: 'AUD — Australian Dollar' },
];

/**
 * Maps a display currency symbol or code to a valid 3-letter ISO-4217 code
 * required by Razorpay and UPI deep links.
 */
export function currencyToIsoCode(currency) {
  const raw = String(currency || '').trim();
  if (!raw) return 'INR';
  const upper = raw.toUpperCase();
  const map = {
    '₹': 'INR',
    'RS': 'INR',
    'RS.': 'INR',
    'INR': 'INR',
    '$': 'USD',
    'US$': 'USD',
    'USD': 'USD',
    '€': 'EUR',
    'EUR': 'EUR',
    '£': 'GBP',
    'GBP': 'GBP',
    'AED': 'AED',
    'DH': 'AED',
    'SGD': 'SGD',
    'S$': 'SGD',
    'AUD': 'AUD',
    'A$': 'AUD',
  };
  if (map[upper]) return map[upper];
  if (/^[A-Z]{3}$/.test(upper)) return upper;
  return 'INR';
}

/**
 * Local-timezone YYYY-MM-DD key so IST midnight (00:00-05:30) stays on the right day.
 */
export function getLocalDateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getStartOfToday(now = new Date()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d;
}
