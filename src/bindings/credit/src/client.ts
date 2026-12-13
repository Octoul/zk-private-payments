import {Credit, Terms, Disbursement, Proof, ContractEvent} from './types.js';
import {Result, Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';
import { Buffer } from 'buffer';

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- intentional: Client is both the typed interface and the ContractClient subclass that dispatches its methods via Proxy.
export interface Client {
  /**
   * Bank funds the senior tranche, the pool funds the junior tranche.
   */
  fund({ credit_id, from, amount }: { credit_id: number; from: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * The bank closes the credit: undisbursed funds go back to each funder. Debt still
   * outstanding stays recorded (a loss, absorbed by the junior tranche first because
   * repayments always went senior first).
   */
  close({ credit_id }: { credit_id: number }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * The developer repays from sales. Senior first: interest, principal; then junior.
   * Only what is owed is taken. Returns the amount actually paid.
   */
  repay({ credit_id, amount }: { credit_id: number; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  /**
   * Credit state with interest accrued up to now (read-only view).
   */
  credit({ credit_id }: { credit_id: number }, options?: MethodOptions): Promise<AssembledTransaction<Credit | null>>;
  upgrade({ new_wasm_hash }: { new_wasm_hash: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Releases the disbursement for an acta that was approved and paid in `invoices`.
   * Anyone can trigger it: the conditions are all on chain.
   */
  disburse({ credit_id, milestone_id }: { credit_id: number; milestone_id: number }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  /**
   * The bank opens the credit with its terms.
   */
  create_credit({ credit_id, terms }: { credit_id: number; terms: Terms }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  disbursements({ credit_id }: { credit_id: number }, options?: MethodOptions): Promise<AssembledTransaction<Array<Disbursement>>>;
  /**
   * The developer proves presales coverage without revealing unit prices.
   * Public signals, in circuit order: presalesRoot, loanAmount, coverageBps, creditId.
   */
  prove_covenant({ credit_id, proof }: { credit_id: number; proof: Proof }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * The trust company registers the commitment to the current presales. The covenant must be
   * proven again against it before the next disbursement.
   */
  set_presales_root({ credit_id, root }: { credit_id: number; root: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- intentional: Client is both the typed interface and the ContractClient subclass that dispatches its methods via Proxy.
export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAABAAAAAAAAAAAAAAABUVycm9yAAAAAAAADQAAAAAAAAANVW5rbm93bkNyZWRpdAAAAAAAAAEAAAAAAAAADENyZWRpdEV4aXN0cwAAAAIAAAAAAAAADEludmFsaWRUZXJtcwAAAAMAAAAAAAAACk5vdEFGdW5kZXIAAAAAAAQAAAAAAAAADk92ZXJDb21taXRtZW50AAAAAAAFAAAAAAAAAA5Ob1ByZXNhbGVzUm9vdAAAAAAABgAAAAAAAAAUSW52YWxpZENvdmVuYW50UHJvb2YAAAAHAAAAAAAAAA5Db3ZlbmFudE5vdE1ldAAAAAAACAAAAAAAAAAPQWN0YU5vdEFwcHJvdmVkAAAAAAkAAAAAAAAAEEFscmVhZHlEaXNidXJzZWQAAAAKAAAAAAAAABFJbnN1ZmZpY2llbnRGdW5kcwAAAAAAAAsAAAAAAAAAC05vdGhpbmdPd2VkAAAAAAwAAAAAAAAABkNsb3NlZAAAAAAADQ==", "AAAAAQAAAAAAAAAAAAAABVByb29mAAAAAAAAAwAAAAAAAAABYQAAAAAAA+4AAABgAAAAAAAAAAFiAAAAAAAD7gAAAMAAAAAAAAAAAWMAAAAAAAPuAAAAYA==", "AAAAAQAAAAAAAAAAAAAABVRlcm1zAAAAAAAACwAAAAAAAAAEYmFuawAAABMAAABFTWluaW11bSBwcmVzYWxlcyBjb3ZlcmFnZSBvZiB0aGUgbG9hbiwgaW4gYmFzaXMgcG9pbnRzICg2MDAwID0gNjAgJSkuAAAAAAAADGNvdmVyYWdlX2JwcwAAAAQAAAAAAAAACWRldmVsb3BlcgAAAAAAABMAAAAAAAAACWZpZHVjaWFyeQAAAAAAABMAAAAAAAAAD2p1bmlvcl9yYXRlX2JwcwAAAAAEAAAAI0xvYW4gcHJpbmNpcGFsIGluIENPUCAoZnVsbCBzY2FsZSkuAAAAAAhsb2FuX2NvcAAAAAYAAAAqSnVuaW9yIHRyYW5jaGUgZnVuZGVyICh0aGUgaW52ZXN0b3IgcG9vbCkuAAAAAAAEcG9vbAAAABMAAAASQ09QIGNlbnRzIHBlciBVU0QuAAAAAAAEcmF0ZQAAAAYAAAA9VGVzdG5ldCBzY2FsZTogYW1vdW50cyBtb3ZlIGF0IDEvc2NhbGVfZGl2ICgxIGluIHByb2R1Y3Rpb24pLgAAAAAAAAlzY2FsZV9kaXYAAAAAAAAEAAAAOFNlbmlvciBzaGFyZSBvZiB0aGUgbG9hbiwgaW4gYmFzaXMgcG9pbnRzICg3MDAwID0gNzAgJSkuAAAACnNlbmlvcl9icHMAAAAAAAQAAAAoQW5udWFsIHNpbXBsZSBpbnRlcmVzdCwgaW4gYmFzaXMgcG9pbnRzLgAAAA9zZW5pb3JfcmF0ZV9icHMAAAAABA==", "AAAAAQAAAAAAAAAAAAAABkNyZWRpdAAAAAAACQAAAAAAAAAGY2xvc2VkAAAAAAABAAAAAAAAAA9jb3ZlbmFudF9sZWRnZXIAAAAABAAAAAAAAAALY292ZW5hbnRfb2sAAAAAAQAAAAAAAAAJZGlzYnVyc2VkAAAAAAAACwAAAAAAAAAGanVuaW9yAAAAAAfQAAAAB1RyYW5jaGUAAAAAAAAAAAxsYXN0X2FjY3J1YWwAAAAGAAAAAAAAAA1wcmVzYWxlc19yb290AAAAAAAD6AAAAAwAAAAAAAAABnNlbmlvcgAAAAAH0AAAAAdUcmFuY2hlAAAAAAAAAAAFdGVybXMAAAAAAAfQAAAABVRlcm1zAAAA", "AAAABQAAAAAAAAAAAAAABlJlcGFpZAAAAAAAAQAAAAZyZXBhaWQAAAAAAAUAAAAAAAAACWNyZWRpdF9pZAAAAAAAAAQAAAABAAAAAAAAAA9zZW5pb3JfaW50ZXJlc3QAAAAACwAAAAAAAAAAAAAAEHNlbmlvcl9wcmluY2lwYWwAAAALAAAAAAAAAAAAAAAPanVuaW9yX2ludGVyZXN0AAAAAAsAAAAAAAAAAAAAABBqdW5pb3JfcHJpbmNpcGFsAAAACwAAAAAAAAAC", "AAAAAQAAAAAAAAAAAAAAB1RyYW5jaGUAAAAABgAAAAAAAAAKY29tbWl0bWVudAAAAAAACwAAAAAAAAAGZnVuZGVkAAAAAAALAAAAIkludGVyZXN0IGFjY3J1ZWQgYW5kIG5vdCB5ZXQgcGFpZC4AAAAAAAxpbnRlcmVzdF9kdWUAAAALAAAAJ1ByaW5jaXBhbCBkaXNidXJzZWQgYW5kIG5vdCB5ZXQgcmVwYWlkLgAAAAALb3V0c3RhbmRpbmcAAAAACwAAAAAAAAANcGFpZF9pbnRlcmVzdAAAAAAAAAsAAAAAAAAAEHJlcGFpZF9wcmluY2lwYWwAAAAL", "AAAABQAAAAAAAAAAAAAACURpc2J1cnNlZAAAAAAAAAEAAAAJZGlzYnVyc2VkAAAAAAAABQAAAAAAAAAJY3JlZGl0X2lkAAAAAAAABAAAAAEAAAAAAAAADG1pbGVzdG9uZV9pZAAAAAQAAAABAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAAAAAAAZzZW5pb3IAAAAAAAsAAAAAAAAAAAAAAAZqdW5pb3IAAAAAAAsAAAAAAAAAAg==", "AAAAAQAAAAAAAAAAAAAADERpc2J1cnNlbWVudAAAAAYAAAAAAAAABmFtb3VudAAAAAAACwAAAAAAAAAGanVuaW9yAAAAAAALAAAAAAAAAAZsZWRnZXIAAAAAAAQAAAAAAAAADG1pbGVzdG9uZV9pZAAAAAQAAAAAAAAABnNlbmlvcgAAAAAACwAAAAAAAAAJdGltZXN0YW1wAAAAAAAABg==", "AAAABQAAAAAAAAAAAAAADkNvdmVuYW50UHJvdmVuAAAAAAABAAAAD2NvdmVuYW50X3Byb3ZlbgAAAAACAAAAAAAAAAljcmVkaXRfaWQAAAAAAAAEAAAAAQAAAAAAAAANcHJlc2FsZXNfcm9vdAAAAAAAAAwAAAAAAAAAAg==", "AAAAAAAAAEFCYW5rIGZ1bmRzIHRoZSBzZW5pb3IgdHJhbmNoZSwgdGhlIHBvb2wgZnVuZHMgdGhlIGp1bmlvciB0cmFuY2hlLgAAAAAAAARmdW5kAAAAAwAAAAAAAAAJY3JlZGl0X2lkAAAAAAAABAAAAAAAAAAEZnJvbQAAABMAAAAAAAAABmFtb3VudAAAAAAACwAAAAEAAAPpAAAAAgAAAAM=", "AAAAAAAAAMdUaGUgYmFuayBjbG9zZXMgdGhlIGNyZWRpdDogdW5kaXNidXJzZWQgZnVuZHMgZ28gYmFjayB0byBlYWNoIGZ1bmRlci4gRGVidCBzdGlsbApvdXRzdGFuZGluZyBzdGF5cyByZWNvcmRlZCAoYSBsb3NzLCBhYnNvcmJlZCBieSB0aGUganVuaW9yIHRyYW5jaGUgZmlyc3QgYmVjYXVzZQpyZXBheW1lbnRzIGFsd2F5cyB3ZW50IHNlbmlvciBmaXJzdCkuAAAAAAVjbG9zZQAAAAAAAAEAAAAAAAAACWNyZWRpdF9pZAAAAAAAAAQAAAABAAAD6QAAAAIAAAAD", "AAAAAAAAAI5UaGUgZGV2ZWxvcGVyIHJlcGF5cyBmcm9tIHNhbGVzLiBTZW5pb3IgZmlyc3Q6IGludGVyZXN0LCBwcmluY2lwYWw7IHRoZW4ganVuaW9yLgpPbmx5IHdoYXQgaXMgb3dlZCBpcyB0YWtlbi4gUmV0dXJucyB0aGUgYW1vdW50IGFjdHVhbGx5IHBhaWQuAAAAAAAFcmVwYXkAAAAAAAACAAAAAAAAAAljcmVkaXRfaWQAAAAAAAAEAAAAAAAAAAZhbW91bnQAAAAAAAsAAAABAAAD6QAAAAsAAAAD", "AAAAAAAAAD5DcmVkaXQgc3RhdGUgd2l0aCBpbnRlcmVzdCBhY2NydWVkIHVwIHRvIG5vdyAocmVhZC1vbmx5IHZpZXcpLgAAAAAABmNyZWRpdAAAAAAAAQAAAAAAAAAJY3JlZGl0X2lkAAAAAAAABAAAAAEAAAPoAAAH0AAAAAZDcmVkaXQAAA==", "AAAAAAAAAAAAAAAHdXBncmFkZQAAAAABAAAAAAAAAA1uZXdfd2FzbV9oYXNoAAAAAAAD7gAAACAAAAAA", "AAAAAAAAAIdSZWxlYXNlcyB0aGUgZGlzYnVyc2VtZW50IGZvciBhbiBhY3RhIHRoYXQgd2FzIGFwcHJvdmVkIGFuZCBwYWlkIGluIGBpbnZvaWNlc2AuCkFueW9uZSBjYW4gdHJpZ2dlciBpdDogdGhlIGNvbmRpdGlvbnMgYXJlIGFsbCBvbiBjaGFpbi4AAAAACGRpc2J1cnNlAAAAAgAAAAAAAAAJY3JlZGl0X2lkAAAAAAAABAAAAAAAAAAMbWlsZXN0b25lX2lkAAAABAAAAAEAAAPpAAAACwAAAAM=", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAQAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAIaW52b2ljZXMAAAATAAAAAAAAABFjb3ZlbmFudF92ZXJpZmllcgAAAAAAABMAAAAAAAAABXRva2VuAAAAAAAAEwAAAAA=", "AAAAAAAAAClUaGUgYmFuayBvcGVucyB0aGUgY3JlZGl0IHdpdGggaXRzIHRlcm1zLgAAAAAAAA1jcmVhdGVfY3JlZGl0AAAAAAAAAgAAAAAAAAAJY3JlZGl0X2lkAAAAAAAABAAAAAAAAAAFdGVybXMAAAAAAAfQAAAABVRlcm1zAAAAAAAAAQAAA+kAAAALAAAAAw==", "AAAAAAAAAAAAAAANZGlzYnVyc2VtZW50cwAAAAAAAAEAAAAAAAAACWNyZWRpdF9pZAAAAAAAAAQAAAABAAAD6gAAB9AAAAAMRGlzYnVyc2VtZW50", "AAAAAAAAAJhUaGUgZGV2ZWxvcGVyIHByb3ZlcyBwcmVzYWxlcyBjb3ZlcmFnZSB3aXRob3V0IHJldmVhbGluZyB1bml0IHByaWNlcy4KUHVibGljIHNpZ25hbHMsIGluIGNpcmN1aXQgb3JkZXI6IHByZXNhbGVzUm9vdCwgbG9hbkFtb3VudCwgY292ZXJhZ2VCcHMsIGNyZWRpdElkLgAAAA5wcm92ZV9jb3ZlbmFudAAAAAAAAgAAAAAAAAAJY3JlZGl0X2lkAAAAAAAABAAAAAAAAAAFcHJvb2YAAAAAAAfQAAAABVByb29mAAAAAAAAAQAAA+kAAAACAAAAAw==", "AAAAAAAAAI5UaGUgdHJ1c3QgY29tcGFueSByZWdpc3RlcnMgdGhlIGNvbW1pdG1lbnQgdG8gdGhlIGN1cnJlbnQgcHJlc2FsZXMuIFRoZSBjb3ZlbmFudCBtdXN0IGJlCnByb3ZlbiBhZ2FpbiBhZ2FpbnN0IGl0IGJlZm9yZSB0aGUgbmV4dCBkaXNidXJzZW1lbnQuAAAAAAARc2V0X3ByZXNhbGVzX3Jvb3QAAAAAAAACAAAAAAAAAAljcmVkaXRfaWQAAAAAAAAEAAAAAAAAAARyb290AAAADAAAAAEAAAPpAAAAAgAAAAM="]),
      options
    );
  }

   static deploy<T = Client>({ admin, invoices, covenant_verifier, token }: { admin: string | Address; invoices: string | Address; covenant_verifier: string | Address; token: string | Address }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Buffer | Uint8Array; address?: string; } & ({ wasmHash: Buffer | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy({ admin, invoices, covenant_verifier, token }, options);
  }
  public readonly fromJSON = {
    fund : this.txFromJSON<Result<null, Error>>,  close : this.txFromJSON<Result<null, Error>>,  repay : this.txFromJSON<Result<bigint, Error>>,  credit : this.txFromJSON<Credit | null>,  upgrade : this.txFromJSON<void>,  disburse : this.txFromJSON<Result<bigint, Error>>,  create_credit : this.txFromJSON<Result<bigint, Error>>,  disbursements : this.txFromJSON<Array<Disbursement>>,  prove_covenant : this.txFromJSON<Result<null, Error>>,  set_presales_root : this.txFromJSON<Result<null, Error>>
  };

  /**
   * Parse a raw contract event (topics + data) into a typed {@link ContractEvent}.
   */
  parseEvent(topics: xdr.ScVal[] | string[], data: xdr.ScVal | string): ContractEvent | undefined {
    return this.spec.parseEvent(topics, data) as ContractEvent | undefined;
  }
  /**
   * Build a topics filter row for the "Repaid" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  repaidEventFilter(topicValues?: { credit_id?: number }): string[] {
    return this.spec.eventTopicFilter("Repaid", topicValues);
  }
  /**
   * Build a topics filter row for the "Disbursed" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  disbursedEventFilter(topicValues?: { credit_id?: number; milestone_id?: number }): string[] {
    return this.spec.eventTopicFilter("Disbursed", topicValues);
  }
  /**
   * Build a topics filter row for the "CovenantProven" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  covenantProvenEventFilter(topicValues?: { credit_id?: number }): string[] {
    return this.spec.eventTopicFilter("CovenantProven", topicValues);
  }
}