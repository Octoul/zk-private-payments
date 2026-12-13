import { Fragment, useState, type ReactNode } from "react";
import {
  ArrowRight, Banknote, Check, ChevronDown, ChevronRight, CircleAlert, CircleCheck, CircleDashed, CircleX, Cpu, Eye, EyeOff, FileCheck,
  Info, Landmark, Loader, Lock, LockOpen, RefreshCw, ShieldCheck, ShieldQuestion, Stamp, Users, Wallet,
} from "lucide-react";
import { contractIdOf } from "../caatinga.js";
import { CREDIT_ID, PEOPLE, creditLabel } from "../octoul/catalog.js";
import { describeError, EXPLORER, MILESTONE_ID, type ActaState } from "../octoul/chain.js";
import {
  computePresalesRoot, creditSigner, disburse, funded, interestAccrued, loanStroops, owed, PRESALES_COUNT, proveCovenantInBrowser,
  repay, setPresalesRoot, split, submitCovenant, undisbursed, waterfall, type CreditState, type DisbursementWithTx,
} from "../octoul/credit.js";
import type { DemoAccounts, Role } from "../octoul/demo-accounts.js";
import {
  copToCreditStroops, creditScale, fmtCop, fmtCopM, fmtDate, fmtDateTime, fmtRate, fmtUsdcExact, fmtUsdcNumber, fmtUsdM, parseIntLoose, short,
} from "../octoul/format.js";
import type { Credit } from "../caatinga.js";
import type { ProveStage } from "../zk/prove.js";
import { Modal, Pill, TxLink } from "./bits.js";
import { CREDIT_TABS, type CreditTab } from "./Shell.js";

type Props = {
  tab: CreditTab;
  state: CreditState | null;
  error: string | null;
  acta: ActaState | null;
  role: Role;
  accounts: DemoAccounts | null;
  refreshing: boolean;
  onRefresh: () => void;
  onTx: (text: string, hash?: string) => Promise<void>;
  onError: (text: string) => void;
};

type ModalKind = "root" | "prove" | "disburse" | "repay" | null;

export function CreditView(props: Props) {
  const { state, role } = props;
  const [modal, setModal] = useState<ModalKind>(null);

  if (!state) {
    return props.error ? (
      <div className="alert" style={{ marginTop: 14 }}>
        <CircleAlert />
        <div><b>No se pudo leer el crédito del registro público.</b><small>{props.error}</small></div>
      </div>
    ) : (
      <div className="card skeleton" style={{ marginTop: 14 }}><Loader className="spin" />Leyendo el crédito del registro público…</div>
    );
  }
  const c = state.credit;
  if (!c) {
    return <div className="card empty" style={{ marginTop: 14 }}>El crédito {CREDIT_ID} no existe todavía en el contrato. Ejecuta <code>npm run seed:credit</code>.</div>;
  }

  const t = c.terms;
  const S = (stroops: bigint) => creditScale(stroops, t.rate, t.scale_div);
  const loanUsd = Number(t.loan_cop * 100n / t.rate);
  const fundedNow = funded(c);
  const fundedPct = Math.round((Number(fundedNow) / Number(loanStroops(t))) * 1000) / 10;
  const actaStatus = props.acta?.milestone?.status;

  const live = state.disbursements.find((d) => d.milestone_id === MILESTONE_ID);
  const due = owed(c);
  // Who acts next on the credit, and the one action that moves it forward.
  const next: { who: Role; text: string; action?: ReactNode } =
    c.presales_root == null
      ? { who: "fiduciary", text: "Registrar las preventas en fiducia", action: role === "fiduciary" ? <button className="btn primary" onClick={() => setModal("root")} disabled={!props.accounts}><FileCheck />Registrar preventas</button> : undefined }
      : !c.covenant_ok
        ? { who: "client", text: "Probar la cobertura de preventas", action: role === "client" ? <button className="btn primary" onClick={() => setModal("prove")} disabled={!props.accounts}><ShieldCheck />Probar cobertura</button> : undefined }
        : actaStatus !== 4
          ? { who: "supervisor", text: "Aprobar el Acta 3 para liberar el desembolso", action: <a className="btn" href="#acta-3">Ver Acta 3<ChevronRight /></a> }
          : !live
            ? { who: "bank", text: "Liberar el desembolso del Acta 3", action: <a className="btn primary" href="#credito-desembolsos"><Banknote />Ir a desembolsos</a> }
            : due > 0n
              ? { who: "client", text: "Pagar con el recaudo de ventas", action: <a className="btn" href="#credito-cascada">Ver cascada<ChevronRight /></a> }
              : { who: "client", text: "Sin acciones pendientes" };
  const statusPill = state.block
    ? <Pill kind="rej" icon={<Lock />}>Desembolsos frenados</Pill>
    : c.covenant_ok ? <Pill kind="ok" icon={<Check />}>Al día</Pill> : <Pill kind="rev">Cobertura por probar</Pill>;
  const tab = props.tab;
  const covProps = { state, c, role, accountsReady: props.accounts !== null, setModal };

  return (
    <main className="view on" id="view-credito">
      <div className="tool-head">
        <h2><Landmark />Crédito constructor</h2>
        <nav className="subtabs" aria-label="Secciones del crédito">
          {(Object.keys(CREDIT_TABS) as CreditTab[]).map((k) => (
            <a key={k} href={CREDIT_TABS[k].hash} className={tab === k ? "on" : ""} aria-current={tab === k ? "page" : undefined} data-credit-tab={k}>{CREDIT_TABS[k].label}</a>
          ))}
        </nav>
        <div className="grow" />
        <div className="tools-actions">
          <span className="refresh-at" title="Leído del registro público">
            <RefreshCw className={props.refreshing ? "spin ic-sm" : "ic-sm"} />
            {props.refreshing ? "Actualizando" : `Leído ${new Date(state.loadedAt).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })}`}
          </span>
          <button className="btn" onClick={props.onRefresh} disabled={props.refreshing}><RefreshCw />Actualizar</button>
        </div>
      </div>

      <div className="action-strip" data-testid="credit-summary">
        {statusPill}
        <span className="muted">Desembolsado <b className="num">{fmtCopM(S(c.disbursed).cop)} COP</b> de {fmtCopM(Number(t.loan_cop))} COP</span>
        <span className="sep" />
        <span className="lbl">Ball in Court</span>
        <span className={`avatar sm ${PEOPLE[next.who].avatar}`}>{PEOPLE[next.who].initials}</span>
        <b>{creditLabel(next.who)} · {next.text}</b>
        <div className="grow" />
        {next.action}
      </div>

      {tab === "resumen" ? (
        <>
          <section className="card credit-kpis" aria-label="Resumen del crédito" data-testid="credit-kpis">
            <Kpi label="Crédito" cop={Number(t.loan_cop)} usd={loanUsd} sub={`${PEOPLE.bank.org} y ${PEOPLE.pool.org}`} />
            <Kpi label="Comprometido" cop={S(fundedNow).cop} usd={S(fundedNow).usd} sub={`${fmtPct0(fundedPct)} fondeado`} />
            <Kpi label="Desembolsado" cop={S(c.disbursed).cop} usd={S(c.disbursed).usd} sub={`${state.disbursements.length} desembolso${state.disbursements.length === 1 ? "" : "s"} registrados`} />
            <Kpi label="Por desembolsar" cop={S(undisbursed(c)).cop} usd={S(undisbursed(c)).usd} sub="Bloqueado hasta cada acta aprobada" />
            <Kpi label="Intereses causados" cop={S(interestAccrued(c)).cop} usd={S(interestAccrued(c)).usd} sub={c.disbursed > 0n ? `Al ${fmtDateTime(c.last_accrual)}` : "Corren desde el primer desembolso"} />
          </section>
          <div className="credit-grid">
            <div className="col">
              <div className="tranches">
                <TrancheCard role="bank" kind="Tramo senior" tr={c.senior} pct={t.senior_bps / 100} rate={t.senior_rate_bps / 100} S={S} />
                <TrancheCard role="pool" kind="Tramo junior" tr={c.junior} pct={100 - t.senior_bps / 100} rate={t.junior_rate_bps / 100} S={S} />
              </div>
              <Disbursements state={state} c={c} acta={props.acta} role={role} accountsReady={props.accounts !== null} onDisburse={() => setModal("disburse")} S={S} />
              <Waterfall c={c} role={role} accountsReady={props.accounts !== null} onRepay={() => setModal("repay")} S={S} />
            </div>
            <CovenantCard {...covProps} />
          </div>
        </>
      ) : null}

      {tab === "desembolsos" ? (
        <Disbursements state={state} c={c} acta={props.acta} role={role} accountsReady={props.accounts !== null} onDisburse={() => setModal("disburse")} S={S} />
      ) : null}

      {tab === "cascada" ? (
        <>
          <Waterfall c={c} role={role} accountsReady={props.accounts !== null} onRepay={() => setModal("repay")} S={S} />
          <section className="card fold">
            <details className="tech" style={{ borderTop: 0 }}>
              <summary><Cpu />Ver detalle técnico<ChevronDown className="chev" /></summary>
              <div className="body">
                <TechDetail state={state} c={c} acta={props.acta} />
              </div>
            </details>
          </section>
        </>
      ) : null}

      {tab === "cobertura" ? <CovenantCard {...covProps} /> : null}

      {modal === "root" && props.accounts ? (
        <RootModal c={c} accounts={props.accounts} onClose={() => setModal(null)} onTx={props.onTx} />
      ) : null}
      {modal === "prove" && props.accounts ? (
        <ProveModal c={c} accounts={props.accounts} onClose={() => setModal(null)} onTx={props.onTx} />
      ) : null}
      {modal === "disburse" && props.accounts ? (
        <DisburseModal c={c} acta={props.acta} role={role} accounts={props.accounts} onClose={() => setModal(null)} onTx={props.onTx} onError={props.onError} />
      ) : null}
      {modal === "repay" && props.accounts ? (
        <RepayModal c={c} accounts={props.accounts} onClose={() => setModal(null)} onTx={props.onTx} onError={props.onError} S={S} />
      ) : null}
      {actaStatus === undefined ? null : <span hidden data-testid="acta-status" data-status={actaStatus} />}
    </main>
  );
}

// ---------------------------------------------------------------------------

function CovenantCard({ state, c, role, accountsReady, setModal }: { state: CreditState; c: Credit.Credit; role: Role; accountsReady: boolean; setModal: (m: ModalKind) => void }) {
  const t = c.terms;
  return (
        <section className="card drawer cov-panel" aria-label="Cobertura de preventas" data-testid="covenant">
          <div className="hd"><ShieldCheck className="sv" /><h3>Cobertura de preventas</h3><div className="grow" />
            {c.covenant_ok ? <Pill kind="ok" icon={<Check />}>Cumple</Pill> : c.presales_root == null ? <Pill kind="draft">Sin preventas</Pill> : <Pill kind="rev">Por probar</Pill>}
          </div>
          <section>
            {c.covenant_ok ? (
              <div className="vcard"><ShieldCheck /><div><b>Cobertura de preventas: cumple</b><small>La promotora demostró que sus preventas cubren al menos el {t.coverage_bps / 100} % del crédito, sin revelar el precio de ninguna unidad.</small></div></div>
            ) : (
              <div className="vcard warn"><ShieldQuestion /><div><b>Cobertura por probar</b><small>{c.presales_root == null ? "La fiducia todavía no ha registrado las preventas." : "La fiducia registró preventas nuevas. Mientras la promotora no pruebe la cobertura, el contrato frena los desembolsos."}</small></div></div>
            )}
          </section>
          <section>
            {role === "fiduciary" ? (
              <div className="act-col">
                <button className="btn primary" onClick={() => setModal("root")} disabled={!accountsReady} data-testid="register-presales"><FileCheck />Registrar preventas</button>
                <p className="role-hint"><Info />Registra la huella de las preventas en fiducia. La cobertura vuelve a quedar por probar.</p>
              </div>
            ) : role === "client" ? (
              <div className="act-col">
                <button className={`btn${c.covenant_ok ? "" : " primary"}`} onClick={() => setModal("prove")} disabled={!accountsReady || c.presales_root == null} data-testid="prove-covenant"><ShieldCheck />{c.covenant_ok ? "Probar cobertura de nuevo" : "Probar cobertura"}</button>
                <p className="role-hint"><Info />La prueba se genera en este navegador con los montos de las preventas. Solo sale la prueba.</p>
              </div>
            ) : (
              <p className="role-hint"><Info />Registrar preventas le corresponde a la fiducia y probar la cobertura a la promotora. Cambia de rol en tu avatar, en Ver como.</p>
            )}
          </section>
          <details className="tech" open>
            <summary><Eye />Ver detalle<ChevronDown className="chev" /></summary>
            <div className="body">
              <dl className="kv cov">
                <dt>Mínimo exigido</dt><dd>{t.coverage_bps / 100} % del crédito</dd>
                <dt>Preventas en fiducia</dt><dd>{PRESALES_COUNT} unidades</dd>
                <dt>Montos por unidad</dt><dd>Privados</dd>
                <dt>Estado</dt><dd>{c.covenant_ok ? "Probado" : "Sin probar"}</dd>
                {c.covenant_ok && c.covenant_ledger ? (
                  <>
                    <dt>Registro</dt>
                    <dd>
                      {state.covenantTx ? (
                        <TxLink hash={state.covenantTx} label={`${fmtNum(c.covenant_ledger)}`} className="ledger" />
                      ) : (
                        <a className="ledger" href={`${EXPLORER}/ledger/${c.covenant_ledger}`} target="_blank" rel="noopener noreferrer">{fmtNum(c.covenant_ledger)}</a>
                      )}
                    </dd>
                  </>
                ) : null}
              </dl>
              <h4>Lo que se revela</h4>
              <ul className="reveal">
                <li><Eye /><span>Que las preventas cumplen el mínimo pactado</span></li>
                <li className="no"><EyeOff /><span>Precio de cada unidad, compradores y total vendido</span></li>
              </ul>
              <h4>Saldos USDC <Wallet className="ic-sm" /></h4>
              <ul className="bal" data-testid="credit-balances">
                {(["bank", "pool", "client"] as Role[]).map((r) => {
                  const v = state.balances[r];
                  return (
                    <li key={r} data-role={r}>
                      <span className={`avatar ${PEOPLE[r].avatar}`}>{PEOPLE[r].initials}</span>
                      <div><b>{creditLabel(r)}</b><small>{PEOPLE[r].org}</small></div>
                      <div className="v">{v === undefined ? "…" : v === null ? <span className="muted">Sin USDC</span> : fmtUsdcNumber(v)}</div>
                    </li>
                  );
                })}
              </ul>
              <p className="bal-note">Saldos reales en testnet, a escala 1:{fmtNum(t.scale_div)}.</p>
            </div>
          </details>
        </section>
  );
}

type Scale = (stroops: bigint) => { usd: number; cop: number };
const fmtNum = (n: number) => new Intl.NumberFormat("es-CO").format(n);
const fmtPct0 = (n: number) => `${new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 }).format(n)} %`;

function Kpi({ label, cop, usd, sub }: { label: string; cop: number; usd: number; sub: string }) {
  return (
    <div className="ckpi">
      <small>{label}</small>
      <b>{fmtCopM(cop)}<span>COP</span></b>
      <em>{fmtUsdM(usd)} USDC</em>
      <i>{sub}</i>
    </div>
  );
}

function TrancheCard({ role, kind, tr, pct, rate, S }: { role: Role; kind: string; tr: Credit.Tranche; pct: number; rate: number; S: Scale }) {
  const p = PEOPLE[role];
  const usedPct = tr.funded > 0n ? Math.min(100, (Number(tr.outstanding + tr.repaid_principal) / Number(tr.funded)) * 100) : 0;
  const fundedPct = tr.commitment > 0n ? Math.min(100, (Number(tr.funded) / Number(tr.commitment)) * 100) : 0;
  const paid = tr.paid_interest + tr.repaid_principal;
  return (
    <article className="card tranche" data-testid={`tranche-${role}`}>
      <header>
        <span className={`avatar ${p.avatar}`}>{p.initials}</span>
        <div><b>{creditLabel(role)} <span className="muted">· {kind}</span></b><small>{p.org}</small></div>
        <span className="terms"><b>{fmtNum(pct)} %</b><small>{fmtNum(rate)} % EA</small></span>
      </header>
      <div className="tr-track" aria-hidden="true"><i className="a" style={{ width: `${usedPct}%` }} /><i className="b" style={{ width: `${Math.max(0, fundedPct - usedPct)}%` }} /></div>
      <dl className="tr-kv">
        <dt><i style={{ background: "var(--sand)" }} />Compromiso</dt><dd>{fmtCopM(S(tr.commitment).cop)} COP</dd>
        <dt><i style={{ background: "var(--steel)", opacity: 0.45 }} />Fondeado</dt><dd>{fmtCopM(S(tr.funded).cop)} COP</dd>
        <dt><i style={{ background: "var(--steel)" }} />Saldo de capital</dt><dd>{fmtCopM(S(tr.outstanding).cop)} COP</dd>
        <dt><i />Intereses por pagar</dt><dd>{fmtCopM(S(tr.interest_due).cop)} COP</dd>
        <dt><i />Recibido en pagos</dt><dd>{fmtCopM(S(paid).cop)} COP</dd>
      </dl>
    </article>
  );
}

function Disbursements(props: {
  state: CreditState;
  c: Credit.Credit;
  acta: ActaState | null;
  role: Role;
  accountsReady: boolean;
  onDisburse: () => void;
  S: Scale;
}) {
  const { state, c, acta, S } = props;
  const t = c.terms;
  const seniorPct = t.senior_bps / 100;
  const live = state.disbursements.find((d) => d.milestone_id === MILESTONE_ID);
  const others = state.disbursements.filter((d) => d.milestone_id !== MILESTONE_ID);
  const st = acta?.milestone?.status;
  const total = acta?.invoice?.total;
  const block = state.block;
  const canRelease = !live && st === 4 && !block && props.accountsReady && !c.closed;

  const splitCop = (cop: number) => ({ senior: (cop * t.senior_bps) / 10_000, junior: cop - (cop * t.senior_bps) / 10_000 });

  return (
    <section className="card" id="credito-desembolsos" data-testid="disbursements">
      <div className="panel-h">
        <h3>Desembolsos por acta</h3>
        <span className="note"><Stamp />Cada desembolso lo libera un acta aprobada y sellada por la interventoría: {seniorPct} % banco, {100 - seniorPct} % inversionistas.</span>
      </div>
      <ol className="disb">
        {SAMPLE_DISB.filter((x) => !others.some((d) => d.milestone_id === x.m)).map((x) => (
          <li className="done sample" key={x.id} data-testid={`disb-sample-${x.m}`} title="Desembolso de ejemplo: muestra el ciclo completo. Solo el Acta 3 está en el registro público.">
            <span className="mk"><Check /></span>
            <div className="what"><b><span className="id">{x.id}</span>{x.title}</b><small><span className="tag-ej" style={{ marginLeft: 0, marginRight: 6 }}>Ejemplo</span>Desembolsado el {x.date}</small></div>
            <div className="amt"><b>{fmtCop(x.cop)}</b><small>COP</small></div>
            <div className="split"><span><i className="sw-s" />Banco {fmtCopM(splitCop(x.cop).senior)}</span><span><i className="sw-j" />Inversionistas {fmtCopM(splitCop(x.cop).junior)}</span></div>
            <div className="st"><Pill kind="ok" icon={<Check />}>Desembolsado</Pill></div>
          </li>
        ))}
        {others.map((d) => <DoneRow key={d.milestone_id} d={d} S={S} title={`Acta ${d.milestone_id}`} />)}
        {live ? (
          <DoneRow d={live} S={S} title="Acta 3 · Cimentación y sótanos" id="AP‑003" />
        ) : (
          <li className={`live${st === 4 ? " ready" : ""}`} data-testid="disb-acta3">
            <span className="mk">{st === 4 && !block ? <LockOpen /> : <Lock />}</span>
            <div className="what">
              <b><span className="id">AP‑003</span>Acta 3 · Cimentación y sótanos</b>
              <small>{st === 4 ? (block ? "Acta aprobada · desembolso frenado por el contrato" : "Acta aprobada · listo para liberar") : "Pendiente de aprobación del acta"}</small>
            </div>
            <div className="amt">
              {total !== undefined ? <><b>{fmtCop(total)}</b><small>COP</small></> : <><b className="muted">Por presentar</b><small>monto del acta</small></>}
            </div>
            <div className="split">
              {total !== undefined ? (
                <><span><i className="sw-s" />Banco {fmtCopM(splitCop(Number(total)).senior)}</span><span><i className="sw-j" />Inversionistas {fmtCopM(splitCop(Number(total)).junior)}</span></>
              ) : (
                <><span><i className="sw-s" />Banco {seniorPct} %</span><span><i className="sw-j" />Inversionistas {100 - seniorPct} %</span></>
              )}
            </div>
            <div className="st">
              <button className={`btn${canRelease ? " primary" : ""}`} disabled={!canRelease} onClick={props.onDisburse} data-testid="disburse">
                {canRelease ? <Banknote /> : <Lock />}Liberar desembolso
              </button>
            </div>
            {block ? (
              <div className="why" data-testid="disburse-block" data-code={block.code ?? ""}>
                <Lock />
                <span><b>Bloqueado por el contrato.</b> {block.message}{block.code === 9 ? <> <a href="#acta-3">Ver Acta 3<ChevronRight className="ic-sm" /></a></> : null}</span>
              </div>
            ) : null}
          </li>
        )}
      </ol>
    </section>
  );
}

const SAMPLE_DISB = [
  { m: 1, id: "AP‑001", title: "Acta 1 · Preliminares y descapote", cop: 58_240_000, date: "08 oct 2026" },
  { m: 2, id: "AP‑002", title: "Acta 2 · Pantallas y excavación", cop: 96_115_000, date: "12 nov 2026" },
];

function DoneRow({ d, S, title, id }: { d: DisbursementWithTx; S: Scale; title: string; id?: string }) {
  return (
    <li className="done" data-testid={`disb-done-${d.milestone_id}`}>
      <span className="mk"><Check /></span>
      <div className="what"><b>{id ? <span className="id">{id}</span> : null}{title}</b><small>Desembolsado el {fmtDateTime(d.timestamp)}</small></div>
      <div className="amt"><b>{fmtCop(Math.round(S(d.amount).cop))}</b><small>COP</small></div>
      <div className="split"><span><i className="sw-s" />Banco {fmtCopM(S(d.senior).cop)}</span><span><i className="sw-j" />Inversionistas {fmtCopM(S(d.junior).cop)}</span></div>
      <div className="st">{d.txHash ? <TxLink hash={d.txHash} label="Ver desembolso" className="ledger" /> : <Pill kind="ok" icon={<Check />}>Desembolsado</Pill>}</div>
    </li>
  );
}

function Waterfall({ c, role, accountsReady, onRepay, S }: { c: Credit.Credit; role: Role; accountsReady: boolean; onRepay: () => void; S: Scale }) {
  const steps: [string, string, bigint, string][] = [
    ["Intereses banco", PEOPLE.bank.org, c.senior.interest_due, `${c.terms.senior_rate_bps / 100} % EA`],
    ["Capital banco", PEOPLE.bank.org, c.senior.outstanding, "Tramo senior"],
    ["Intereses inversionistas", PEOPLE.pool.org, c.junior.interest_due, `${c.terms.junior_rate_bps / 100} % EA`],
    ["Capital inversionistas", PEOPLE.pool.org, c.junior.outstanding, "Tramo junior"],
  ];
  const due = owed(c);
  return (
    <section className="card" id="credito-cascada" data-testid="waterfall">
      <div className="panel-h">
        <h3>Cascada de pago</h3>
        <span className="note"><Info />Las ventas pagan en este orden. Si hay pérdida, la absorben primero los inversionistas.</span>
      </div>
      <ol className="cascade">
        {steps.map(([label, who, v, sub], i) => (
          <li key={label} className={v > 0n ? "due" : ""}>
            <span className="n">{i + 1}</span>
            <div>
              <b>{label}</b>
              <strong>{fmtCopM(S(v).cop)} <span>COP</span></strong>
              <small>{who} · {sub}</small>
            </div>
            {i < 3 ? <ArrowRight className="arrow" aria-hidden="true" /> : null}
          </li>
        ))}
      </ol>
      <div className="cascade-foot">
        <span className="muted">Total por pagar <b className="num">{fmtCopM(S(due).cop)} COP</b></span>
        <div className="grow" />
        {role === "client" ? (
          <button className="btn primary" onClick={onRepay} disabled={!accountsReady || due === 0n} data-testid="repay">
            <Banknote />Pagar con ventas
          </button>
        ) : (
          <span className="role-hint"><Info />Paga la promotora con el recaudo de ventas.</span>
        )}
      </div>
      {role === "client" && due === 0n ? <p className="role-hint pad"><Info />Disponible después del primer desembolso: hoy el crédito no tiene saldo ni intereses.</p> : null}
    </section>
  );
}

function TechDetail({ state, c, acta }: { state: CreditState; c: Credit.Credit; acta: ActaState | null }) {
  const t = c.terms;
  const link = (id?: string) =>
    id ? <a className="copy mono" href={`${EXPLORER}/contract/${id}`} target="_blank" rel="noopener noreferrer" title={id}>{short(id)}</a> : "…";
  const acct = (a: string) => <a className="copy mono" href={`${EXPLORER}/account/${a}`} target="_blank" rel="noopener noreferrer" title={a}>{short(a)}</a>;
  const root = c.presales_root != null ? `0x${c.presales_root.toString(16).padStart(64, "0")}` : null;
  return (
    <dl className="kv">
      <dt>Red</dt><dd>Stellar testnet</dd>
      <dt>Escala</dt>
      <dd>
        El crédito real es de {fmtCop(t.loan_cop)} COP a TRM {fmtRate(t.rate)}. En testnet se mueve a 1:{fmtNum(t.scale_div)}: el registro guarda{" "}
        <span className="mono">{fmtUsdcExact(loanStroops(t))}</span> USDC y la pantalla muestra la escala real.
      </dd>
      <dt>Contrato del crédito</dt><dd>{link(state.contractId)}</dd>
      <dt>Verificador de cobertura</dt><dd>{link(contractIdOf("covenant_verifier"))}</dd>
      <dt>Contrato de aprobaciones</dt><dd>{link(contractIdOf("invoices"))} (el desembolso exige el Acta 3 en estado pagado)</dd>
      {acta?.token ? <><dt>Token (USDC)</dt><dd>{link(acta.token)}</dd></> : null}
      <dt>Prueba de cobertura</dt><dd>Groth16 sobre BLS12‑381, 4 señales públicas (huella de preventas, crédito, cobertura, id), circuito <span className="mono">covenant_presales</span> de 16 preventas (Caatinga <span className="mono">ctg zk</span>), generada en el navegador con snarkjs</dd>
      <dt>Huella de preventas</dt><dd className="mono" title={root ?? ""}>{root ? short(root, 10, 8) : "Sin registrar"}</dd>
      <dt>Tramo senior en registro</dt><dd className="mono">{fmtUsdcExact(c.senior.funded)} de {fmtUsdcExact(c.senior.commitment)} USDC</dd>
      <dt>Tramo junior en registro</dt><dd className="mono">{fmtUsdcExact(c.junior.funded)} de {fmtUsdcExact(c.junior.commitment)} USDC</dd>
      <dt>Desembolsado en registro</dt><dd className="mono">{fmtUsdcExact(c.disbursed)} USDC</dd>
      <dt>Última causación</dt><dd>{fmtDateTime(c.last_accrual)} (interés simple sobre saldo, calculado en cada lectura)</dd>
      <dt>Promotora</dt><dd>{acct(t.developer)}</dd>
      <dt>Banco</dt><dd>{acct(t.bank)}</dd>
      <dt>Inversionistas</dt><dd>{acct(t.pool)}</dd>
      <dt>Fiducia</dt><dd>{acct(t.fiduciary)}</dd>
      <dt>Integración</dt><dd><span className="mono">@caatinga/client</span> con el binding <span className="mono">credit</span> generado por <span className="mono">ctg deploy</span>; firma local de cuentas demo</dd>
    </dl>
  );
}

// ---------------------------------------------------------------------------
// Modals

type Phase = { key: string; label: string };
type Run = { phase: string; failed?: { phase: string; message: string; detail?: string }; ms?: number; hash?: string; note?: string };

function Steps({ phases, run }: { phases: Phase[]; run: Run }) {
  const idx = phases.findIndex((p) => p.key === (run.failed?.phase ?? run.phase));
  return (
    <ol className="steps" data-testid="credit-progress">
      {phases.map((p, i) => {
        const failed = run.failed && i === idx;
        const done = run.phase === "done" || i < idx;
        const now = !run.failed && i === idx && run.phase !== "done";
        return (
          <li key={p.key} className={failed ? "fail" : done ? "done" : now ? "now" : ""}>
            {failed ? <CircleX /> : done ? <CircleCheck /> : now ? <Loader className="spin" /> : <CircleDashed />}
            <span>{p.label}</span>
            <small>{p.key === "proof" && run.ms && done ? `${(run.ms / 1000).toFixed(1)} s` : ""}</small>
          </li>
        );
      })}
    </ol>
  );
}

function RunResult({ run, ok }: { run: Run; ok: ReactNode }) {
  if (run.failed) {
    return (
      <div className="blocked" style={{ margin: "12px 0 0" }} data-testid="credit-failed">
        <div className="bh"><CircleX />No se completó</div>
        <ul><li><CircleAlert /><div><b>{run.failed.message}</b>{run.failed.detail ? <small>{run.failed.detail}</small> : null}</div><span /></li></ul>
      </div>
    );
  }
  if (run.phase === "done") {
    return (
      <div className="result ok" data-testid="credit-ok">
        <b>{ok}</b>
        {run.note ? <span>{run.note} </span> : null}
        {run.hash ? <TxLink hash={run.hash} label="Ver en el registro público" className="" /> : null}
      </div>
    );
  }
  return null;
}

const PROVE_PHASES: Phase[] = [
  { key: "artifacts", label: "Cargar el circuito de cobertura" },
  { key: "witness", label: "Sumar las preventas en este navegador" },
  { key: "proof", label: "Generar la prueba" },
  { key: "send", label: "Firmar como promotora y registrar" },
];

function ProveModal({ c, accounts, onClose, onTx }: { c: Credit.Credit; accounts: DemoAccounts; onClose: () => void; onTx: Props["onTx"] }) {
  const [run, setRun] = useState<Run | null>(null);
  const busy = run !== null && run.phase !== "done" && !run.failed;
  async function go() {
    let phase = "artifacts";
    const set = (r: Partial<Run>) => setRun((prev) => ({ ...(prev ?? { phase }), ...r }));
    setRun({ phase });
    try {
      const out = await proveCovenantInBrowser(c, CREDIT_ID, (s: ProveStage) => {
        phase = s;
        set({ phase: s });
      });
      if (c.presales_root != null && BigInt(out.publicSignals[0]!) !== c.presales_root) {
        set({ failed: { phase: "proof", message: "Las preventas de este navegador no coinciden con las registradas por la fiducia.", detail: "No se envió nada." } });
        return;
      }
      phase = "send";
      set({ phase, ms: out.ms });
      const tx = await submitCovenant(accounts, out.contractProof);
      set({ phase: "done", hash: tx.hash });
      await onTx("Cobertura de preventas probada. El crédito puede seguir desembolsando.", tx.hash);
    } catch (e) {
      const d = describeError(e, "credit");
      set({ failed: { phase, message: d.message, detail: d.detail } });
    }
  }
  return (
    <Modal
      title="Probar cobertura de preventas"
      labelId="m-prove-t"
      onClose={busy ? undefined : onClose}
      footer={
        run ? (
          busy ? undefined : <button className="btn" onClick={onClose} data-testid="credit-close">Cerrar</button>
        ) : (
          <>
            <button className="btn" onClick={onClose}>Cancelar</button>
            <button className="btn primary" onClick={() => void go()} data-testid="confirm-prove"><ShieldCheck />Generar prueba y registrar</button>
          </>
        )
      }
    >
      {run ? (
        <>
          <Steps phases={PROVE_PHASES} run={run} />
          <RunResult run={run} ok="Cobertura probada: cumple." />
        </>
      ) : (
        <>
          <p>La prueba demuestra que las preventas en fiducia cubren al menos el {c.terms.coverage_bps / 100} % del crédito. Se genera aquí y solo sale la prueba.</p>
          <dl className="sum">
            <dt>Crédito</dt><dd>{fmtCop(c.terms.loan_cop)} COP</dd>
            <dt>Cobertura mínima</dt><dd>{c.terms.coverage_bps / 100} %</dd>
            <dt>Preventas</dt><dd>{PRESALES_COUNT} unidades, montos privados</dd>
            <dt>Firmas como</dt><dd>Promotora · {PEOPLE.client.name}, {PEOPLE.client.org}</dd>
          </dl>
          <div className="warn"><EyeOff />Los montos de cada preventa no salen de este navegador: no van al registro público ni al servicio de firma.</div>
        </>
      )}
    </Modal>
  );
}

const ROOT_PHASES: Phase[] = [
  { key: "artifacts", label: "Cargar el circuito de cobertura" },
  { key: "witness", label: "Calcular la huella de las preventas" },
  { key: "send", label: "Firmar como fiducia y registrar" },
];

function RootModal({ c, accounts, onClose, onTx }: { c: Credit.Credit; accounts: DemoAccounts; onClose: () => void; onTx: Props["onTx"] }) {
  const [run, setRun] = useState<Run | null>(null);
  const busy = run !== null && run.phase !== "done" && !run.failed;
  async function go() {
    let phase = "artifacts";
    const set = (r: Partial<Run>) => setRun((prev) => ({ ...(prev ?? { phase }), ...r }));
    setRun({ phase });
    try {
      const root = await computePresalesRoot(c, CREDIT_ID, (s) => {
        if (s === "proof") return;
        phase = s;
        set({ phase: s });
      });
      phase = "send";
      set({ phase, note: c.presales_root === root ? "La huella coincide con la registrada: las preventas no cambiaron." : "Huella nueva registrada." });
      const tx = await setPresalesRoot(accounts, root);
      set({ phase: "done", hash: tx.hash });
      await onTx("Preventas registradas por la fiducia. La promotora debe probar la cobertura de nuevo.", tx.hash);
    } catch (e) {
      const d = describeError(e, "credit");
      set({ failed: { phase, message: d.message, detail: d.detail } });
    }
  }
  return (
    <Modal
      title="Registrar preventas"
      labelId="m-root-t"
      onClose={busy ? undefined : onClose}
      footer={
        run ? (
          busy ? undefined : <button className="btn" onClick={onClose} data-testid="credit-close">Cerrar</button>
        ) : (
          <>
            <button className="btn" onClick={onClose}>Cancelar</button>
            <button className="btn primary" onClick={() => void go()} data-testid="confirm-root"><FileCheck />Registrar preventas</button>
          </>
        )
      }
    >
      {run ? (
        <>
          <Steps phases={ROOT_PHASES} run={run} />
          <RunResult run={run} ok="Preventas registradas." />
        </>
      ) : (
        <>
          <p>La fiducia registra una huella de las {PRESALES_COUNT} preventas que custodia. En el registro público queda solo la huella, no los montos.</p>
          <dl className="sum">
            <dt>Preventas</dt><dd>{PRESALES_COUNT} contratos de compraventa</dd>
            <dt>Firmas como</dt><dd>Fiducia · {PEOPLE.fiduciary.name}, {PEOPLE.fiduciary.org}</dd>
          </dl>
          <div className="warn"><Info />Al registrar, la cobertura queda por probar y el contrato frena los desembolsos hasta que la promotora la pruebe de nuevo.</div>
        </>
      )}
    </Modal>
  );
}

function DisburseModal(props: {
  c: Credit.Credit;
  acta: ActaState | null;
  role: Role;
  accounts: DemoAccounts;
  onClose: () => void;
  onTx: Props["onTx"];
  onError: (t: string) => void;
}) {
  const { c } = props;
  const [busy, setBusy] = useState(false);
  const paid = props.acta?.invoice?.paid ?? 0n;
  const amount = paid / BigInt(c.terms.scale_div);
  const sp = split(amount, c.terms);
  const S = (x: bigint) => creditScale(x, c.terms.rate, c.terms.scale_div);
  const signer = creditSigner(props.role);
  return (
    <Modal
      title="Liberar desembolso del Acta 3"
      labelId="m-disb-t"
      onClose={busy ? undefined : props.onClose}
      footer={
        <>
          <button className="btn" onClick={props.onClose} disabled={busy}>Cancelar</button>
          <button
            className="btn primary"
            disabled={busy}
            data-testid="confirm-disburse"
            onClick={async () => {
              setBusy(true);
              try {
                const tx = await disburse(props.accounts, props.role);
                props.onClose();
                await props.onTx(`Desembolso del Acta 3 liberado: ${fmtCopM(S(amount).cop)} COP a la promotora.`, tx.hash);
              } catch (e) {
                props.onError(describeError(e, "credit").message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? <RefreshCw className="spin" /> : <Banknote />}{busy ? "Firmando…" : "Liberar desembolso"}
          </button>
        </>
      }
    >
      <p>El acta está aprobada y sellada. El crédito reembolsa a la promotora el valor pagado al contratista.</p>
      <dl className="sum">
        <dt>Desembolso</dt><dd>{fmtCop(Math.round(S(amount).cop))} COP</dd>
        <dt>Desde el banco ({c.terms.senior_bps / 100} %)</dt><dd>{fmtCop(Math.round(S(sp.senior).cop))} COP</dd>
        <dt>Desde inversionistas ({100 - c.terms.senior_bps / 100} %)</dt><dd>{fmtCop(Math.round(S(sp.junior).cop))} COP</dd>
        <dt>Firmas como</dt><dd>{creditLabel(signer)} · {PEOPLE[signer].name}</dd>
      </dl>
      <div className="warn"><Info />Cualquier parte puede liberarlo: el contrato revisa el sello del acta y la cobertura de preventas.</div>
    </Modal>
  );
}

function RepayModal(props: {
  c: Credit.Credit;
  accounts: DemoAccounts;
  onClose: () => void;
  onTx: Props["onTx"];
  onError: (t: string) => void;
  S: Scale;
}) {
  const { c, S } = props;
  const due = owed(c);
  const [text, setText] = useState(() => fmtCop(Math.round(S(due).cop)));
  const [busy, setBusy] = useState(false);
  const cop = parseIntLoose(text);
  const stroops = cop !== null ? copToCreditStroops(cop, c.terms.rate, c.terms.scale_div) : 0n;
  const w = waterfall(c, stroops);
  const rows: [string, bigint][] = [
    ["1 · Intereses banco", w.si],
    ["2 · Capital banco", w.sp],
    ["3 · Intereses inversionistas", w.ji],
    ["4 · Capital inversionistas", w.jp],
  ];
  return (
    <Modal
      title="Pagar con ventas"
      labelId="m-repay-t"
      onClose={busy ? undefined : props.onClose}
      footer={
        <>
          <button className="btn" onClick={props.onClose} disabled={busy}>Cancelar</button>
          <button
            className="btn primary"
            disabled={busy || w.total <= 0n}
            data-testid="confirm-repay"
            onClick={async () => {
              setBusy(true);
              try {
                const tx = await repay(props.accounts, w.total);
                props.onClose();
                await props.onTx(`Pago registrado: ${fmtCopM(S(w.total).cop)} COP repartidos en cascada.`, tx.hash);
              } catch (e) {
                props.onError(describeError(e, "credit").message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? <RefreshCw className="spin" /> : <Banknote />}{busy ? "Firmando…" : "Pagar"}
          </button>
        </>
      }
    >
      <label className="lbl" htmlFor="repay-amt">Recaudo de ventas a aplicar (COP)</label>
      <input id="repay-amt" className="field-in" inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)} data-testid="repay-amount" />
      <dl className="sum" style={{ marginTop: 12 }}>
        {rows.map(([label, v]) => (
          <Fragment key={label}><dt>{label}</dt><dd>{fmtCop(Math.round(S(v).cop))} COP</dd></Fragment>
        ))}
        <dt>Total aplicado</dt><dd>{fmtCop(Math.round(S(w.total).cop))} COP</dd>
      </dl>
      {w.rest > 0n ? <div className="warn"><Info />El excedente de {fmtCop(Math.round(S(w.rest).cop))} COP no se cobra: el contrato solo toma lo adeudado.</div> : null}
      <div className="warn"><Users />Paga la promotora con su saldo de USDC. El banco cobra antes que los inversionistas.</div>
    </Modal>
  );
}
