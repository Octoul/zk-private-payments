const cop = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct1 = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const USDC_UNIT = 10_000_000n;
const RATE_SCALE = 100n;

export const fmtCop = (v: bigint | number) => cop.format(typeof v === "bigint" ? Number(v) : v);
export const fmtPct = (v: number) => `${pct1.format(v)}%`;

/** USDC in stroops (7 decimals) to "40.106,10". */
export const fmtUsdc = (stroops: bigint) => usd2.format(Number(stroops) / 1e7);
export const fmtUsdcNumber = (v: number) => usd2.format(v);

/** Exact 7-decimal USDC, "40.106,0975609". */
export function fmtUsdcExact(stroops: bigint): string {
  const neg = stroops < 0n;
  const abs = neg ? -stroops : stroops;
  const int = abs / USDC_UNIT;
  const frac = (abs % USDC_UNIT).toString().padStart(7, "0");
  return `${neg ? "-" : ""}${cop.format(Number(int))},${frac}`;
}

/** Rate in COP cents per USD (410000) to "4.100,00". */
export const fmtRate = (rate: bigint) => usd2.format(Number(rate) / 100);

/** Same rounding as the contract: total COP * 1e7 * 100 / rate, floored. */
export const copToUsdc = (totalCop: bigint, rate: bigint) => (totalCop * USDC_UNIT * RATE_SCALE) / rate;

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const timeFmt = new Intl.DateTimeFormat("es-CO", { hour: "2-digit", minute: "2-digit", hour12: false });
const timeSecFmt = new Intl.DateTimeFormat("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

export const fmtDate = (unix: bigint | number) => {
  const d = new Date(Number(unix) * 1000);
  return `${String(d.getDate()).padStart(2, "0")} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
export const fmtTime = (unix: bigint | number) => timeFmt.format(new Date(Number(unix) * 1000));
export const fmtDateTime = (unix: bigint | number) => `${fmtDate(unix)} · ${timeFmt.format(new Date(Number(unix) * 1000))}`;
export const fmtDateTimeSec = (unix: bigint | number) => `${fmtDate(unix)} · ${timeSecFmt.format(new Date(Number(unix) * 1000))}`;

export const short = (s: string, head = 4, tail = 4) => (s.length <= head + tail + 1 ? s : `${s.slice(0, head)}…${s.slice(-tail)}`);
export const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** Parses "164.435.000" or "164435000" into an integer; empty or invalid gives null. */
export function parseIntLoose(text: string): bigint | null {
  const digits = text.replace(/[.\s]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  return BigInt(digits);
}

const mill = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
const mill1 = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const mill2 = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** COP as "48.000 M" (millions), one decimal below 1.000 M ("164,4 M"). */
export function fmtCopM(cop: number): string {
  const m = cop / 1e6;
  if (Math.abs(m) >= 1000) return `${mill.format(m)} M`;
  if (Math.abs(m) >= 1) return `${mill1.format(m)} M`;
  return cop === 0 ? "0" : mill.format(cop);
}

/** USD/USDC as "11,71 M" or "40.106". */
export function fmtUsdM(usd: number): string {
  if (Math.abs(usd) >= 1e6) return `${mill2.format(usd / 1e6)} M`;
  return mill.format(usd);
}

/**
 * Testnet stroops of the credit to full-scale figures: the credit moves 1/scale_div of real
 * amounts, so on-chain USDC * scale_div is the real USDC and * TRM the real COP.
 */
export function creditScale(stroops: bigint, rate: bigint, scaleDiv: number) {
  const usd = (Number(stroops) / 1e7) * scaleDiv;
  return { usd, cop: (usd * Number(rate)) / 100 };
}

/** Full-scale COP typed by the user to testnet stroops of the credit (contract rounding: floor). */
export const copToCreditStroops = (cop: bigint, rate: bigint, scaleDiv: number) =>
  (cop * USDC_UNIT * RATE_SCALE) / rate / BigInt(scaleDiv);
