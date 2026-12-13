import {Stage, Seal, Invoice, Parties, Milestone, Proof, ContractEvent} from './types.js';
import {Result, Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';
import { Buffer } from 'buffer';

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- intentional: Client is both the typed interface and the ContractClient subclass that dispatches its methods via Proxy.
export interface Client {
  /**
   * Seals a step of an offer, change order or closeout document. The signer's role is
   * derived from the registered parties. Progress billing uses its own flow below.
   */
  seal({ signer, stage, doc_id, action, doc_hash }: { signer: string | Address; stage: Stage; doc_id: number; action: string; doc_hash: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  admin(options?: MethodOptions): Promise<AssembledTransaction<string>>;
  seals({ stage, doc_id }: { stage: Stage; doc_id: number }, options?: MethodOptions): Promise<AssembledTransaction<Array<Seal>>>;
  token(options?: MethodOptions): Promise<AssembledTransaction<string>>;
  /**
   * Supervisor sends the invoice back. `doc_hash` points to the written reasons.
   */
  reject({ milestone_id, doc_hash }: { milestone_id: number; doc_hash: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * Supervisor approves: pays total / rate to the contractor, refunds the rest.
   */
  approve({ milestone_id, doc_hash }: { milestone_id: number; doc_hash: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  /**
   * Supervisor certifies executed quantities, each at most the budgeted quantity.
   */
  certify({ milestone_id, cert_qty, doc_hash }: { milestone_id: number; cert_qty: Array<number>; doc_hash: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  invoice({ milestone_id }: { milestone_id: number }, options?: MethodOptions): Promise<AssembledTransaction<Invoice | null>>;
  parties(options?: MethodOptions): Promise<AssembledTransaction<Parties | null>>;
  upgrade({ new_wasm_hash }: { new_wasm_hash: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  verifier(options?: MethodOptions): Promise<AssembledTransaction<string>>;
  milestone({ milestone_id }: { milestone_id: number }, options?: MethodOptions): Promise<AssembledTransaction<Milestone | null>>;
  /**
   * Registers the project's client, supervisor (interventoría) and contractor.
   */
  set_parties({ client, supervisor, contractor }: { client: string | Address; supervisor: string | Address; contractor: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Contractor bills the milestone. An invalid proof fails with `InvalidProof`.
   */
  submit_invoice({ milestone_id, total, proof, doc_hash }: { milestone_id: number; total: bigint; proof: Proof; doc_hash: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * Client publishes the milestone terms and deposits the USDC ceiling into escrow.
   */
  create_milestone({ milestone_id, markup_bps, rate, ref_price, budget_qty, terms_hash }: { milestone_id: number; markup_bps: number; rate: bigint; ref_price: Array<bigint>; budget_qty: Array<number>; terms_hash: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- intentional: Client is both the typed interface and the ContractClient subclass that dispatches its methods via Proxy.
export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAQAAADFPbmUgc2lnbmVkIHN0ZXAgb2YgYSBkb2N1bWVudCdzIGFwcHJvdmFsIGhpc3RvcnkuAAAAAAAAAAAAAARTZWFsAAAABgAAAAAAAAAGYWN0aW9uAAAAAAARAAAAAAAAAAhkb2NfaGFzaAAAA+4AAAAgAAAAAAAAAAZsZWRnZXIAAAAAAAQAAAAAAAAABHJvbGUAAAARAAAAAAAAAAZzaWduZXIAAAAAABMAAAAAAAAACXRpbWVzdGFtcAAAAAAAAAY=", "AAAABAAAAAAAAAAAAAAABUVycm9yAAAAAAAADQAAAAAAAAAQVW5rbm93bk1pbGVzdG9uZQAAAAEAAAAAAAAAD0FscmVhZHlJbnZvaWNlZAAAAAACAAAAAAAAAAxJbnZhbGlkUHJvb2YAAAADAAAAAAAAAA5Xcm9uZ0l0ZW1Db3VudAAAAAAABAAAAAAAAAANTWFya3VwVG9vSGlnaAAAAAAAAAUAAAAAAAAAD01pbGVzdG9uZUV4aXN0cwAAAAAGAAAAAAAAAAxOb3RDZXJ0aWZpZWQAAAAHAAAAAAAAAApPdmVyQnVkZ2V0AAAAAAAIAAAAAAAAAAtXcm9uZ1N0YXR1cwAAAAAJAAAAAAAAAAlOb3RBUGFydHkAAAAAAAAKAAAAAAAAAA1QYXJ0aWVzTm90U2V0AAAAAAAACwAAAAAAAAALSW52YWxpZFJhdGUAAAAADAAAAAAAAAAKV3JvbmdTdGFnZQAAAAAADQ==", "AAAAAQAAAAAAAAAAAAAABVByb29mAAAAAAAAAwAAAAAAAAABYQAAAAAAA+4AAABgAAAAAAAAAAFiAAAAAAAD7gAAAMAAAAAAAAAAAWMAAAAAAAPuAAAAYA==", "AAAAAwAAAAAAAAAAAAAABVN0YWdlAAAAAAAABAAAAAAAAAAFT2ZmZXIAAAAAAAAAAAAAAAAAAAhQcm9ncmVzcwAAAAEAAAAAAAAAC0NoYW5nZU9yZGVyAAAAAAIAAAAAAAAACENsb3Nlb3V0AAAAAw==", "AAAAAwAAAAAAAAAAAAAABlN0YXR1cwAAAAAABQAAADNGdW5kZWQsIHdhaXRpbmcgZm9yIHRoZSBzdXBlcnZpc29yJ3MgY2VydGlmaWNhdGlvbi4AAAAABE9wZW4AAAAAAAAALlF1YW50aXRpZXMgY2VydGlmaWVkLCB0aGUgY29udHJhY3RvciBjYW4gYmlsbC4AAAAAAAlDZXJ0aWZpZWQAAAAAAAABAAAAQUludm9pY2Ugc3VibWl0dGVkIHdpdGggYSB2YWxpZCBwcm9vZiwgd2FpdGluZyBmb3IgdGhlIHN1cGVydmlzb3IuAAAAAAAACEluUmV2aWV3AAAAAgAAADlTZW50IGJhY2sgYnkgdGhlIHN1cGVydmlzb3I7IHRoZSBjb250cmFjdG9yIGNhbiByZXN1Ym1pdC4AAAAAAAAIUmVqZWN0ZWQAAAADAAAAIEFwcHJvdmVkIGFuZCBwYWlkIG91dCBvZiBlc2Nyb3cuAAAABFBhaWQAAAAE", "AAAABQAAAAAAAAAAAAAABlNlYWxlZAAAAAAAAQAAAAZzZWFsZWQAAAAAAAYAAAAAAAAABXN0YWdlAAAAAAAH0AAAAAVTdGFnZQAAAAAAAAEAAAAAAAAABmRvY19pZAAAAAAABAAAAAEAAAAAAAAABmFjdGlvbgAAAAAAEQAAAAAAAAAAAAAABnNpZ25lcgAAAAAAEwAAAAAAAAAAAAAABHJvbGUAAAARAAAAAAAAAAAAAAAIZG9jX2hhc2gAAAPuAAAAIAAAAAAAAAAC", "AAAAAQAAAAAAAAAAAAAAB0ludm9pY2UAAAAAAwAAAAAAAAAGbGVkZ2VyAAAAAAAEAAAAHFVTREMgcGFpZCwgMCB1bnRpbCBhcHByb3ZlZC4AAAAEcGFpZAAAAAsAAAAEQ09QLgAAAAV0b3RhbAAAAAAAAAo=", "AAAAAQAAAAAAAAAAAAAAB1BhcnRpZXMAAAAAAwAAAAAAAAAGY2xpZW50AAAAAAATAAAAAAAAAApjb250cmFjdG9yAAAAAAATAAAAAAAAAApzdXBlcnZpc29yAAAAAAAT", "AAAAAQAAAAAAAAAAAAAACU1pbGVzdG9uZQAAAAAAAAgAAAAAAAAACmJ1ZGdldF9xdHkAAAAAA+oAAAAEAAAAJUVtcHR5IHVudGlsIHRoZSBzdXBlcnZpc29yIGNlcnRpZmllcy4AAAAAAAAIY2VydF9xdHkAAAPqAAAABAAAADRVU0RDICg3IGRlY2ltYWxzKSBoZWxkIGluIGVzY3JvdyBmb3IgdGhpcyBtaWxlc3RvbmUuAAAABmVzY3JvdwAAAAAACwAAAAAAAAAKbWFya3VwX2JwcwAAAAAABAAAABJDT1AgY2VudHMgcGVyIFVTRC4AAAAAAARyYXRlAAAABgAAAAAAAAAJcmVmX3ByaWNlAAAAAAAD6gAAAAYAAAAAAAAABnN0YXR1cwAAAAAH0AAAAAZTdGF0dXMAAAAAAERIYXNoIG9mIHRoZSBtaWxlc3RvbmUncyB0ZXJtcyBkb2N1bWVudCAoYWN0YSBkZSBpbmljaW8sIHByaWNlIGxpc3QpLgAAAAp0ZXJtc19oYXNoAAAAAAPuAAAAIA==", "AAAABQAAAAAAAAAAAAAAC0ludm9pY2VQYWlkAAAAAAEAAAAMaW52b2ljZV9wYWlkAAAABQAAAAAAAAAMbWlsZXN0b25lX2lkAAAABAAAAAEAAAAAAAAACmNvbnRyYWN0b3IAAAAAABMAAAAAAAAAAAAAAAV0b3RhbAAAAAAAAAoAAAAAAAAAAAAAAARwYWlkAAAACwAAAAAAAAAAAAAACHJlZnVuZGVkAAAACwAAAAAAAAAC", "AAAAAAAAAKBTZWFscyBhIHN0ZXAgb2YgYW4gb2ZmZXIsIGNoYW5nZSBvcmRlciBvciBjbG9zZW91dCBkb2N1bWVudC4gVGhlIHNpZ25lcidzIHJvbGUgaXMKZGVyaXZlZCBmcm9tIHRoZSByZWdpc3RlcmVkIHBhcnRpZXMuIFByb2dyZXNzIGJpbGxpbmcgdXNlcyBpdHMgb3duIGZsb3cgYmVsb3cuAAAABHNlYWwAAAAFAAAAAAAAAAZzaWduZXIAAAAAABMAAAAAAAAABXN0YWdlAAAAAAAH0AAAAAVTdGFnZQAAAAAAAAAAAAAGZG9jX2lkAAAAAAAEAAAAAAAAAAZhY3Rpb24AAAAAABEAAAAAAAAACGRvY19oYXNoAAAD7gAAACAAAAABAAAD6QAAAAIAAAAD", "AAAAAAAAAAAAAAAFYWRtaW4AAAAAAAAAAAAAAQAAABM=", "AAAAAAAAAAAAAAAFc2VhbHMAAAAAAAACAAAAAAAAAAVzdGFnZQAAAAAAB9AAAAAFU3RhZ2UAAAAAAAAAAAAABmRvY19pZAAAAAAABAAAAAEAAAPqAAAH0AAAAARTZWFs", "AAAAAAAAAAAAAAAFdG9rZW4AAAAAAAAAAAAAAQAAABM=", "AAAAAAAAAExTdXBlcnZpc29yIHNlbmRzIHRoZSBpbnZvaWNlIGJhY2suIGBkb2NfaGFzaGAgcG9pbnRzIHRvIHRoZSB3cml0dGVuIHJlYXNvbnMuAAAABnJlamVjdAAAAAAAAgAAAAAAAAAMbWlsZXN0b25lX2lkAAAABAAAAAAAAAAIZG9jX2hhc2gAAAPuAAAAIAAAAAEAAAPpAAAAAgAAAAM=", "AAAAAAAAAEtTdXBlcnZpc29yIGFwcHJvdmVzOiBwYXlzIHRvdGFsIC8gcmF0ZSB0byB0aGUgY29udHJhY3RvciwgcmVmdW5kcyB0aGUgcmVzdC4AAAAAB2FwcHJvdmUAAAAAAgAAAAAAAAAMbWlsZXN0b25lX2lkAAAABAAAAAAAAAAIZG9jX2hhc2gAAAPuAAAAIAAAAAEAAAPpAAAACwAAAAM=", "AAAAAAAAAE1TdXBlcnZpc29yIGNlcnRpZmllcyBleGVjdXRlZCBxdWFudGl0aWVzLCBlYWNoIGF0IG1vc3QgdGhlIGJ1ZGdldGVkIHF1YW50aXR5LgAAAAAAAAdjZXJ0aWZ5AAAAAAMAAAAAAAAADG1pbGVzdG9uZV9pZAAAAAQAAAAAAAAACGNlcnRfcXR5AAAD6gAAAAQAAAAAAAAACGRvY19oYXNoAAAD7gAAACAAAAABAAAD6QAAAAIAAAAD", "AAAAAAAAAAAAAAAHaW52b2ljZQAAAAABAAAAAAAAAAxtaWxlc3RvbmVfaWQAAAAEAAAAAQAAA+gAAAfQAAAAB0ludm9pY2UA", "AAAAAAAAAAAAAAAHcGFydGllcwAAAAAAAAAAAQAAA+gAAAfQAAAAB1BhcnRpZXMA", "AAAAAAAAAAAAAAAHdXBncmFkZQAAAAABAAAAAAAAAA1uZXdfd2FzbV9oYXNoAAAAAAAD7gAAACAAAAAA", "AAAAAAAAAAAAAAAIdmVyaWZpZXIAAAAAAAAAAQAAABM=", "AAAAAAAAAAAAAAAJbWlsZXN0b25lAAAAAAAAAQAAAAAAAAAMbWlsZXN0b25lX2lkAAAABAAAAAEAAAPoAAAH0AAAAAlNaWxlc3RvbmUAAAA=", "AAAAAAAAAEtSZWdpc3RlcnMgdGhlIHByb2plY3QncyBjbGllbnQsIHN1cGVydmlzb3IgKGludGVydmVudG9yw61hKSBhbmQgY29udHJhY3Rvci4AAAAAC3NldF9wYXJ0aWVzAAAAAAMAAAAAAAAABmNsaWVudAAAAAAAEwAAAAAAAAAKc3VwZXJ2aXNvcgAAAAAAEwAAAAAAAAAKY29udHJhY3RvcgAAAAAAEwAAAAA=", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAMAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAIdmVyaWZpZXIAAAATAAAAAAAAAAV0b2tlbgAAAAAAABMAAAAA", "AAAAAAAAAEtDb250cmFjdG9yIGJpbGxzIHRoZSBtaWxlc3RvbmUuIEFuIGludmFsaWQgcHJvb2YgZmFpbHMgd2l0aCBgSW52YWxpZFByb29mYC4AAAAADnN1Ym1pdF9pbnZvaWNlAAAAAAAEAAAAAAAAAAxtaWxlc3RvbmVfaWQAAAAEAAAAAAAAAAV0b3RhbAAAAAAAAAoAAAAAAAAABXByb29mAAAAAAAH0AAAAAVQcm9vZgAAAAAAAAAAAAAIZG9jX2hhc2gAAAPuAAAAIAAAAAEAAAPpAAAAAgAAAAM=", "AAAAAAAAAE9DbGllbnQgcHVibGlzaGVzIHRoZSBtaWxlc3RvbmUgdGVybXMgYW5kIGRlcG9zaXRzIHRoZSBVU0RDIGNlaWxpbmcgaW50byBlc2Nyb3cuAAAAABBjcmVhdGVfbWlsZXN0b25lAAAABgAAAAAAAAAMbWlsZXN0b25lX2lkAAAABAAAAAAAAAAKbWFya3VwX2JwcwAAAAAABAAAAAAAAAAEcmF0ZQAAAAYAAAAAAAAACXJlZl9wcmljZQAAAAAAA+oAAAAGAAAAAAAAAApidWRnZXRfcXR5AAAAAAPqAAAABAAAAAAAAAAKdGVybXNfaGFzaAAAAAAD7gAAACAAAAABAAAD6QAAAAsAAAAD"]),
      options
    );
  }

   static deploy<T = Client>({ admin, verifier, token }: { admin: string | Address; verifier: string | Address; token: string | Address }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Buffer | Uint8Array; address?: string; } & ({ wasmHash: Buffer | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy({ admin, verifier, token }, options);
  }
  public readonly fromJSON = {
    seal : this.txFromJSON<Result<null, Error>>,  admin : this.txFromJSON<string>,  seals : this.txFromJSON<Array<Seal>>,  token : this.txFromJSON<string>,  reject : this.txFromJSON<Result<null, Error>>,  approve : this.txFromJSON<Result<bigint, Error>>,  certify : this.txFromJSON<Result<null, Error>>,  invoice : this.txFromJSON<Invoice | null>,  parties : this.txFromJSON<Parties | null>,  upgrade : this.txFromJSON<void>,  verifier : this.txFromJSON<string>,  milestone : this.txFromJSON<Milestone | null>,  set_parties : this.txFromJSON<void>,  submit_invoice : this.txFromJSON<Result<null, Error>>,  create_milestone : this.txFromJSON<Result<bigint, Error>>
  };

  /**
   * Parse a raw contract event (topics + data) into a typed {@link ContractEvent}.
   */
  parseEvent(topics: xdr.ScVal[] | string[], data: xdr.ScVal | string): ContractEvent | undefined {
    return this.spec.parseEvent(topics, data) as ContractEvent | undefined;
  }
  /**
   * Build a topics filter row for the "Sealed" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  sealedEventFilter(topicValues?: { stage?: Stage; doc_id?: number }): string[] {
    return this.spec.eventTopicFilter("Sealed", topicValues);
  }
  /**
   * Build a topics filter row for the "InvoicePaid" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  invoicePaidEventFilter(topicValues?: { milestone_id?: number }): string[] {
    return this.spec.eventTopicFilter("InvoicePaid", topicValues);
  }
}