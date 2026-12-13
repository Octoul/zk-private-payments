
import { Buffer } from 'buffer';

    /**
 * Error Enum: Error
 */
export const Error = {
  1 : { message: "UnknownCredit" },
  2 : { message: "CreditExists" },
  3 : { message: "InvalidTerms" },
  4 : { message: "NotAFunder" },
  5 : { message: "OverCommitment" },
  6 : { message: "NoPresalesRoot" },
  7 : { message: "InvalidCovenantProof" },
  8 : { message: "CovenantNotMet" },
  9 : { message: "ActaNotApproved" },
  10 : { message: "AlreadyDisbursed" },
  11 : { message: "InsufficientFunds" },
  12 : { message: "NothingOwed" },
  13 : { message: "Closed" }
}

export interface Error {
  message: string;
}

/**
 * Struct: Proof
 */
export interface Proof {
  a: Buffer;
  b: Buffer;
  c: Buffer;
}

/**
 * Struct: Terms
 */
export interface Terms {
  bank: string;
  /**
   * Minimum presales coverage of the loan, in basis points (6000 = 60 %).
   */
  coverage_bps: number;
  developer: string;
  fiduciary: string;
  junior_rate_bps: number;
  /**
   * Loan principal in COP (full scale).
   */
  loan_cop: bigint;
  /**
   * Junior tranche funder (the investor pool).
   */
  pool: string;
  /**
   * COP cents per USD.
   */
  rate: bigint;
  /**
   * Testnet scale: amounts move at 1/scale_div (1 in production).
   */
  scale_div: number;
  /**
   * Senior share of the loan, in basis points (7000 = 70 %).
   */
  senior_bps: number;
  /**
   * Annual simple interest, in basis points.
   */
  senior_rate_bps: number;
}

/**
 * Struct: Credit
 */
export interface Credit {
  closed: boolean;
  covenant_ledger: number;
  covenant_ok: boolean;
  disbursed: bigint;
  junior: Tranche;
  last_accrual: bigint;
  presales_root: bigint | null;
  senior: Tranche;
  terms: Terms;
}

/**
 * Event: Repaid
 */
export interface RepaidEvent {
  name: "Repaid";
  data: {
    credit_id: number;
    senior_interest?: bigint;
    senior_principal?: bigint;
    junior_interest?: bigint;
    junior_principal?: bigint;
  };
}

/**
 * Struct: Tranche
 */
export interface Tranche {
  commitment: bigint;
  funded: bigint;
  /**
   * Interest accrued and not yet paid.
   */
  interest_due: bigint;
  /**
   * Principal disbursed and not yet repaid.
   */
  outstanding: bigint;
  paid_interest: bigint;
  repaid_principal: bigint;
}

/**
 * Event: Disbursed
 */
export interface DisbursedEvent {
  name: "Disbursed";
  data: {
    credit_id: number;
    milestone_id: number;
    amount?: bigint;
    senior?: bigint;
    junior?: bigint;
  };
}

/**
 * Struct: Disbursement
 */
export interface Disbursement {
  amount: bigint;
  junior: bigint;
  ledger: number;
  milestone_id: number;
  senior: bigint;
  timestamp: bigint;
}

/**
 * Event: CovenantProven
 */
export interface CovenantProvenEvent {
  name: "CovenantProven";
  data: {
    credit_id: number;
    presales_root?: bigint;
  };
}
    export type ContractEvent = RepaidEvent | DisbursedEvent | CovenantProvenEvent;
    