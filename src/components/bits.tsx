import { useEffect, type ReactNode } from "react";
import { CircleAlert, CircleCheck, ExternalLink, X } from "lucide-react";
import { PEOPLE } from "../octoul/catalog.js";
import type { Role } from "../octoul/demo-accounts.js";
import { EXPLORER } from "../octoul/chain.js";
import { short } from "../octoul/format.js";

export function Pill({ kind, children, icon }: { kind: "ok" | "rev" | "rej" | "draft"; children: ReactNode; icon?: ReactNode }) {
  return <span className={`pill ${kind}`}>{icon}{children}</span>;
}

export function Bic({ role }: { role: Role }) {
  const p = PEOPLE[role];
  return (
    <div className="bic">
      <span className={`avatar ${p.avatar}`}>{p.initials}</span>
      <div><b>{p.name}</b><small>{p.org.split(" ")[0]}</small></div>
    </div>
  );
}

export function TxLink({ hash, label, className = "ledger mono" }: { hash: string; label?: ReactNode; className?: string }) {
  return (
    <a className={className} href={`${EXPLORER}/tx/${hash}`} target="_blank" rel="noopener noreferrer">
      {label ?? short(hash)} <ExternalLink />
    </a>
  );
}

export function Modal(props: {
  title: string;
  onClose?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  labelId: string;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && props.onClose) props.onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [props.onClose]);
  return (
    <div
      className="scrim open"
      role="dialog"
      aria-modal="true"
      aria-labelledby={props.labelId}
      onClick={(e) => {
        if (e.target === e.currentTarget && props.onClose) props.onClose();
      }}
    >
      <div className="modal">
        <div className="mh">
          <h3 id={props.labelId}>{props.title}</h3>
          {props.onClose ? <button className="icon-btn" aria-label="Cerrar" onClick={props.onClose}><X /></button> : null}
        </div>
        <div className="mb">{props.children}</div>
        {props.footer ? <div className="mf">{props.footer}</div> : null}
      </div>
    </div>
  );
}

export type Toast = { id: number; kind: "ok" | "err"; text: string; hash?: string };

export function Toasts({ toasts, onClose }: { toasts: Toast[]; onClose: (id: number) => void }) {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} data-testid="toast">
          {t.kind === "ok" ? <CircleCheck /> : <CircleAlert />}
          <span>{t.text}</span>
          {t.hash ? <TxLink hash={t.hash} label="Ver transacción" className="" /> : null}
          <button className="x" aria-label="Cerrar aviso" onClick={() => onClose(t.id)}><X /></button>
        </div>
      ))}
    </div>
  );
}
