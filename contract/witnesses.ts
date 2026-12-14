// Off-chain witness implementations for contract/deadman.compact.
//
// Witnesses run on the caller's machine and feed private data into the
// circuit. Their values are never published unless the circuit explicitly
// discloses them.
import type { WitnessContext } from '@midnight-ntwrk/compact-runtime';
import type { Ledger, Witnesses } from './managed/deadman/contract/index.js';

export type DeadmanPrivateState = {
  /** The caller's 32-byte secret key (owner or beneficiary). */
  readonly secretKey: Uint8Array;
  /** Salt shared by the owner with the beneficiary; only needed to claim. */
  readonly beneficiarySalt: Uint8Array;
};

export const createDeadmanPrivateState = (
  secretKey: Uint8Array,
  beneficiarySalt: Uint8Array = new Uint8Array(32),
): DeadmanPrivateState => ({ secretKey, beneficiarySalt });

export const witnesses: Witnesses<DeadmanPrivateState> = {
  localSecretKey: ({
    privateState,
  }: WitnessContext<Ledger, DeadmanPrivateState>): [DeadmanPrivateState, Uint8Array] => [
    privateState,
    privateState.secretKey,
  ],
  beneficiarySalt: ({
    privateState,
  }: WitnessContext<Ledger, DeadmanPrivateState>): [DeadmanPrivateState, Uint8Array] => [
    privateState,
    privateState.beneficiarySalt,
  ],
};
