import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, Hexagon, Landmark, Monitor, Moon, Stamp, Sun } from "lucide-react";
import { PEOPLE, PROJECT } from "../octoul/catalog.js";
import { ROLES, type Role } from "../octoul/demo-accounts.js";
import type { ActaState } from "../octoul/chain.js";
import { fmtCop, fmtRate, fmtUsdcNumber } from "../octoul/format.js";
import type { Theme } from "../App.js";

export type Tool = "aprobaciones" | "credito";
export type CreditTab = "resumen" | "desembolsos" | "cobertura" | "cascada";
export const CREDIT_TABS: Record<CreditTab, { label: string; hash: string }> = {
  resumen: { label: "Resumen", hash: "#credito" },
  desembolsos: { label: "Desembolsos", hash: "#credito-desembolsos" },
  cobertura: { label: "Cobertura", hash: "#credito-cobertura" },
  cascada: { label: "Cascada", hash: "#credito-cascada" },
};

/** Name shown for each role in the "Ver como" list. */
export const VIEW_LABEL: Record<Role, string> = {
  client: "Promotora", supervisor: "Interventoría", contractor: "Contratista", bank: "Banco", pool: "Inversionistas", fiduciary: "Fiducia",
};

/** Closes a popover when clicking outside of it. */
function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

function toolOf() {
  return window.location.hash.startsWith("#credito") ? "Crédito constructor" : "Aprobaciones";
}

export function TopBar(props: {
  role: Role;
  onRole: (r: Role) => void;
  theme: Theme;
  onTheme: (t: Theme) => void;
  accountsReady: boolean;
  /** Roles with a local demo identity. */
  available: Role[];
}) {
  const [tool, setTool] = useState(toolOf());
  const [menu, setMenu] = useState(false);
  const menuRef = useOutside(menu, () => setMenu(false));
  const me = PEOPLE[props.role];
  useEffect(() => {
    const close = () => { setMenu(false); setTool(toolOf()); };
    window.addEventListener("hashchange", close);
    return () => window.removeEventListener("hashchange", close);
  }, []);

  return (
    <header className="topbar">
      <a className="brand" href="#lista"><span className="brand-mark"><Hexagon /></span><span>Octoul</span></a>
      <div className="bar-proj"><small>{PROJECT.company}</small><b>{PROJECT.code} · {PROJECT.name}</b></div>
      <div className="bar-proj bar-tool"><small>Herramienta</small><b>{tool}</b></div>
      <div className="bar-spacer" />
      <div className="me-wrap" ref={menuRef}>
        <button
          type="button"
          className="me-btn"
          aria-haspopup="true"
          aria-expanded={menu}
          aria-label={`Cuenta. Viendo como ${VIEW_LABEL[props.role]}`}
          data-testid="me-menu"
          onClick={(e) => {
            e.stopPropagation();
            setMenu((m) => !m);
          }}
        >
          <span className="me-role">{VIEW_LABEL[props.role]}</span>
          <span className={`avatar ${me.avatar}`}>{me.initials}</span>
        </button>
        <div className={`menu me-menu${menu ? " open" : ""}`} role="menu">
          <h4>Ver como</h4>
          {ROLES.map((r) => (
            <button
              key={r}
              type="button"
              role="menuitemradio"
              aria-checked={props.role === r}
              className="item"
              data-role={r}
              disabled={!props.accountsReady || !props.available.includes(r)}
              onClick={() => {
                props.onRole(r);
                setMenu(false);
              }}
            >
              <span className={`avatar ${PEOPLE[r].avatar}`}>{PEOPLE[r].initials}</span>
              <span><b>{PEOPLE[r].name}</b><small>{VIEW_LABEL[r]} · {PEOPLE[r].org}</small></span>
              {props.role === r ? <Check className="ic-sm ok" /> : null}
            </button>
          ))}
          <hr />
          <h4>Apariencia</h4>
          <div className="seg" role="group" aria-label="Tema">
            {([["system", "Sistema", Monitor], ["light", "Claro", Sun], ["dark", "Oscuro", Moon]] as const).map(([t, label, Icon]) => (
              <button key={t} type="button" aria-pressed={props.theme === t} onClick={() => props.onTheme(t)}>
                <Icon />{label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </header>
  );
}

type Route = "lista" | "acta" | "credito";

export function Crumbs({ route, creditTab }: { route: Route; creditTab: CreditTab }) {
  const cur = { color: "var(--ink)" };
  return (
    <nav className="crumbs" aria-label="Ruta">
      <a href="#lista">{PROJECT.name}</a><ChevronRight />
      {route === "credito" ? (
        creditTab === "resumen" ? <span style={cur}>Crédito</span> : (
          <><a href="#credito">Crédito</a><ChevronRight /><span style={cur}>{CREDIT_TABS[creditTab].label}</span></>
        )
      ) : route === "acta" ? (
        <><a href="#lista">Aprobaciones</a><ChevronRight /><a href="#lista-actas">Actas parciales</a><ChevronRight /><span style={cur}>Acta 3</span></>
      ) : (
        <span style={cur}>Aprobaciones</span>
      )}
    </nav>
  );
}

export function ProjectHeader({ acta, tool }: { acta: ActaState | null; tool: Tool }) {
  const m = acta?.milestone;
  const paidNow = acta?.invoice && acta.invoice.paid > 0n ? Number(acta.invoice.paid) / 1e7 : 0;
  const approvedNow = m?.status === 4 && acta?.invoice ? Number(acta.invoice.total) : 0;

  return (
    <section className="proj-head">
      <div className="thumb"><Building /></div>
      <div className="proj-title">
        <h1>{PROJECT.name} · Bogotá</h1>
        <p>
          {PEOPLE.client.org} · interventoría {PEOPLE.supervisor.org} · contratista {PEOPLE.contractor.org}
        </p>
        <nav className="proj-tabs" aria-label="Secciones del proyecto">
          <a href="#lista" className={tool === "aprobaciones" ? "on" : ""} aria-current={tool === "aprobaciones" ? "page" : undefined}><Stamp />Aprobaciones</a>
          <a href="#credito" className={tool === "credito" ? "on" : ""} aria-current={tool === "credito" ? "page" : undefined}><Landmark />Crédito</a>
        </nav>
      </div>
      <div className="kpis">
        <div className="kpi"><small>Valor contratado</small><b>{fmtCop(PROJECT.contractValueCop)}<span>COP</span></b></div>
        <div className="kpi"><small>Aprobado</small><b>{fmtCop(approvedNow)}<span>COP</span></b></div>
        <div className="kpi"><small>Pagado</small><b>{fmtUsdcNumber(paidNow)}<span>USDC</span></b></div>
        <div className="kpi hide-sm"><small>TRM fija</small><b>{m ? fmtRate(m.rate) : "…"}<span>COP/USD</span></b></div>
      </div>
    </section>
  );
}

/** Isometric wireframe building (cover geometry of the BIM review), basements highlighted. */
export function Building() {
  const S = 24, OX = 60, OY = 210;
  const P = (x: number, y: number, z: number): [number, number] => [OX + (x + y) * 0.866 * S, OY + (0.5 * x - 0.5 * y - z) * S];
  const els: JSX.Element[] = [];
  let k = 0;
  const pts: [number, number][] = [];
  const pt = (p: [number, number]) => p.map((v) => v.toFixed(1)).join(",");
  function prism(x: number, y: number, z: number, dx: number, dy: number, dz: number, o: { color?: string; fill?: string; w?: number; step?: number } = {}) {
    const c = o.color ?? "var(--build)", w = o.w ?? 2.4;
    if (o.fill) {
      els.push(<polygon key={k++} points={[P(x, y, z + dz), P(x + dx, y, z + dz), P(x + dx, y + dy, z + dz), P(x, y + dy, z + dz)].map(pt).join(" ")} fill={o.fill} opacity={0.5} />);
      els.push(<polygon key={k++} points={[P(x, y, z), P(x + dx, y, z), P(x + dx, y, z + dz), P(x, y, z + dz)].map(pt).join(" ")} fill={o.fill} opacity={0.32} />);
      els.push(<polygon key={k++} points={[P(x + dx, y, z), P(x + dx, y + dy, z), P(x + dx, y + dy, z + dz), P(x + dx, y, z + dz)].map(pt).join(" ")} fill={o.fill} opacity={0.2} />);
    }
    const line = (a: [number, number, number], b: [number, number, number], op = 1) => {
      const p1 = P(...a), p2 = P(...b);
      pts.push(p1, p2);
      els.push(<line key={k++} x1={p1[0]} y1={p1[1]} x2={p2[0]} y2={p2[1]} stroke={c} strokeWidth={w} opacity={op} strokeLinecap="round" />);
    };
    const ring = (zz: number) => {
      line([x, y, zz], [x + dx, y, zz]); line([x + dx, y, zz], [x + dx, y + dy, zz]);
      line([x + dx, y + dy, zz], [x, y + dy, zz]); line([x, y + dy, zz], [x, y, zz]);
    };
    ring(z); ring(z + dz);
    for (const [px, py] of [[0, 0], [dx, 0], [dx, dy], [0, dy]]) line([x + px, y + py, z], [x + px, y + py, z + dz]);
    for (let h = 1; h < dz; h += o.step ?? 1) { line([x, y, z + h], [x + dx, y, z + h], 0.4); line([x + dx, y, z + h], [x + dx, y + dy, z + h], 0.4); }
  }
  prism(0, 0, -2.4, 4, 3, 2.4, { color: "var(--accent)", fill: "var(--accent)", w: 2.8, step: 1.2 });
  prism(0, 0, 0, 4, 3, 2, { color: "var(--build-dim)" });
  prism(0.6, 0.5, 2, 2.6, 2, 5, { color: "var(--build-dim)" });
  prism(1.1, 0.9, 7, 1.4, 1.2, 1.4, { color: "var(--build-dim)" });
  prism(4.6, 0.4, 0, 2.2, 2.2, 1.4, { color: "var(--build-dim)" });
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), m = 6;
  const minX = Math.min(...xs) - m, minY = Math.min(...ys) - m;
  const vb = `${minX.toFixed(1)} ${minY.toFixed(1)} ${(Math.max(...xs) - minX + m).toFixed(1)} ${(Math.max(...ys) - minY + m).toFixed(1)}`;
  return (
    <svg className="building" viewBox={vb} role="img" aria-label="Altavista 93, sótanos resaltados como hito actual">
      {els}
    </svg>
  );
}
