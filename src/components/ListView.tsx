import { BadgeCheck, BadgeX, CircleDashed, Stamp } from "lucide-react";
import type { Stage } from "../App.js";
import type { Role } from "../octoul/demo-accounts.js";
import { ACTA, PEOPLE } from "../octoul/catalog.js";
import type { ActaState } from "../octoul/chain.js";
import { fmtCop, fmtDate, fmtUsdc } from "../octoul/format.js";
import { statusInfo } from "../octoul/status.js";
import { Bic, Pill } from "./bits.js";

const STAGES: { key: Exclude<Stage, "todas">; label: string; hash: string }[] = [
  { key: "oferta", label: "Oferta", hash: "#lista-oferta" },
  { key: "actas", label: "Actas parciales", hash: "#lista-actas" },
  { key: "ordenes", label: "Órdenes de cambio", hash: "#lista-ordenes" },
  { key: "liquidacion", label: "Liquidación", hash: "#lista-liquidacion" },
];

type Sample = {
  id: string; title: string; sub: string; stage: Exclude<Stage, "todas">; cop: number | null;
  pill: "ok" | "rev" | "rej" | "draft"; status: string; bic: Role | null;
  seal: { kind: "ok" | "part" | "none" | "rej"; title?: string; sub?: string };
};

// Example documents that show the full contract lifecycle. They are not in the public record:
// only Acta 3 is live, so these rows carry an "Ejemplo" tag and open nothing.
const SAMPLES: Sample[] = [
  { id: "OF‑001", title: "Oferta económica, paquete estructura", sub: "Precio global con APU privado", stage: "oferta", cop: 2_418_600_000, pill: "ok", status: "Sellada", bic: null, seal: { kind: "ok", title: "02 sep 2026", sub: "Andrés Rojas · Promotora" } },
  { id: "AP‑001", title: "Acta 1 · Preliminares y descapote", sub: "Hito 1 · 14.204,88 USDC pagados", stage: "actas", cop: 58_240_000, pill: "ok", status: "Aprobado", bic: null, seal: { kind: "ok", title: "08 oct 2026", sub: "Laura Méndez · Intercivil" } },
  { id: "AP‑002", title: "Acta 2 · Pantallas y excavación", sub: "Hito 2 · 23.442,68 USDC pagados", stage: "actas", cop: 96_115_000, pill: "ok", status: "Aprobado", bic: null, seal: { kind: "ok", title: "12 nov 2026", sub: "Laura Méndez · Intercivil" } },
  { id: "OC‑001", title: "Refuerzo de muro pantalla, eje C", sub: "Aditivo · solicitado por interventoría", stage: "ordenes", cop: 12_880_000, pill: "rev", status: "En revisión", bic: "client", seal: { kind: "part", title: "1 de 2 firmas", sub: "Intercivil · 09 dic" } },
  { id: "OC‑002", title: "Cambio de membrana en foso de ascensores", sub: "Deductivo · acordado en comité", stage: "ordenes", cop: -4_150_000, pill: "ok", status: "Aprobado", bic: null, seal: { kind: "ok", title: "28 nov 2026", sub: "Andrés Rojas · Promotora" } },
  { id: "LQ‑001", title: "Liquidación del contrato", sub: "Balance final y actas de recibo", stage: "liquidacion", cop: null, pill: "draft", status: "Borrador", bic: "contractor", seal: { kind: "none", sub: "Sin firmas" } },
];

export function ListView({ acta, stage, onOpen }: { acta: ActaState | null; stage: Stage; onOpen: () => void }) {
  const m = acta?.milestone;
  // Only documents that live in the public record are listed: today, Acta 3.
  const counts: Record<Exclude<Stage, "todas">, number> = { oferta: 0, actas: 1, ordenes: 0, liquidacion: 0 };
  for (const x of SAMPLES) counts[x.stage] += 1;
  const visible = SAMPLES.filter((x) => stage === "todas" || x.stage === stage);
  const before = visible.filter((x) => x.stage === "oferta" || x.stage === "actas");
  const after = visible.filter((x) => x.stage === "ordenes" || x.stage === "liquidacion");
  const liveCop = acta?.invoice ? Number(acta.invoice.total) : 0;
  const footCop = visible.reduce((a, x) => a + (x.cop ?? 0), 0) + (showActaRow(stage) ? liveCop : 0);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const showActa = visible.length > 0 || showActaRow(stage);

  return (
    <main className="view on" id="view-lista">
      <div className="tool-head">
        <h2><Stamp />Aprobaciones</h2>
      </div>

      <nav className="stages" aria-label="Etapas del contrato">
        <a href="#lista" className={`stage${stage === "todas" ? " on" : ""}`} aria-current={stage === "todas" ? "true" : undefined}>
          <span className="t"><b>Todas</b></span><span className="cnt">{total}</span>
        </a>
        {STAGES.map((s) => (
          <a key={s.key} href={s.hash} data-stage={s.key} className={`stage${stage === s.key ? " on" : ""}${counts[s.key] ? "" : " empty"}`} aria-current={stage === s.key ? "true" : undefined}>
            <span className="t"><b>{s.label}</b></span><span className="cnt">{counts[s.key]}</span>
          </a>
        ))}
      </nav>

      <div className="card">
        {showActa ? (
          <div className="table-wrap">
            <table className="list-table">
              <thead>
                <tr><th>#</th><th>Documento</th><th>Etapa</th><th className="num">Monto (COP)</th><th>Estado</th><th>Ball in Court</th><th>Sello</th></tr>
              </thead>
              <tbody>
                {before.map((x) => <SampleRow key={x.id} x={x} />)}
                {showActaRow(stage) ? <ActaRow acta={acta} onOpen={onOpen} /> : null}
                {after.map((x) => <SampleRow key={x.id} x={x} />)}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3}>Totales generales <span className="muted" style={{ fontWeight: 400 }}>· incluye ejemplos</span></td>
                  <td className="num">{fmtCop(footCop)}</td>
                  <td colSpan={3} className="muted" style={{ fontWeight: 400 }}>
                    {m && m.status === 4 && acta?.invoice ? `Pagado ${fmtUsdc(acta.invoice.paid)} USDC` : m ? `Fondos bloqueados del hito 3: ${fmtUsdc(m.escrow)} USDC` : ""}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="empty-state" data-testid="stage-empty">
            <CircleDashed />
            <b>Sin documentos en esta etapa todavía</b>
            <small>Cuando se presente un documento de {STAGES.find((s) => s.key === stage)?.label.toLowerCase()}, aparecerá aquí con sus sellos.</small>
          </div>
        )}
      </div>
      <p className="footnote"><BadgeCheck style={{ color: "var(--steel)" }} />Cada sello lleva rol, persona y fecha, y cualquier tercero lo puede verificar con el enlace del documento.</p>
    </main>
  );
}

function showActaRow(stage: Stage) {
  return stage === "todas" || stage === "actas";
}

function SampleRow({ x }: { x: Sample }) {
  return (
    <tr className="sample-row" data-testid={`sample-${x.id}`} title="Documento de ejemplo: muestra el ciclo completo del contrato. Solo el Acta 3 está en el registro público.">
      <td className="id">{x.id}</td>
      <td className="doc">
        <span className="doc-t">{x.title}<span className="tag-ej">Ejemplo</span></span>
        <small>{x.sub}</small>
      </td>
      <td>{STAGES.find((s) => s.key === x.stage)?.label}</td>
      <td className={`num${x.cop !== null && x.cop < 0 ? " neg" : ""}`}>{x.cop === null ? <span className="muted">Por calcular</span> : x.cop < 0 ? `(${fmtCop(-x.cop)})` : fmtCop(x.cop)}</td>
      <td><Pill kind={x.pill}>{x.status}</Pill></td>
      <td>{x.bic ? <Bic role={x.bic} /> : <span className="muted">Cerrado</span>}</td>
      <td><SealCell kind={x.seal.kind} title={x.seal.title} sub={x.seal.sub} /></td>
    </tr>
  );
}

function SealCell({ kind, title, sub }: { kind: "ok" | "part" | "none" | "rej"; title?: string; sub?: string }) {
  if (kind === "none") return <div className="seal none"><CircleDashed /><small>{sub}</small></div>;
  return (
    <div className={`seal${kind === "part" ? " part" : ""}`}>
      {kind === "rej" ? <BadgeX className="sv" style={{ color: "var(--rust)" }} /> : <BadgeCheck className="sv" />}
      <div><b>{title}</b><small>{sub}</small></div>
    </div>
  );
}

function ActaRow({ acta, onOpen }: { acta: ActaState | null; onOpen: () => void }) {
  const m = acta?.milestone;
  const info = statusInfo(m?.status);
  const seals = acta?.seals ?? [];
  const last = seals[seals.length - 1];
  const sub = !m ? "Hito 3 · leyendo el registro público"
    : m.status === 4 && acta?.invoice ? `Hito 3 · ${fmtUsdc(acta.invoice.paid)} USDC pagados`
    : `Hito 3 · ${fmtUsdc(m.escrow)} USDC en espera`;

  let seal: JSX.Element;
  if (!m || !last) seal = <SealCell kind="none" sub="Sin firmas" />;
  else if (m.status === 4) seal = <SealCell kind="ok" title={fmtDate(last.timestamp)} sub={`${PEOPLE.supervisor.name} · Intercivil`} />;
  else if (m.status === 3) seal = <SealCell kind="rej" title={fmtDate(last.timestamp)} sub={`Devuelta · ${seals.length} sellos`} />;
  else if (m.status === 2) seal = <SealCell kind="part" title={`${seals.length} de ${seals.length + 1} sellos`} sub="Falta interventoría" />;
  else seal = <SealCell kind="part" title={`${seals.length} sellos`} sub="Falta el contratista" />;

  return (
    <tr className="sel row-link" data-testid="acta3-row" onClick={onOpen}>
      <td className="id">{ACTA.id}</td>
      <td className="doc">
        <button type="button" className="linklike" onClick={(e) => { e.stopPropagation(); onOpen(); }}>{ACTA.title}</button>
        <small>{sub}</small>
      </td>
      <td>Actas parciales</td>
      <td className="num">{acta?.invoice ? fmtCop(acta.invoice.total) : <span className="muted">Por presentar</span>}</td>
      <td><Pill kind={info.pill}>{info.label}</Pill></td>
      <td>{info.bic ? <Bic role={info.bic} /> : <span className="muted">Cerrado</span>}</td>
      <td>{seal}</td>
    </tr>
  );
}
