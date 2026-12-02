import type { Currency } from './types';

export const formatMoney = (value: number, currency: Currency = 'USD') =>
  new Intl.NumberFormat(currency === 'CRC' ? 'es-CR' : 'en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: currency === 'CRC' ? 0 : 2,
    maximumFractionDigits: currency === 'CRC' ? 0 : 2,
  }).format(value);

export const formatWeight = (g: number) => (g >= 1000 ? `${g / 1000}kg` : `${g}g`);

export const escapeHtml = (s: string) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
