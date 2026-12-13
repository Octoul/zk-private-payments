import { useState } from "react";
import {
  BadgeCheck, Check, ChevronDown, CircleCheck, CircleDashed, Clock, Cpu, Eye, EyeOff, FileUp, FileX, History, Info, Landmark, List, ArrowRight,
  Lock, MessageSquareX, MoreVertical, PenLine, RefreshCw, Ruler, Scale, ShieldCheck, ShieldX, Stamp, TrendingUp, Undo2, Wallet,
} from "lucide-react";
import { ACTA, ITEMS, PEOPLE, roleFromSymbol } from "../octoul/catalog.js";
import { contractIdOf } from "../caatinga.js";
import { EXPLORER, type ActaState, type SealWithTx } from "../octoul/chain.js";
import type { DemoAccounts, Role } from "../octoul/demo-accounts.js";
import { derive, type Derived } from "../octoul/derive.js";
import {
  fmtCop, fmtDate, fmtDateTime, fmtDateTimeSec, fmtPct, fmtRate, fmtTime, fmtUsdc, fmtUsdcExact, fmtUsdcNumber, hex, short,
} from "../octoul/format.js";
import { ACTION_LABEL, statusInfo } from "../octoul/status.js";
import { Compose, type BlockedAttempt } from "./Compose.js";
import { MILESTONE_ID } from "../octoul/chain.js";
import type { CreditState } from "../octoul/credit.js";
import { Modal, Pill, TxLink } from "./bits.js";

type Tab = "general" | "items" | "verif" | "firmas" | "history";

export function ActaView(props: {
  acta: ActaState;
  role: Role;
  accounts: DemoAccounts | null;
  baseline: Partial<Record<Role, number | null>> | null;
  blocked: BlockedAttempt[];
  refreshing: boolean;
  onRefresh: () => void;
  onSubmitted: (hash?: string) => void;
  onBlocked: (b: Omit<BlockedAttempt, "id" | "at">) => void;
  onApprove: () => Promise<boolean>;
  onReject: (text: string) => Promise<boolean>;
  freshStep: boolean;
  credit: CreditState | null;
}) {
  const { acta, role } = props;
  const [tab, setTab] = useState<Tab>("items");
  const [modal, setModal] = useState<"approve" | "reject" | null>(null);
  // Keeps the contractor form (and its progress modal) mounted after the status changes,
  // until the contractor closes the result.
  const [holdCompose, setHoldCompose] = useState(false);
  if (!acta.milestone) {
    return <div className="card empty">El hito 3 no existe todavía en el contrato. Ejecuta <code>npm run seed</code>.</div>;
  }
  const d = derive(acta);
  const st = d.m.status;
  const info = statusInfo(st);
  const canCompose = (role === "contractor" && (st === 1 || st === 3) && props.accounts !== null) || holdCompose;

  return (
    <main className="view on" id="view-acta">
      <div className={`action-strip${(role === "supervisor" && st === 2) || (role === "contractor" && (st === 1 || st === 3)) ? " mine" : ""}`} data-testid="action-strip">
        {role === "supervisor" && st === 2 ? (
          <><span className="lbl">Tu acción</span><b>Aprobar el Acta 3</b><span className="muted">Verificación superada · libera el pago al contratista</span><div className="grow" /><button className="btn primary sm" onClick={() => setModal("approve")}><PenLine />Aprobar y liberar pago</button></>
        ) : role === "contractor" && (st === 1 || st === 3) ? (
          <><span className="lbl">Tu acción</span><b>{st === 3 ? "Corregir y reenviar el Acta 3" : "Presentar el Acta 3"}</b><span className="muted">Diligencia las cantidades ejecutadas abajo</span></>
        ) : (
          <><span className="lbl">Sin acciones para ti</span><span className="muted">{info.bic ? `Ball in Court: ${PEOPLE[info.bic].label} · ${PEOPLE[info.bic].name}` : "Acta cerrada: sellada y pagada"}</span></>
        )}
      </div>
      <div className="detail-grid">
        <article className="card">
          <div className="doc-head">
            <div className="row1">
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <h2><span className="id">{ACTA.id}</span>{ACTA.title}</h2>
                  <span data-testid="status-pill" data-status={st}>
                    <Pill kind={info.pill} icon={st === 4 ? <Check /> : st === 2 ? <Clock /> : st === 3 ? <Undo2 /> : <CircleDashed />}>{info.label}</Pill>
                  </span>
                </div>
                <div className="meta">
                  <span>Periodo <b>{ACTA.period}</b></span>
                  <span>Monto <b className="num">{d.total !== undefined ? `${fmtCop(d.total)} COP` : "por presentar"}</b></span>
                  <span>
                    Ball in Court{" "}
                    {info.bic ? (
                      <b style={{ color: st === 3 ? "var(--rust-ink)" : "var(--amber-ink)" }}>{PEOPLE[info.bic].label} · {PEOPLE[info.bic].name}</b>
                    ) : (
                      <b>Cerrado</b>
                    )}
                  </span>
                  {d.version > 0 ? <span>Versión <b>{d.version}</b></span> : null}
                </div>
              </div>
              <div className="actions">
                <span className="refresh-at" title="Leído del registro público">
                  <RefreshCw className={props.refreshing ? "spin ic-sm" : "ic-sm"} />
                  {props.refreshing ? "Actualizando" : `Leído ${new Date(acta.loadedAt).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })}`}
                </span>
                <button className="btn" onClick={props.onRefresh} disabled={props.refreshing} aria-label="Actualizar"><RefreshCw />Actualizar</button>
                {role === "supervisor" && st === 2 ? (
                  <button className="btn primary mob-only" onClick={() => setModal("approve")}><PenLine />Aprobar y liberar pago</button>
                ) : null}
              </div>
            </div>
            <Flow d={d} fresh={props.freshStep} />
          </div>

          {canCompose ? (
            <Compose acta={acta} d={d} accounts={props.accounts!} onDone={props.onSubmitted} onBlocked={props.onBlocked} onHold={setHoldCompose} />
          ) : null}

          <details className="tech fold-detail" data-testid="acta-detail" open>
          <summary><List />Ver detalle del acta<small className="muted">Ítems, verificación, firmas e historial</small><ChevronDown className="chev" /></summary>
          <div className="tabs" role="tablist">
            {(
              [
                ["general", "General", Info, null],
                ["items", "Ítems", List, null],
                ["verif", "Verificación", Scale, null],
                ["firmas", "Firmas", PenLine, st === 2 ? `${d.seals.length} de ${d.seals.length + 1}` : String(d.seals.length)],
                ["history", "Change History", History, String(d.seals.length + (d.approved ? 1 : 0))],
              ] as const
            ).map(([key, label, Icon, n]) => (
              <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)} data-tab={key}>
                <Icon />{label}{n ? <span className="n">{n}</span> : null}
              </button>
            ))}
          </div>
          {tab === "general" ? <GeneralPanel d={d} /> : null}
          {tab === "items" ? <ItemsPanel d={d} /> : null}
          {tab === "verif" ? <VerifPanel d={d} acta={acta} blocked={props.blocked} /> : null}
          {tab === "firmas" ? <FirmasPanel d={d} blocked={props.blocked} /> : null}
          {tab === "history" ? <HistoryPanel d={d} blocked={props.blocked} /> : null}
          </details>
        </article>

        <Drawer d={d} acta={acta} role={role} baseline={props.baseline} onOpen={setModal} accountsReady={props.accounts !== null} credit={props.credit} />
      </div>

      {modal === "approve" ? (
        <ApproveModal d={d} onClose={() => setModal(null)} onConfirm={async () => { if (await props.onApprove()) setModal(null); }} />
      ) : null}
      {modal === "reject" ? (
        <RejectModal onClose={() => setModal(null)} onConfirm={async (text) => { if (await props.onReject(text)) setModal(null); }} />
      ) : null}
    </main>
  );
}

// ---------------------------------------------------------------------------

function Flow({ d, fresh }: { d: Derived; fresh: boolean }) {
  const st = d.m.status;
  const sub = (s?: SealWithTx) => (s ? fmtDateTime(s.timestamp) : "Pendiente");
  return (
    <ol className="flow" aria-label="Flujo de aprobación" style={{ listStyle: "none", paddingLeft: 0 }}>
      <li className={`step${d.created ? "" : " todo"}`}>
        <span className="mk"><Landmark /></span>
        <b>Fondos del hito depositados</b>
        <small>{PEOPLE.client.name} · {PEOPLE.client.org}</small>
        <small className="when">{sub(d.created)}</small>
      </li>
      <li className={`step${d.certified ? "" : " wait"}`}>
        <span className="mk"><Ruler /></span>
        <b>Cantidades certificadas</b>
        <small>{PEOPLE.supervisor.name} · Intercivil</small>
        <small className="when">{sub(d.certified)}</small>
      </li>
      {st === 2 || st === 4 ? (
        <li className="step">
          <span className="mk"><FileUp /></span>
          <b>Contratista presenta · verificación OK</b>
          <small>{PEOPLE.contractor.name} · versión {d.version}{d.rejects.length ? `, tras ${d.rejects.length} rechazo${d.rejects.length > 1 ? "s" : ""}` : ""}</small>
          <small className="when">{sub(d.lastSubmit)}</small>
        </li>
      ) : (
        <li className="step wait">
          <span className="mk"><FileUp /></span>
          <b>{st === 3 ? "Contratista corrige y presenta" : "Contratista presenta"}</b>
          <small>{PEOPLE.contractor.name} · versión {d.version + 1}</small>
          <small className="when">Pendiente</small>
        </li>
      )}
      {st === 4 ? (
        <li className={`step final done${fresh ? " fresh" : ""}`}>
          <span className="mk"><Check /></span>
          <b>Interventoría firma · pago liberado</b>
          <small>{d.paid !== undefined ? `${fmtUsdc(d.paid)} USDC al contratista` : ""}</small>
          <small className="when">{sub(d.approved)}</small>
        </li>
      ) : st === 3 ? (
        <li className="step final rej">
          <span className="mk"><MessageSquareX /></span>
          <b>Interventoría devolvió el acta</b>
          <small>Con observaciones · versión {d.version}</small>
          <small className="when">{sub(d.lastReject)}</small>
        </li>
      ) : st === 2 ? (
        <li className="step final wait">
          <span className="mk"><PenLine /></span>
          <b>Interventoría firma</b>
          <small>{PEOPLE.supervisor.name} · Intercivil</small>
          <small className="when">Pendiente</small>
        </li>
      ) : (
        <li className="step final todo">
          <span className="mk"><PenLine /></span>
          <b>Interventoría firma</b>
          <small>Después de la presentación</small>
          <small className="when">&nbsp;</small>
        </li>
      )}
    </ol>
  );
}

function GeneralPanel({ d }: { d: Derived }) {
  return (
    <div className="panel on">
      <dl className="defs">
        <div><dt>Contrato</dt><dd>OF‑001 · Paquete estructura</dd></div>
        <div><dt>Hito</dt><dd>3 de 8 · Cimentación y sótanos</dd></div>
        <div><dt>Periodo</dt><dd>{ACTA.period}</dd></div>
        <div><dt>Presentado por</dt><dd>{PEOPLE.contractor.name} · Cimientos Andinos</dd></div>
        <div><dt>Aprueba</dt><dd>{PEOPLE.supervisor.name} · Intercivil</dd></div>
        <div><dt>Cliente</dt><dd>{PEOPLE.client.name} · {PEOPLE.client.org}</dd></div>
        <div><dt>Cantidades certificadas</dt><dd>{d.certified ? `${fmtDate(d.certified.timestamp)} · Intercivil` : "Pendiente"}</dd></div>
        <div><dt>Margen pactado</dt><dd>{fmtPct(d.m.markup_bps / 100)} sobre precio de referencia</dd></div>
        <div><dt>TRM fija del hito</dt><dd className="num" style={{ textAlign: "left" }}>{fmtRate(d.m.rate)} COP/USD</dd></div>
        <div><dt>Fondos del hito</dt><dd className="num" style={{ textAlign: "left" }}>{fmtUsdc(d.depositedEscrow)} USDC</dd></div>
        <div><dt>Versión vigente</dt><dd>{d.version === 0 ? "Sin presentar" : `${d.version}${d.rejects.length ? ` · ${d.rejects.length} rechazada${d.rejects.length > 1 ? "s" : ""}` : ""}`}</dd></div>
        <div><dt>Total cobrado</dt><dd className="num" style={{ textAlign: "left" }}>{d.total !== undefined ? `${fmtCop(d.total)} COP` : "Por presentar"}</dd></div>
      </dl>
    </div>
  );
}

function ItemsPanel({ d }: { d: Derived }) {
  const submitted = d.m.status === 2 || d.m.status === 4 || (d.m.status === 3 && d.version > 0);
  return (
    <div className="panel on">
      <div className="panel-h">
        <h3>Ítems del acta</h3>
        <span className="note"><Lock />Los precios unitarios del contratista no se muestran a nadie. Se verifica que cada uno respeta su tope.</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Ítem</th><th className="num">Precio ref. · tope +{fmtPct(d.m.markup_bps / 100).replace(",0", "")}</th><th className="num">Presupuestada</th>
              <th className="num">Certificada</th><th className="num">% del presupuesto</th><th className="num">Valor máximo</th><th>Precio contratista</th><th>Verificación</th>
            </tr>
          </thead>
          <tbody>
            {ITEMS.map((it, i) => {
              const budget = d.m.budget_qty[i] ?? 0;
              const cert = d.m.cert_qty[i] ?? 0;
              const pct = budget ? (cert / budget) * 100 : 0;
              return (
                <tr key={it.name}>
                  <td><b style={{ fontWeight: 500 }}>{it.name}</b><small>{it.unit} · {it.note}</small></td>
                  <td className="num">{fmtCop(d.m.ref_price[i] ?? 0n)}<small>tope {fmtCop(d.caps[i] ?? 0n)}</small></td>
                  <td className="num">{fmtCop(budget)}</td>
                  <td className="num">{fmtCop(cert)}</td>
                  <td className="num"><div className="use"><span>{fmtPct(pct)}</span><span className="track"><i style={{ width: `${pct}%` }} /></span></div></td>
                  <td className="num">{fmtCop(d.maxValues[i] ?? 0n)}</td>
                  <td><span className="priv"><Lock />Privado</span></td>
                  <td>{submitted ? <span className="check"><CircleCheck />Cumple</span> : <span className="check edge"><CircleDashed />Pendiente</span>}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={5}>Totales generales</td>
              <td className="num">{fmtCop(d.maxTotal)}</td>
              <td colSpan={2} className="num" style={{ textAlign: "left" }}>
                {d.total !== undefined ? (
                  <>Cobrado <span className="num">{fmtCop(d.total)}</span> <span className="muted" style={{ fontWeight: 400 }}>({fmtPct((Number(d.total) / Number(d.maxTotal)) * 100)} del máximo)</span></>
                ) : (
                  <span className="muted" style={{ fontWeight: 400 }}>Sin cobro presentado</span>
                )}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function Blocked({ blocked, note }: { blocked: BlockedAttempt[]; note: string }) {
  if (blocked.length === 0) return null;
  return (
    <div className="blocked" style={{ marginTop: 12 }} data-testid="blocked-list">
      <div className="bh"><ShieldX />Intentos bloqueados <span className="pill rej">{blocked.length}</span><small>{note}</small></div>
      <ul>
        {blocked.map((b) => (
          <li key={b.id}>
            {b.kind === "inflated" ? <TrendingUp /> : <FileX />}
            <div><b>{b.title}</b><small>{b.detail}</small></div>
            <span className="ledger muted">{fmtTime(b.at / 1000)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function VerifPanel({ d, acta, blocked }: { d: Derived; acta: ActaState; blocked: BlockedAttempt[] }) {
  const passed = d.version > 0;
  const verifierId = contractIdOf("verifier") ?? "";
  const addr = (a?: string) => (a ? <span className="copy mono" title={a}>{short(a)}</span> : "…");
  return (
    <div className="panel on">
      <div className="panel-h">
        <h3>Verificación de precios pactados</h3>
        {passed ? <Pill kind="ok" icon={<Check />}>Superada</Pill> : <Pill kind="draft">Pendiente</Pill>}
        <span className="note">Se comprueba que cada precio y cantidad respeta lo pactado, sin revelar los precios del contratista.</span>
      </div>
      <div className="verif">
        <div>
          <h4><Eye />Lo que puede ver cualquier tercero</h4>
          <dl className="kv">
            <dt>Total del acta</dt><dd>{d.total !== undefined ? `${fmtCop(d.total)} COP` : "Por presentar"}</dd>
            <dt>Precios de referencia</dt><dd>Públicos</dd>
            <dt>Cantidades certificadas</dt><dd>Públicas</dd>
            <dt>Resultado</dt><dd style={{ color: passed ? "var(--steel-ink)" : undefined }}>{passed ? "4 de 4 ítems cumplen" : "Sin presentar"}</dd>
          </dl>
        </div>
        <div>
          <h4><EyeOff />Lo que nunca sale del equipo del contratista</h4>
          <dl className="kv">
            <dt>Precios unitarios</dt><dd>Privados</dd>
            <dt>Análisis de precios (APU)</dt><dd>Privado</dd>
            <dt>Generado en</dt><dd>Navegador del contratista</dd>
            <dt>Versiones verificadas</dt><dd>{d.version} de {d.version}</dd>
          </dl>
        </div>
      </div>
      <Blocked blocked={blocked} note="No se registraron ni movieron fondos." />
      <details className="tech" style={{ marginTop: 12 }}>
        <summary><Cpu />Detalle técnico<ChevronDown className="chev" /></summary>
        <div className="body">
          <dl className="kv">
            <dt>Red</dt><dd>Stellar testnet</dd>
            <dt>Prueba</dt><dd>Groth16 sobre BLS12‑381, 11 señales públicas (circuito FairPrice, Caatinga <span className="mono">ctg zk</span>), generada en el navegador con snarkjs</dd>
            <dt>Integración</dt><dd><span className="mono">@caatinga/client</span> con bindings generados por <span className="mono">ctg generate</span>; IDs leídos de <span className="mono">caatinga.artifacts.json</span></dd>
            <dt>Contrato de aprobación</dt><dd><a className="copy mono" href={`${EXPLORER}/contract/${acta.contractId}`} target="_blank" rel="noopener noreferrer" title={acta.contractId}>{short(acta.contractId)}</a></dd>
            <dt>Contrato verificador</dt><dd><a className="copy mono" href={`${EXPLORER}/contract/${verifierId}`} target="_blank" rel="noopener noreferrer" title={verifierId}>{short(verifierId)}</a></dd>
            <dt>Token de pago (USDC)</dt><dd><a className="copy mono" href={`${EXPLORER}/contract/${acta.token}`} target="_blank" rel="noopener noreferrer" title={acta.token}>{short(acta.token)}</a></dd>
            <dt>Cliente</dt><dd>{addr(acta.parties?.client)}</dd>
            <dt>Interventoría</dt><dd>{addr(acta.parties?.supervisor)}</dd>
            <dt>Contratista</dt><dd>{addr(acta.parties?.contractor)}</dd>
            {d.lastSubmit?.txHash ? (<><dt>Presentación verificada</dt><dd><TxLink hash={d.lastSubmit.txHash} label={`${short(d.lastSubmit.txHash)} · registro ${d.lastSubmit.ledger}`} className="copy mono" /></dd></>) : null}
            {d.approved?.txHash ? (<><dt>Aprobación y pago</dt><dd><TxLink hash={d.approved.txHash} label={`${short(d.approved.txHash)} · registro ${d.approved.ledger}`} className="copy mono" /></dd></>) : null}
            {d.pay !== undefined ? (<><dt>{d.paid !== undefined ? "Pago exacto" : "Pago al aprobar"}</dt><dd className="mono">{fmtUsdcExact(d.paid ?? d.pay)} USDC</dd></>) : null}
            <dt>Fondos en el contrato</dt><dd className="mono">{fmtUsdcExact(d.escrowNow)} USDC</dd>
          </dl>
        </div>
      </details>
    </div>
  );
}

function SealLink({ s }: { s: SealWithTx }) {
  if (s.txHash) return <TxLink hash={s.txHash} label={`#${s.ledger}`} className="ledger" />;
  return (
    <a className="ledger" href={`${EXPLORER}/ledger/${s.ledger}`} target="_blank" rel="noopener noreferrer">#{s.ledger}</a>
  );
}

function FirmasPanel({ d, blocked }: { d: Derived; blocked: BlockedAttempt[] }) {
  let version = 0;
  return (
    <div className="panel on">
      <div className="panel-h">
        <h3>Sellos del acta</h3>
        <span className="note"><BadgeCheck />Cada sello guarda la huella del documento y queda en un registro público que cualquiera puede consultar.</span>
      </div>
      <div className="table-wrap">
        <table data-testid="seals-table">
          <thead><tr><th>Rol</th><th>Persona</th><th>Acción</th><th>Fecha y hora</th><th>Huella</th><th>Registro público</th></tr></thead>
          <tbody>
            {d.seals.map((s, i) => {
              const r = roleFromSymbol(s.role);
              const p = PEOPLE[r];
              if (s.action === "submitted") version++;
              return (
                <tr key={i}>
                  <td>{p.label}</td>
                  <td><b style={{ fontWeight: 500 }}>{p.name}</b><small>{p.org.split(" ").slice(0, 2).join(" ")}</small></td>
                  <td>
                    {s.action === "created" ? `Creó el hito y depositó ${fmtUsdc(d.depositedEscrow)} USDC`
                      : s.action === "submitted" ? <>Presentó versión {version} <span className="check" style={{ marginLeft: 4 }}><CircleCheck />Verificación OK</span></>
                      : s.action === "rejected" ? <span style={{ color: "var(--rust-ink)" }}>{ACTION_LABEL.rejected}</span>
                      : s.action === "approved" ? <span style={{ color: "var(--steel-ink)", fontWeight: 500 }}>{ACTION_LABEL.approved}</span>
                      : ACTION_LABEL[s.action] ?? s.action}
                  </td>
                  <td className="num" style={{ textAlign: "left" }}>{fmtDateTimeSec(s.timestamp)}</td>
                  <td className="mono" title={hex(s.doc_hash)}>{hex(s.doc_hash).slice(0, 12)}…</td>
                  <td><SealLink s={s} /></td>
                </tr>
              );
            })}
            {d.m.status === 2 ? (
              <tr className="pend"><td>Interventoría</td><td><b style={{ fontWeight: 500 }}>{PEOPLE.supervisor.name}</b><small>Intercivil</small></td><td>Aprobar y liberar el pago</td><td style={{ color: "var(--amber-ink)" }}>Pendiente</td><td></td><td></td></tr>
            ) : d.m.status === 1 || d.m.status === 3 ? (
              <tr className="pend"><td>Contratista</td><td><b style={{ fontWeight: 500 }}>{PEOPLE.contractor.name}</b><small>Cimientos Andinos</small></td><td>Presentar versión {d.version + 1}</td><td style={{ color: "var(--amber-ink)" }}>Pendiente</td><td></td><td></td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <Blocked blocked={blocked} note="Rechazados antes de llegar al registro. No dejan sello." />
    </div>
  );
}

function HistoryPanel({ d, blocked }: { d: Derived; blocked: BlockedAttempt[] }) {
  type Row = { t: bigint; who: string; what: string; before: JSX.Element | string; after: JSX.Element | string };
  const rows: Row[] = [];
  let prev: JSX.Element = <Pill kind="draft">Borrador</Pill>;
  let v = 0;
  for (const s of d.seals) {
    const who = PEOPLE[roleFromSymbol(s.role)].name;
    if (s.action === "created") rows.push({ t: s.timestamp, who, what: "Fondos del hito", before: "0", after: `${fmtUsdc(d.depositedEscrow)} USDC bloqueados` });
    if (s.action === "certified") rows.push({ t: s.timestamp, who, what: "Cantidades certificadas", before: "Pendiente", after: "4 ítems" });
    if (s.action === "submitted") {
      v++;
      rows.push({ t: s.timestamp, who, what: `Estado · versión ${v}, verificación OK`, before: prev, after: <Pill kind="rev">En revisión</Pill> });
      prev = <Pill kind="rev">En revisión</Pill>;
    }
    if (s.action === "rejected") {
      rows.push({ t: s.timestamp, who, what: "Estado · con observaciones", before: prev, after: <Pill kind="rej">Rechazado</Pill> });
      prev = <Pill kind="rej">Rechazado</Pill>;
    }
    if (s.action === "approved") {
      rows.push({ t: s.timestamp, who, what: "Estado", before: prev, after: <Pill kind="ok">Aprobado</Pill> });
      if (d.paid !== undefined && d.refund !== undefined) {
        rows.push({ t: s.timestamp, who: "Sistema", what: "Pago", before: "Bloqueado", after: `${fmtUsdc(d.paid)} USDC al contratista · ${fmtUsdc(d.refund)} USDC devueltos al cliente` });
      }
    }
  }
  rows.reverse();
  return (
    <div className="panel on">
      <div className="table-wrap">
        <table>
          <thead><tr><th>Fecha</th><th>Persona</th><th>Cambio</th><th>Antes</th><th>Después</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="num" style={{ textAlign: "left" }}>{fmtDateTimeSec(r.t)}</td>
                <td>{r.who}</td><td>{r.what}</td><td>{r.before}</td><td>{r.after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Blocked blocked={blocked} note="Sin cambios en el acta ni en los fondos." />
    </div>
  );
}

// ---------------------------------------------------------------------------

function Drawer(props: {
  d: Derived;
  acta: ActaState;
  role: Role;
  baseline: Partial<Record<Role, number | null>> | null;
  onOpen: (m: "approve" | "reject") => void;
  accountsReady: boolean;
  credit: CreditState | null;
}) {
  const { d, acta, role } = props;
  const st = d.m.status;
  let v = 0;
  const signers = d.seals.map((s, i) => {
    const r = roleFromSymbol(s.role);
    if (s.action === "submitted") v++;
    const verb = { created: "depositó los fondos", certified: "certificó", submitted: `versión ${v}`, rejected: "devolvió", approved: "aprobó" }[s.action] ?? s.action;
    return (
      <li key={i} className={s.action === "rejected" ? "rej" : ""}>
        {s.action === "rejected" ? <MessageSquareX /> : <BadgeCheck />}
        <div><b>{PEOPLE[r].name}</b><small>{PEOPLE[r].label} · {verb}</small></div>
        <span className="t">{fmtTime(s.timestamp)}</span>
      </li>
    );
  });
  const pillHead = st === 4 ? <Pill kind="ok">Sellado</Pill> : st === 2 ? <Pill kind="rev">Falta 1 firma</Pill> : st === 3 ? <Pill kind="rej">Devuelto</Pill> : <Pill kind="draft">Abierto</Pill>;
  const payPct = d.pay !== undefined ? Number((d.pay * 10000n) / d.depositedEscrow) / 100 : 0;

  return (
    <aside className="card drawer" aria-label="Sello" data-testid="drawer">
      <div className="hd"><Stamp className="sv" /><h3>Sello</h3><div className="grow" />{pillHead}</div>

      {st === 2 ? (
        <section>
          <div className="vcard"><ShieldCheck /><div><b>Verificación superada</b><small>Precios y cantidades dentro de lo pactado. Los precios del contratista no se revelan.</small></div></div>
        </section>
      ) : null}

      {st === 4 ? (
        <section>
          <h4>Identificador</h4>
          <div className="seal-id"><b>SL‑AV93‑AP003</b></div>
          <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>Versión {d.version} · {d.seals.length} sellos · registrado el {d.approved ? fmtDateTime(d.approved.timestamp) : ""}</div>
        </section>
      ) : null}

      {st === 4 && d.paid !== undefined ? (
        <section data-testid="payment">
          <h4>Pago <Pill kind="ok">Liberado</Pill></h4>
          <div className="pay-amt"><b>{fmtUsdc(d.paid)}<span>USDC</span></b></div>
          <div className="pay-cop">{fmtCop(d.total ?? 0n)} COP ÷ TRM {fmtRate(d.m.rate)}</div>
          <div className="escrow">
            <div className="track" aria-hidden="true"><i className="a" style={{ width: `${payPct}%` }} /><i className="b" /></div>
            <dl>
              <dt><i style={{ background: "var(--steel)" }} />Al contratista</dt><dd>{fmtUsdc(d.paid)}</dd>
              <dt><i style={{ background: "var(--sand)" }} />Devuelto al cliente</dt><dd>{fmtUsdc(d.refund ?? 0n)}</dd>
              <dt style={{ paddingLeft: 14 }}>Fondos del hito</dt><dd>{fmtUsdc(d.depositedEscrow)}</dd>
            </dl>
          </div>
        </section>
      ) : (
        <section data-testid="escrow">
          <h4>Fondos del hito <Pill kind="rev" icon={<Lock />}>Bloqueado</Pill></h4>
          <div className="pay-amt"><b>{fmtUsdc(d.escrowNow)}<span>USDC</span></b></div>
          <div className="lockline"><Lock />Depositados por {PEOPLE.client.org}{d.created ? ` el ${fmtDate(d.created.timestamp)}` : ""}</div>
          {d.pay !== undefined && st === 2 ? (
            <div className="payplan">Pago al aprobar: <b>{fmtUsdc(d.pay)} USDC</b>; devolución al cliente: <b>{fmtUsdc(d.refund ?? 0n)} USDC</b>.</div>
          ) : (
            <div className="payplan">El pago se calcula con el total presentado ÷ TRM {fmtRate(d.m.rate)}. Máximo del acta: <b>{fmtCop(d.maxTotal)} COP</b>.</div>
          )}
        </section>
      )}

      <CreditLink d={d} credit={props.credit} />

      <details className="tech drawer-fold" open>
      <summary><BadgeCheck />Ver firmantes y saldos<ChevronDown className="chev" /></summary>
      <section>
        <h4>Firmantes</h4>
        <ul className="signers">
          {signers}
          {st === 2 ? (
            <li className="wait"><CircleDashed /><div><b>{PEOPLE.supervisor.name}</b><small>Interventoría · aprueba</small></div><span className="t">Pendiente</span></li>
          ) : st === 1 || st === 3 ? (
            <li className="wait"><CircleDashed /><div><b>{PEOPLE.contractor.name}</b><small>Contratista · versión {d.version + 1}</small></div><span className="t">Pendiente</span></li>
          ) : null}
        </ul>
      </section>

      {st === 2 ? (
        <section>
          {role === "supervisor" ? (
            <div className="act-col">
              <button className="btn primary" onClick={() => props.onOpen("approve")} disabled={!props.accountsReady} data-testid="approve"><PenLine />Aprobar y liberar pago</button>
              <button className="btn" onClick={() => props.onOpen("reject")} disabled={!props.accountsReady} data-testid="reject"><MessageSquareX />Rechazar con observaciones</button>
            </div>
          ) : (
            <p className="role-hint"><Info />Le corresponde a la interventoría. Para firmar, elige Interventoría en tu avatar, en Ver como.</p>
          )}
        </section>
      ) : st === 1 || st === 3 ? (
        <section>
          <p className="role-hint"><Info />{role === "contractor" ? "Completa el formulario del acta para presentar." : "Le corresponde al contratista. Para presentar, elige Contratista en tu avatar, en Ver como."}</p>
        </section>
      ) : null}

      <section data-testid="balances">
        <h4>Saldos USDC <Wallet className="ic-sm" /></h4>
        <ul className="bal">
          {(["client", "supervisor", "contractor"] as Role[]).map((r) => {
            const v = acta.balances[r];
            const base = props.baseline?.[r];
            const delta = v != null && base != null ? v - base : 0;
            return (
              <li key={r} data-role={r}>
                <span className={`avatar ${PEOPLE[r].avatar}`}>{PEOPLE[r].initials}</span>
                <div><b>{PEOPLE[r].label}</b><small>{PEOPLE[r].org.split(" ")[0]}</small></div>
                <div className="v">
                  {v === undefined ? "…" : v === null ? <span className="muted">Sin USDC</span> : fmtUsdcNumber(v)}
                  {Math.abs(delta) >= 0.005 ? <small className={`delta${delta < 0 ? " neg" : ""}`}>{delta > 0 ? "+" : "−"}{fmtUsdcNumber(Math.abs(delta))} en esta sesión</small> : null}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      </details>
    </aside>
  );
}

/** Link from the acta to the construction credit: what this approval releases, then the disbursement. */
function CreditLink({ d, credit }: { d: Derived; credit: CreditState | null }) {
  const c = credit?.credit;
  if (!c) return null;
  const seniorPct = c.terms.senior_bps / 100;
  const juniorPct = 100 - seniorPct;
  const done = credit.disbursements.find((x) => x.milestone_id === MILESTONE_ID);
  const cop = d.total !== undefined ? Number(d.total) : undefined;
  const amount = cop !== undefined ? `${fmtCop(cop)} COP` : `hasta ${fmtCop(d.maxTotal)} COP`;
  return (
    <section data-testid="credit-link">
      <h4>Crédito constructor {done ? <Pill kind="ok" icon={<Check />}>Desembolso liberado</Pill> : d.m.status === 4 ? <Pill kind="rev">Por liberar</Pill> : <Landmark className="ic-sm" />}</h4>
      {done ? (
        <p className="credit-note">
          Esta aprobación liberó un desembolso de <b>{fmtCop(cop ?? 0)} COP</b>: {seniorPct} % banco, {juniorPct} % inversionistas.{" "}
          {done.txHash ? <TxLink hash={done.txHash} label="Ver desembolso" className="" /> : null}
        </p>
      ) : (
        <p className="credit-note">
          {d.m.status === 4 ? "Acta aprobada: libera" : "Esta aprobación libera"} un desembolso de <b>{amount}</b> del crédito constructor ({seniorPct} % banco, {juniorPct} % inversionistas).
        </p>
      )}
      <a className="credit-go" href="#credito" data-testid="go-credit">Ver crédito constructor<ArrowRight className="ic-sm" /></a>
    </section>
  );
}

function ApproveModal({ d, onClose, onConfirm }: { d: Derived; onClose: () => void; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title="Firmar y aprobar Acta 3"
      labelId="m-approve-t"
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <button className="btn" onClick={onClose} disabled={busy}>Cancelar</button>
          <button className="btn primary" disabled={busy} data-testid="confirm-approve" onClick={async () => { setBusy(true); try { await onConfirm(); } finally { setBusy(false); } }}>
            {busy ? <RefreshCw className="spin" /> : <PenLine />}{busy ? "Firmando…" : "Firmar y aprobar"}
          </button>
        </>
      }
    >
      <p>Vas a firmar esta versión del acta. Esto es lo que queda sellado:</p>
      <dl className="sum">
        <dt>Documento</dt><dd>{ACTA.id} · versión {d.version}</dd>
        <dt>Huella del documento</dt><dd className="mono">{d.lastSubmit ? `${hex(d.lastSubmit.doc_hash).slice(0, 12)}…` : ""}</dd>
        <dt>Monto aprobado</dt><dd>{fmtCop(d.total ?? 0n)} COP</dd>
        <dt>Pago al contratista</dt><dd>{fmtUsdc(d.pay ?? 0n)} USDC</dd>
        <dt>Devolución al cliente</dt><dd>{fmtUsdc(d.refund ?? 0n)} USDC</dd>
        <dt>Firmas como</dt><dd>Interventoría · {PEOPLE.supervisor.name}, Intercivil</dd>
      </dl>
      <div className="warn"><Info />Al firmar, el pago se libera de inmediato y el sello no se puede modificar.</div>
    </Modal>
  );
}

function RejectModal({ onClose, onConfirm }: { onClose: () => void; onConfirm: (text: string) => Promise<void> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title="Rechazar con observaciones"
      labelId="m-reject-t"
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <button className="btn" onClick={onClose} disabled={busy}>Cancelar</button>
          <button className="btn danger" disabled={busy || text.trim().length < 5} data-testid="confirm-reject" onClick={async () => { setBusy(true); try { await onConfirm(text.trim()); } finally { setBusy(false); } }}>
            {busy ? <RefreshCw className="spin" /> : <MessageSquareX />}{busy ? "Firmando…" : "Rechazar"}
          </button>
        </>
      }
    >
      <label className="lbl" htmlFor="obs">Observaciones para el contratista</label>
      <textarea id="obs" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ejemplo: el registro fotográfico del sótano 2 no cubre la formaleta del eje C." />
      <div className="warn"><Info />La huella de estas observaciones queda sellada. El contratista podrá corregir y presentar una nueva versión. Los fondos siguen bloqueados.</div>
    </Modal>
  );
}
