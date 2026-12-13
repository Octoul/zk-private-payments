import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, Loader } from "lucide-react";
import { ActaView } from "./components/ActaView.js";
import { CreditView } from "./components/CreditView.js";
import type { BlockedAttempt } from "./components/Compose.js";
import { ListView } from "./components/ListView.js";
import { Crumbs, ProjectHeader, TopBar, type CreditTab } from "./components/Shell.js";
import { Toasts, type Toast } from "./components/bits.js";
import { contractIdOf } from "./caatinga.js";
import { approveInvoice, describeError, loadActa, MILESTONE_ID, rejectInvoice, sha256, type ActaState } from "./octoul/chain.js";
import { ACTA } from "./octoul/catalog.js";
import { fetchDemoAccounts, ROLES, type DemoAccounts, type Role } from "./octoul/demo-accounts.js";
import { loadCredit, type CreditState } from "./octoul/credit.js";
import { copToUsdc, fmtUsdc } from "./octoul/format.js";

export type Theme = "system" | "light" | "dark";

function applyTheme(t: Theme) {
  const root = document.documentElement;
  if (t === "light" || t === "dark") root.dataset.theme = t;
  else delete root.dataset.theme;
}

type Route = "lista" | "acta" | "credito";
const routeOf = (hash: string): Route => (hash === "#acta-3" ? "acta" : hash.startsWith("#credito") ? "credito" : "lista");
const creditTabOf = (hash: string): CreditTab =>
  hash === "#credito-desembolsos" ? "desembolsos" : hash === "#credito-cobertura" ? "cobertura" : hash === "#credito-cascada" ? "cascada" : "resumen";
export type Stage = "todas" | "oferta" | "actas" | "ordenes" | "liquidacion";
const stageOf = (hash: string): Stage =>
  hash === "#lista-oferta" ? "oferta" : hash === "#lista-actas" ? "actas" : hash === "#lista-ordenes" ? "ordenes" : hash === "#lista-liquidacion" ? "liquidacion" : "todas";

const blockedKey = () => `octoul-blocked-${contractIdOf("invoices") ?? "none"}`;

export default function App() {
  const [route, setRoute] = useState<Route>(() => routeOf(location.hash));
  const [hash, setHash] = useState(() => location.hash);
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem("octoul-theme") as Theme) || "system");
  const [role, setRole] = useState<Role>(() => {
    const saved = localStorage.getItem("octoul-role") as Role | null;
    return saved && ROLES.includes(saved) ? saved : "contractor";
  });
  const [credit, setCredit] = useState<CreditState | null>(null);
  const [creditError, setCreditError] = useState<string | null>(null);
  const [creditRefreshing, setCreditRefreshing] = useState(false);
  const [accounts, setAccounts] = useState<DemoAccounts | null>(null);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [acta, setActa] = useState<ActaState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [baseline, setBaseline] = useState<ActaState["balances"] | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [freshStep, setFreshStep] = useState(false);
  const [blocked, setBlocked] = useState<BlockedAttempt[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(blockedKey()) ?? "[]");
    } catch {
      return [];
    }
  });
  const toastId = useRef(1);
  const hash0 = useRef(location.hash);

  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem("octoul-theme", theme);
  }, [theme]);
  useEffect(() => localStorage.setItem("octoul-role", role), [role]);
  useEffect(() => localStorage.setItem(blockedKey(), JSON.stringify(blocked)), [blocked]);

  useEffect(() => {
    const onHash = () => {
      const prev = routeOf(hash0.current);
      hash0.current = location.hash;
      setHash(location.hash);
      setRoute(routeOf(location.hash));
      if (prev !== routeOf(location.hash)) window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    fetchDemoAccounts().then(setAccounts, (e: Error) => setAccountsError(e.message));
  }, []);

  const toast = useCallback((t: Omit<Toast, "id">) => {
    const id = toastId.current++;
    setToasts((list) => [...list, { ...t, id }]);
    setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), t.kind === "err" ? 12000 : 10000);
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const next = await loadActa(MILESTONE_ID);
      setActa(next);
      setLoadError(null);
      setBaseline((b) => b ?? next.balances);
      return next;
    } catch (e) {
      setLoadError(describeError(e).message);
      return null;
    } finally {
      setRefreshing(false);
    }
  }, []);

  const refreshCredit = useCallback(async () => {
    setCreditRefreshing(true);
    try {
      const next = await loadCredit();
      setCredit(next);
      setCreditError(null);
      return next;
    } catch (e) {
      setCreditError(describeError(e, "credit").message);
      return null;
    } finally {
      setCreditRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    void refreshCredit();
  }, [refresh, refreshCredit]);

  const go = (r: Route) => {
    location.hash = r === "acta" ? "#acta-3" : r === "credito" ? "#credito" : "#lista";
  };

  async function afterTx(text: string, hash?: string) {
    toast({ kind: "ok", text, hash });
    await Promise.all([refresh(), refreshCredit()]);
  }

  async function approve(): Promise<boolean> {
    if (!accounts || !acta?.milestone || !acta.invoice) return false;
    try {
      const version = acta.seals.filter((s) => s.action === "submitted").length;
      const tx = await approveInvoice(accounts, MILESTONE_ID, await sha256(`${ACTA.doc} / Aprobacion v${version}`));
      setFreshStep(true);
      setTimeout(() => setFreshStep(false), 1500);
      await afterTx(`Acta 3 aprobada. Pago de ${fmtUsdc(copToUsdc(acta.invoice.total, acta.milestone.rate))} USDC liberado al contratista.`, tx.hash);
      return true;
    } catch (e) {
      toast({ kind: "err", text: describeError(e).message });
      return false;
    }
  }

  async function reject(text: string): Promise<boolean> {
    if (!accounts) return false;
    try {
      const tx = await rejectInvoice(accounts, MILESTONE_ID, await sha256(text));
      await afterTx("Observaciones selladas. El acta vuelve al contratista.", tx.hash);
      return true;
    } catch (e) {
      toast({ kind: "err", text: describeError(e).message });
      return false;
    }
  }

  return (
    <>
      <TopBar
        role={role}
        onRole={setRole}
        theme={theme}
        onTheme={setTheme}
        accountsReady={accounts !== null}
        available={accounts ? ROLES.filter((r) => accounts[r]) : []}
      />
      <div className="page">
        <Crumbs route={route} creditTab={creditTabOf(hash)} />
        <ProjectHeader acta={acta} tool={route === "credito" ? "credito" : "aprobaciones"} />
        {accountsError ? (
          <div className="alert" style={{ marginTop: 14 }}>
            <CircleAlert />
            <div><b>Las cuentas demo no están disponibles.</b><small>{accountsError} Se puede consultar, pero no firmar.</small></div>
          </div>
        ) : null}
        {loadError && !acta ? (
          <div className="alert" style={{ marginTop: 14 }}>
            <CircleAlert />
            <div><b>No se pudo leer el registro público.</b><small>{loadError}</small></div>
          </div>
        ) : null}
        {route === "credito" ? (
          <CreditView
            tab={creditTabOf(hash)}
            state={credit}
            error={creditError}
            acta={acta}
            role={role}
            accounts={accounts}
            refreshing={creditRefreshing}
            onRefresh={() => void Promise.all([refreshCredit(), refresh()])}
            onTx={afterTx}
            onError={(text) => toast({ kind: "err", text })}
          />
        ) : route === "lista" ? (
          <ListView acta={acta} stage={stageOf(hash)} onOpen={() => go("acta")} />
        ) : acta ? (
          <ActaView
            acta={acta}
            role={role}
            accounts={accounts}
            baseline={baseline}
            blocked={blocked}
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            onSubmitted={(hash) => void afterTx("Acta presentada con verificación superada. Queda en revisión de la interventoría.", hash)}
            onBlocked={(b) => setBlocked((list) => [...list, { ...b, id: Date.now(), at: Date.now() }])}
            onApprove={approve}
            onReject={reject}
            freshStep={freshStep}
            credit={credit}
          />
        ) : !loadError ? (
          <div className="card skeleton" style={{ marginTop: 14 }}><Loader className="spin" />Leyendo el acta del registro público…</div>
        ) : null}
      </div>
      <Toasts toasts={toasts} onClose={(id) => setToasts((l) => l.filter((t) => t.id !== id))} />
    </>
  );
}
