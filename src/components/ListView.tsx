import { BadgeCheck, BadgeX, CircleDashed, Stamp } from "lucide-react";
import type { Stage } from "../App.js";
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

export function ListView({ acta, stage, onOpen }: { acta: ActaState | null; stage: Stage; onOpen: () => void }) {
  const m = acta?.milestone;
  // Only documents that live in the public record are listed: today, Acta 3.
  const counts: Record<Exclude<Stage, "todas">, number> = { oferta: 0, actas: 1, ordenes: 0, liquidacion: 0 };
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const showActa = stage === "todas" || stage === "actas";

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
                <ActaRow acta={acta} onOpen={onOpen} />
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3}>Total</td>
                  <td className="num">{acta?.invoice ? fmtCop(acta.invoice.total) : "0"}</td>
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
