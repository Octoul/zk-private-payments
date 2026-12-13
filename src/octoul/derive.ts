import type { ActaState, SealWithTx } from "./chain.js";
import { copToUsdc, USDC_UNIT } from "./format.js";

const BPS = 10_000n;

/** Everything the screens compute from the on-chain milestone, invoice and seals. */
export function derive(acta: ActaState) {
  const m = acta.milestone!;
  const seals = acta.seals;
  const by = (a: string) => seals.filter((s) => s.action === a);
  const submits = by("submitted");
  const rejects = by("rejected");
  const created = by("created")[0];
  const certified = by("certified").at(-1);
  const approved = by("approved").at(-1);
  const lastSubmit = submits.at(-1);
  const lastReject = rejects.at(-1);
  const markup = BigInt(m.markup_bps);

  // Price cap the circuit enforces: price * 10000 <= ref * (10000 + markup).
  const caps = m.ref_price.map((r) => (r * (BPS + markup)) / BPS);
  const cert = m.cert_qty.map((q) => BigInt(q));
  const maxValues = caps.map((c, i) => c * (cert[i] ?? 0n));
  const maxTotal = maxValues.reduce((a, b) => a + b, 0n);

  // Escrow the client deposited: the contract's ceiling_usdc, rounded up.
  const budgetSum = m.ref_price.reduce((s, r, i) => s + r * BigInt(m.budget_qty[i] ?? 0), 0n);
  const num = budgetSum * (BPS + markup) * USDC_UNIT * 100n;
  const den = BPS * m.rate;
  const depositedEscrow = (num + den - 1n) / den;
  const escrowNow = m.escrow;

  const total = acta.invoice?.total;
  const pay = total !== undefined ? copToUsdc(total, m.rate) : undefined;
  const paid = acta.invoice && acta.invoice.paid > 0n ? acta.invoice.paid : undefined;
  const refund = pay !== undefined ? depositedEscrow - pay : undefined;

  return {
    m, seals, submits, rejects, created, certified, approved, lastSubmit, lastReject,
    caps, cert, maxValues, maxTotal, depositedEscrow, escrowNow, total, pay, paid, refund,
    version: submits.length,
  };
}

export type Derived = ReturnType<typeof derive>;
export type { SealWithTx };
