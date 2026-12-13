
import { Buffer } from 'buffer';

    /**
 * One signed step of a document's approval history.
 */
export interface Seal {
  action: string;
  doc_hash: Buffer;
  ledger: number;
  role: string;
  signer: string;
  timestamp: bigint;
}

/**
 * Error Enum: Error
 */
export const Error = {
  1 : { message: "UnknownMilestone" },
  2 : { message: "AlreadyInvoiced" },
  3 : { message: "InvalidProof" },
  4 : { message: "WrongItemCount" },
  5 : { message: "MarkupTooHigh" },
  6 : { message: "MilestoneExists" },
  7 : { message: "NotCertified" },
  8 : { message: "OverBudget" },
  9 : { message: "WrongStatus" },
  10 : { message: "NotAParty" },
  11 : { message: "PartiesNotSet" },
  12 : { message: "InvalidRate" },
  13 : { message: "WrongStage" }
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
 * Enum: Stage
 */
export enum Stage {
  /**
   * Enum Case: Offer
   */
  Offer = 0,
  /**
   * Enum Case: Progress
   */
  Progress = 1,
  /**
   * Enum Case: ChangeOrder
   */
  ChangeOrder = 2,
  /**
   * Enum Case: Closeout
   */
  Closeout = 3
}

/**
 * Enum: Status
 */
export enum Status {
  /**
   * Funded, waiting for the supervisor's certification.
   */
  Open = 0,
  /**
   * Quantities certified, the contractor can bill.
   */
  Certified = 1,
  /**
   * Invoice submitted with a valid proof, waiting for the supervisor.
   */
  InReview = 2,
  /**
   * Sent back by the supervisor; the contractor can resubmit.
   */
  Rejected = 3,
  /**
   * Approved and paid out of escrow.
   */
  Paid = 4
}

/**
 * Event: Sealed
 */
export interface SealedEvent {
  name: "Sealed";
  data: {
    stage: Stage;
    doc_id: number;
    action?: string;
    signer?: string;
    role?: string;
    doc_hash?: Buffer;
  };
}

/**
 * Struct: Invoice
 */
export interface Invoice {
  ledger: number;
  /**
   * USDC paid, 0 until approved.
   */
  paid: bigint;
  /**
   * COP.
   */
  total: bigint;
}

/**
 * Struct: Parties
 */
export interface Parties {
  client: string;
  contractor: string;
  supervisor: string;
}

/**
 * Struct: Milestone
 */
export interface Milestone {
  budget_qty: Array<number>;
  /**
   * Empty until the supervisor certifies.
   */
  cert_qty: Array<number>;
  /**
   * USDC (7 decimals) held in escrow for this milestone.
   */
  escrow: bigint;
  markup_bps: number;
  /**
   * COP cents per USD.
   */
  rate: bigint;
  ref_price: Array<bigint>;
  status: Status;
  /**
   * Hash of the milestone's terms document (acta de inicio, price list).
   */
  terms_hash: Buffer;
}

/**
 * Event: InvoicePaid
 */
export interface InvoicePaidEvent {
  name: "InvoicePaid";
  data: {
    milestone_id: number;
    contractor?: string;
    total?: bigint;
    paid?: bigint;
    refunded?: bigint;
  };
}
    export type ContractEvent = SealedEvent | InvoicePaidEvent;
    