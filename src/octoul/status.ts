import type { Role } from "./demo-accounts.js";

/** Contract `Status`: 0 Open, 1 Certified, 2 InReview, 3 Rejected, 4 Paid. */
export type StatusInfo = { pill: "ok" | "rev" | "rej" | "draft"; label: string; bic: Role | null };

export function statusInfo(status: number | undefined): StatusInfo {
  switch (status) {
    case 0: return { pill: "draft", label: "Por certificar", bic: "supervisor" };
    case 1: return { pill: "draft", label: "Por presentar", bic: "contractor" };
    case 2: return { pill: "rev", label: "En revisión", bic: "supervisor" };
    case 3: return { pill: "rej", label: "Rechazado", bic: "contractor" };
    case 4: return { pill: "ok", label: "Aprobado", bic: null };
    default: return { pill: "draft", label: "Sin datos", bic: null };
  }
}

export const ACTION_LABEL: Record<string, string> = {
  created: "Creó el hito y depositó los fondos",
  certified: "Certificó cantidades",
  submitted: "Presentó el acta",
  rejected: "Rechazó con observaciones",
  approved: "Aprobó y liberó el pago",
};
