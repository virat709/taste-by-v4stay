import { describe, it, expect } from 'vitest';
import {
  generateTableToken,
  generateIntegrationKey,
  normalizeImageUrl,
  escapeHtml,
  currencyToIsoCode,
  getLocalDateKey,
} from '../utils';

describe('utils — tokens, URLs, escaping, and currency', () => {
  it('generates unique URL-safe table tokens', () => {
    const a = generateTableToken();
    const b = generateTableToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(a).not.toBe(b);
  });

  it('generates integration keys with uid prefix and random suffix', () => {
    const key = generateIntegrationKey('abc123456');
    expect(key).toMatch(/^DP-ABC123-[A-Za-z0-9_-]{16}$/);
  });

  it('normalizes Google Drive, Dropbox, bare domains, and blocks javascript: URLs', () => {
    expect(normalizeImageUrl('https://drive.google.com/file/d/FILE123/view?usp=sharing'))
      .toBe('https://drive.google.com/thumbnail?id=FILE123&sz=w1000');
    expect(normalizeImageUrl('https://www.dropbox.com/s/abc/photo.jpg?dl=0'))
      .toBe('https://www.dropbox.com/s/abc/photo.jpg?raw=1');
    expect(normalizeImageUrl('cdn.example.com/dish.webp'))
      .toBe('https://cdn.example.com/dish.webp');
    expect(normalizeImageUrl('//cdn.example.com/dish.png'))
      .toBe('https://cdn.example.com/dish.png');
    expect(normalizeImageUrl('data:image/png;base64,AAA'))
      .toBe('data:image/png;base64,AAA');
    expect(normalizeImageUrl('javascript:alert(1)')).toBe('');
  });

  it('escapes HTML special characters in untrusted text', () => {
    expect(escapeHtml('<img src=x onerror="alert(1)">'))
      .toBe('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  });

  it('maps display currency symbols to ISO-4217 codes', () => {
    expect(currencyToIsoCode('₹')).toBe('INR');
    expect(currencyToIsoCode('$')).toBe('USD');
    expect(currencyToIsoCode('€')).toBe('EUR');
    expect(currencyToIsoCode('AED')).toBe('AED');
  });

  it('formats local date keys as YYYY-MM-DD', () => {
    expect(getLocalDateKey(new Date(2026, 11, 19))).toBe('2026-12-19');
  });
});
