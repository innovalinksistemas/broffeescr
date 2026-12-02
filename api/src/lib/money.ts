export type Currency = 'USD' | 'CRC';
export type Market = 'national' | 'international';

/** Costa Rica = nacional (CRC, SINPE). Cualquier otro país = internacional (USD, PayPal). */
export const marketForCountry = (country: string): Market => (country === 'CR' ? 'national' : 'international');
export const currencyForMarket = (market: Market): Currency => (market === 'national' ? 'CRC' : 'USD');

// Los montos se suman en unidades mínimas (centavos de USD, colones enteros) para evitar errores de coma flotante.
const factor = (currency: Currency) => (currency === 'USD' ? 100 : 1);
export const toMinor = (value: number, currency: Currency) => Math.round(Number(value) * factor(currency));
export const fromMinor = (minor: number, currency: Currency) => minor / factor(currency);

/** Formato que espera PayPal: "12.50". */
export const paypalAmount = (value: number) => value.toFixed(2);
