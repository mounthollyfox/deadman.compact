// A tiny in-memory simulator that runs the compiled contract through
// @midnight-ntwrk/compact-runtime with a controllable block time. No network,
// wallet or proof server required.
import {
  createCircuitContext,
  createConstructorContext,
  sampleContractAddress,
  type ChargedState,
} from '@midnight-ntwrk/compact-runtime';
import {
  Contract,
  ledger,
  pureCircuits,
  type Ledger,
} from '../contract/managed/deadman/contract/index.js';
import {
  createDeadmanPrivateState,
  witnesses,
  type DeadmanPrivateState,
} from '../contract/witnesses.ts';

const COIN_PK = '0'.repeat(64);

type ImpureName = keyof Contract<DeadmanPrivateState>['impureCircuits'];

export type Actor = { secretKey: Uint8Array; salt?: Uint8Array };

export type DeployArgs = {
  owner: Actor;
  interval: bigint;
  grace: bigint;
  beneficiaryCommitment: Uint8Array;
  legacyRef: Uint8Array;
  now: number;
};

export class DeadmanSimulator {
  readonly contract = new Contract<DeadmanPrivateState>(witnesses);
  readonly address = sampleContractAddress();
  private state!: ChargedState;
  /** Simulated block time in Unix seconds. */
  time = 0;

  static async deploy(args: DeployArgs): Promise<DeadmanSimulator> {
    const sim = new DeadmanSimulator();
    sim.time = args.now;
    const result = await sim.contract.initialState(
      createConstructorContext(createDeadmanPrivateState(args.owner.secretKey), COIN_PK),
      args.interval,
      args.grace,
      args.beneficiaryCommitment,
      args.legacyRef,
      BigInt(args.now),
    );
    sim.state = result.currentContractState.data;
    return sim;
  }

  ledger(): Ledger {
    return ledger(this.state);
  }

  advance(seconds: number): void {
    this.time += seconds;
  }

  /** Run an impure circuit as `actor` at the current simulated time. */
  async call(actor: Actor, circuit: ImpureName, ...args: unknown[]): Promise<void> {
    const context = createCircuitContext<DeadmanPrivateState>({
      circuitId: circuit,
      contractAddress: this.address,
      coinPublicKeyOrZswapState: COIN_PK,
      contractState: this.state,
      privateState: createDeadmanPrivateState(actor.secretKey, actor.salt),
      time: this.time,
    });
    const fn = this.contract.impureCircuits[circuit] as (
      ctx: typeof context,
      ...rest: unknown[]
    ) => ReturnType<Contract<DeadmanPrivateState>['impureCircuits']['trigger']>;
    const res = await fn(context, ...args);
    this.state = res.context.callContext.currentQueryContext.state;
  }
}

export const publicKey = (sk: Uint8Array): Uint8Array => pureCircuits.publicKey(sk);
export const commitBeneficiary = (pk: Uint8Array, salt: Uint8Array): Uint8Array =>
  pureCircuits.commitBeneficiary(pk, salt);
export const bytes = (fill: number): Uint8Array => new Uint8Array(32).fill(fill);
