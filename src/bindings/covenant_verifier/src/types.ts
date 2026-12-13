import { Buffer } from 'buffer';

    /**
 * Struct: Proof
 */
export interface Proof {
  a: Buffer;
  b: Buffer;
  c: Buffer;
}

/**
 * Error Enum: Groth16Error
 */
export const Groth16Error = {
  0 : { message: "MalformedVerifyingKey" },
  1 : { message: "AdminNotSet" }
}

export interface Groth16Error {
  message: string;
}

/**
 * Struct: VerificationKey
 */
export interface VerificationKey {
  alpha: Buffer;
  beta: Buffer;
  delta: Buffer;
  gamma: Buffer;
  ic: Array<Buffer>;
}
    
    