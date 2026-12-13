import { useMemo, useState } from "react";
import {
  CircleCheck, CircleDashed, CircleX, FileUp, Loader, Lock, ShieldCheck, ShieldX, TrendingUp,
} from "lucide-react";
import { ACTA, DEFAULT_PRICE, DEFAULT_QTY, ITEMS, PEOPLE } from "../octoul/catalog.js";
import { describeError, MILESTONE_ID, sha256, simulateSubmit, submitInvoice, type ActaState } from "../octoul/chain.js";
import type { DemoAccounts } from "../octoul/demo-accounts.js";
import type { Derived } from "../octoul/derive.js";
import { copToUsdc, fmtCop, fmtUsdc, parseIntLoose } from "../octoul/format.js";
import { ProofError, proveFairPrice, toContractProof, type ProveStage } from "../zk/prove.js";
import { Modal, TxLink } from "./bits.js";

export type BlockedAttempt = { id: number; kind: "inflated" | "cap"; title: string; detail: string; at: number };

type Phase = "artifacts" | "witness" | "proof" | "simulate" | "send" | "done";
const PHASES: { key: Phase; label: string }[] = [
  { key: "artifacts", label: "Cargando el circuito de verificación" },
  { key: "witness", label: "Calculando con tus precios, solo en este navegador" },
  { key: "proof", label: "Generando la verificación de precios" },
  { key: "simulate", label: "Comprobando con el contrato del proyecto" },
  { key: "send", label: "Firmando como Contratista y registrando" },
  { key: "done", label: "Registrado en el registro público" },
];

type Run = {
  phase: Phase;
  failed?: { phase: Phase; title: string; message: string; detail?: string };
  hash?: string;
  proofMs?: number;
  inflated: boolean;
};

export function Compose(props: {
  acta: ActaState;
  d: Derived;
  accounts: DemoAccounts;
  onDone: (hash?: string) => void;
  onBlocked: (b: Omit<BlockedAttempt, "id" | "at">) => void;
  onHold: (hold: boolean) => void;
}) {
  const { d } = props;
  const [qty, setQty] = useState(DEFAULT_QTY.map((v) => fmtCop(v)));
  const [price, setPrice] = useState(DEFAULT_PRICE.map((v) => fmtCop(v)));
  const [inflate, setInflate] = useState(false);
  const [inflated, setInflated] = useState("200.000.000");
  const [run, setRun] = useState<Run | null>(null);

  const rows = useMemo(
    () =>
      ITEMS.map((_, i) => {
        const q = parseIntLoose(qty[i] ?? "");
        const p = parseIntLoose(price[i] ?? "");
        const cap = d.caps[i] ?? 0n;
        const cert = d.cert[i] ?? 0n;
        const qOk = q !== null && q <= cert;
        const pOk = p !== null && p <= cap;
        return { q, p, cap, cert, qOk, pOk, line: q !== null && p !== null ? q * p : null };
      }),
    [qty, price, d.caps, d.cert],
  );
  const valid = rows.every((r) => r.q !== null && r.p !== null);
  const honestTotal = rows.reduce((s, r) => s + (r.line ?? 0n), 0n);
  const inflatedTotal = parseIntLoose(inflated) ?? 0n;
  const presented = inflate ? inflatedTotal : honestTotal;
  const allOk = rows.every((r) => r.qOk && r.pOk);
  const busy = run !== null && !run.failed && run.phase !== "done";

  async function present() {
    if (!valid) return;
    const isInflated = inflate && inflatedTotal !== honestTotal;
    props.onHold(true);
    setRun({ phase: "artifacts", inflated: isInflated });
    const set = (patch: Partial<Run>) => setRun((r) => (r ? { ...r, ...patch } : r));
    let phase: Phase = "artifacts";
    try {
      const { proof, ms } = await proveFairPrice(
        {
          total: honestTotal,
          markupBps: d.m.markup_bps,
          milestoneId: MILESTONE_ID,
          refPrice: d.m.ref_price,
          certQty: d.m.cert_qty,
          qty: rows.map((r) => Number(r.q)),
          price: rows.map((r) => r.p as bigint),
        },
        (stage: ProveStage) => {
          phase = stage;
          set({ phase: stage });
        },
      );
      phase = "simulate";
      set({ phase, proofMs: ms });
      const args = {
        milestone_id: MILESTONE_ID,
        total: isInflated ? inflatedTotal : honestTotal,
        proof: toContractProof(proof),
        doc_hash: await sha256(`${ACTA.doc} / v${d.version + 1} / total ${isInflated ? inflatedTotal : honestTotal}`),
      };
      try {
        await simulateSubmit(args, props.accounts.contractor);
      } catch (error) {
        const e = describeError(error);
        if (isInflated) {
          props.onBlocked({
            kind: "inflated",
            title: `Cobro inflado a ${fmtCop(inflatedTotal)} COP`,
            detail: e.message,
          });
          set({ failed: { phase, title: "Intento bloqueado", message: e.message, detail: "No se envió nada y los fondos no se movieron." } });
          return;
        }
        throw error;
      }
      if (isInflated) {
        set({ failed: { phase, title: "Comprobación inesperada", message: "El contrato aceptó la simulación del cobro inflado; no se envía." } });
        return;
      }
      phase = "send";
      set({ phase });
      const tx = await submitInvoice(props.accounts, args);
      set({ phase: "done", hash: tx.hash });
      props.onDone(tx.hash);
    } catch (error) {
      if (error instanceof ProofError) {
        // The circuit refuses to produce a verification when a price or quantity exceeds what was agreed.
        props.onBlocked({
          kind: "cap",
          title: `Cobro por ${fmtCop(presented)} COP fuera de lo pactado`,
          detail: "No se pudo generar la verificación: un precio o una cantidad supera su tope.",
        });
        set({
          failed: {
            phase,
            title: "Intento bloqueado",
            message: "No se pudo generar la verificación: un precio o una cantidad supera su tope.",
            detail: "Nada salió de este navegador.",
          },
        });
        return;
      }
      const e = describeError(error);
      set({ failed: { phase, title: "No se pudo presentar", message: e.message, detail: e.detail } });
    }
  }

  const close = () => {
    setRun(null);
    props.onHold(false);
  };

  return (
    <section className="compose" aria-labelledby="compose-t" data-testid="compose">
      <div className="panel-h">
        <h3 id="compose-t"><FileUp />Presentar versión {d.version + 1} del acta</h3>
        <span className="note"><Lock />Tus cantidades y precios unitarios se usan solo en este navegador. La red recibe el total y la verificación.</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Ítem</th><th className="num">Tope de precio</th><th className="num">Certificada</th>
              <th className="num">Cantidad a cobrar</th><th className="num">Tu precio unitario</th><th className="num">Subtotal</th><th>Verificación</th>
            </tr>
          </thead>
          <tbody>
            {ITEMS.map((it, i) => {
              const r = rows[i]!;
              const ok = r.qOk && r.pOk;
              return (
                <tr key={it.name}>
                  <td><b style={{ fontWeight: 500 }}>{it.name}</b><small>{it.unit} · {it.note}</small></td>
                  <td className="num">{fmtCop(r.cap)}<small>ref. {fmtCop(d.m.ref_price[i] ?? 0n)}</small></td>
                  <td className="num">{fmtCop(r.cert)}</td>
                  <td className="num">
                    <input
                      className={`cell${r.q !== null && !r.qOk ? " bad" : ""}`}
                      inputMode="numeric"
                      aria-label={`Cantidad de ${it.name}`}
                      value={qty[i]}
                      disabled={busy}
                      onChange={(e) => setQty((v) => v.map((x, j) => (j === i ? e.target.value : x)))}
                      onBlur={() => r.q !== null && setQty((v) => v.map((x, j) => (j === i ? fmtCop(r.q!) : x)))}
                    />
                  </td>
                  <td className="num">
                    <span className="inwrap">
                      <Lock />
                      <input
                        className={`cell${r.p !== null && !r.pOk ? " bad" : ""}`}
                        inputMode="numeric"
                        aria-label={`Precio unitario de ${it.name}`}
                        value={price[i]}
                        disabled={busy}
                        onChange={(e) => setPrice((v) => v.map((x, j) => (j === i ? e.target.value : x)))}
                        onBlur={() => r.p !== null && setPrice((v) => v.map((x, j) => (j === i ? fmtCop(r.p!) : x)))}
                      />
                    </span>
                  </td>
                  <td className="num">{r.line !== null ? fmtCop(r.line) : "…"}</td>
                  <td>
                    {r.q === null || r.p === null ? (
                      <span className="check edge"><CircleDashed />Incompleto</span>
                    ) : ok ? (
                      <span className="check"><CircleCheck />Cumple</span>
                    ) : (
                      <span className="check bad"><CircleX />{!r.pOk ? "Precio sobre el tope" : "Supera lo certificado"}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className={`inflate${inflate ? " on" : ""}`}>
        <label className="switch">
          <input type="checkbox" checked={inflate} onChange={(e) => setInflate(e.target.checked)} disabled={busy} data-testid="inflate-toggle" />
          <span className="tr" aria-hidden="true" />
          <TrendingUp className="ic-sm" />Intentar cobrar de más
        </label>
        {inflate ? (
          <>
            <label className="f">
              Total presentado
              <input className="cell" inputMode="numeric" value={inflated} onChange={(e) => setInflated(e.target.value)} aria-label="Total inflado" disabled={busy} />
              COP
            </label>
            <span className="hint">Demostración: se presenta un total mayor que la suma de los ítems.</span>
          </>
        ) : (
          <span className="hint">Modo demostración para ver cómo el contrato bloquea un cobro mayor al pactado.</span>
        )}
      </div>
      <div className="compose-foot">
        <div className="totals">
          <div className={inflate ? "strike" : ""}><small>Total de los ítems</small><b>{fmtCop(honestTotal)}<span>COP</span></b></div>
          {inflate ? <div className="inflated"><small>Total presentado</small><b>{fmtCop(inflatedTotal)}<span>COP</span></b></div> : null}
          <div><small>Pago al aprobar</small><b>{fmtUsdc(copToUsdc(presented, d.m.rate))}<span>USDC</span></b></div>
          <div><small>Máximo del acta</small><b>{fmtCop(d.maxTotal)}<span>COP</span></b></div>
        </div>
        <div className="compose-actions">
          <div className="lockline wide"><Lock />{allOk ? "4 de 4 ítems dentro de lo pactado" : "Hay ítems fuera de lo pactado"}</div>
          <button className={`btn ${inflate ? "danger" : "primary"}`} onClick={() => void present()} disabled={!valid || busy} data-testid="present">
            {busy ? <Loader className="spin" /> : <ShieldCheck />}Generar verificación y presentar
          </button>
        </div>
      </div>

      {run ? <ProgressModal run={run} onClose={busy ? undefined : close} /> : null}
    </section>
  );
}

function ProgressModal({ run, onClose }: { run: Run; onClose?: () => void }) {
  const idx = PHASES.findIndex((p) => p.key === (run.failed?.phase ?? run.phase));
  const steps = run.inflated ? PHASES.filter((p) => p.key !== "send" && p.key !== "done") : PHASES;
  return (
    <Modal
      title={run.inflated ? "Presentar cobro inflado" : `Presentar acta como ${PEOPLE.contractor.label}`}
      labelId="m-progress-t"
      onClose={onClose}
      footer={onClose ? <button className="btn" onClick={onClose} data-testid="progress-close">Cerrar</button> : undefined}
    >
      <ol className="steps" data-testid="progress">
        {steps.map((p) => {
          const i = PHASES.findIndex((x) => x.key === p.key);
          const failed = run.failed && i === idx;
          const done = run.phase === "done" || i < idx;
          const now = !run.failed && i === idx && run.phase !== "done";
          return (
            <li key={p.key} className={failed ? "fail" : done ? "done" : now ? "now" : ""}>
              {failed ? <CircleX /> : done ? <CircleCheck /> : now ? <Loader className="spin" /> : <CircleDashed />}
              <span>{p.label}</span>
              <small>{p.key === "proof" && run.proofMs && (done || failed) ? `${(run.proofMs / 1000).toFixed(1)} s` : ""}</small>
            </li>
          );
        })}
      </ol>
      {run.failed ? (
        <div className="blocked" style={{ margin: "12px 0 0" }} data-testid="blocked-result">
          <div className="bh"><ShieldX />{run.failed.title}</div>
          <ul>
            <li>
              <TrendingUp />
              <div><b>{run.failed.message}</b><small>{run.failed.detail}</small></div>
              <span />
            </li>
          </ul>
        </div>
      ) : null}
      {run.phase === "done" && run.hash ? (
        <div className="result ok" data-testid="submit-ok">
          <CircleCheck />
          <div>
            <b>Acta presentada con verificación superada.</b>
            Queda en revisión de la interventoría. <TxLink hash={run.hash} label="Ver en el registro público" className="" />
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
