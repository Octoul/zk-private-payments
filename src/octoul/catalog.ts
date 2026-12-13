// Off-chain project data for the Altavista 93 demo: names of people, item descriptions and the
// sample rows of other documents. Everything about Acta 3 that matters (status, quantities,
// prices caps, escrow, seals) is read from the chain.
import type { Role } from "./demo-accounts.js";

export const PROJECT = {
  code: "AV93",
  name: "Altavista 93",
  company: "Promotora Navarra",
  description: "Torre residencial de 24 pisos · Chicó Navarra, Bogotá",
  contractValueCop: 2_418_600_000,
};

export const PEOPLE: Record<Role, { name: string; org: string; initials: string; label: string; avatar: string }> = {
  client: { name: "Andrés Rojas", org: "Promotora Navarra", initials: "AR", label: "Cliente", avatar: "av-steel" },
  supervisor: { name: "Laura Méndez", org: "Intercivil Ingenieros", initials: "LM", label: "Interventoría", avatar: "av-rust" },
  contractor: { name: "Jorge Pardo", org: "Cimientos Andinos S.A.S.", initials: "JP", label: "Contratista", avatar: "av-slate" },
  bank: { name: "Camila Ortiz", org: "Banco Cordillera", initials: "CO", label: "Banco", avatar: "av-ochre" },
  pool: { name: "Martín Gil", org: "Fondo Altavista 93", initials: "MG", label: "Inversionistas", avatar: "av-taupe" },
  fiduciary: { name: "Diana Cárdenas", org: "Fiduciaria Monserrate", initials: "DC", label: "Fiducia", avatar: "av-dusk" },
};

/** How each role reads in the credit module (the works client is the developer there). */
export const CREDIT_LABEL: Partial<Record<Role, string>> = { client: "Promotora" };
export const creditLabel = (r: Role) => CREDIT_LABEL[r] ?? PEOPLE[r].label;

/** Contract symbols for roles (`supervisr`, `contractr` fit in a short symbol). */
export function roleFromSymbol(symbol: string): Role {
  if (symbol.startsWith("supervis")) return "supervisor";
  if (symbol.startsWith("contract")) return "contractor";
  return "client";
}

export const ITEMS = [
  { name: "Concreto 3000 psi", unit: "m³", note: "Zapatas y placa" },
  { name: "Acero de refuerzo 60 ksi", unit: "kg", note: "Figurado" },
  { name: "Excavación mecánica", unit: "m³", note: "Con retiro" },
  { name: "Formaleta muros y placa", unit: "m²", note: "Metálica" },
];

/** Contractor's private defaults (never sent anywhere): total 164.435.000 COP. */
export const DEFAULT_QTY = [118, 9750, 300, 440];
export const DEFAULT_PRICE = [700000, 5300, 36000, 44000];

export const ACTA = {
  id: "AP‑003",
  title: "Acta 3 · Cimentación y sótanos",
  period: "1 nov a 30 nov 2026",
  doc: "Altavista 93 / Acta 3 / Cimentacion y sotanos",
};

export type SampleRow = {
  id: string;
  title: string;
  sub: string;
  stage: string;
  amount: number;
  status: "ok" | "rev" | "rej" | "draft";
  bic?: Role;
  seal: { kind: "ok" | "part" | "none" | "rej"; title?: string; sub?: string };
};

export const SAMPLE_BEFORE: SampleRow[] = [
  { id: "OF‑001", title: "Oferta económica, paquete estructura", sub: "Precio global con análisis de precios privado", stage: "Oferta", amount: 2_418_600_000, status: "ok", seal: { kind: "ok", title: "02 sep 2026", sub: "Andrés Rojas · Promotora" } },
  { id: "AP‑001", title: "Acta 1 · Preliminares y descapote", sub: "Hito 1 · 14.204,88 USDC pagados", stage: "Actas parciales", amount: 58_240_000, status: "ok", seal: { kind: "ok", title: "08 oct 2026", sub: "Laura Méndez · Intercivil" } },
  { id: "AP‑002", title: "Acta 2 · Pantallas y excavación", sub: "Hito 2 · 23.442,68 USDC pagados", stage: "Actas parciales", amount: 96_115_000, status: "ok", seal: { kind: "ok", title: "12 nov 2026", sub: "Laura Méndez · Intercivil" } },
];

export const SAMPLE_AFTER: SampleRow[] = [
  { id: "AP‑004", title: "Acta 4 · Estructura sótano 1 a piso 2", sub: "Hito 4 · sin presentar", stage: "Actas parciales", amount: 121_300_000, status: "draft", bic: "contractor", seal: { kind: "none", sub: "Sin firmas" } },
  { id: "OC‑001", title: "Refuerzo de muro pantalla, eje C", sub: "Aditivo · solicitado por interventoría", stage: "Órdenes de cambio", amount: 12_880_000, status: "rev", bic: "client", seal: { kind: "part", title: "1 de 2 firmas", sub: "Intercivil · 09 dic" } },
  { id: "OC‑002", title: "Cambio de membrana en foso de ascensores", sub: "Deductivo · acordado en comité", stage: "Órdenes de cambio", amount: -4_150_000, status: "ok", seal: { kind: "ok", title: "28 nov 2026", sub: "Andrés Rojas · Promotora" } },
  { id: "OC‑003", title: "Bombeo adicional por nivel freático", sub: "Aditivo · sin soporte de cantidades", stage: "Órdenes de cambio", amount: 7_420_000, status: "rej", bic: "contractor", seal: { kind: "rej", title: "03 dic 2026", sub: "Laura Méndez · Intercivil" } },
];

/** Paid before Acta 3 (sample history): actas 1 and 2. */
export const PREVIOUS_PAID_USDC = 14_204.88 + 23_442.68;
export const PREVIOUS_APPROVED_COP = 58_240_000 + 96_115_000;

// ---------------------------------------------------------------------------
// Construction credit (module Crédito)

export const CREDIT_ID = 1;

/** Disbursements of actas 1 and 2 are sample history: the credit went live with Acta 3. */
export const CREDIT_SAMPLES = [
  { milestone: 1, id: "AP‑001", title: "Acta 1 · Preliminares y descapote", cop: 58_240_000, date: "09 oct 2026" },
  { milestone: 2, id: "AP‑002", title: "Acta 2 · Pantallas y excavación", cop: 96_115_000, date: "13 nov 2026" },
];
