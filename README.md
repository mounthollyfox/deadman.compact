# Midnight Dead Man's Switch

A privacy-preserving **dead man's switch** (digital inheritance) smart contract written in [Compact](https://docs.midnight.network/compact) for the [Midnight](https://midnight.network) network.

> Built on [Midnight](https://midnight.network). This project uses the Midnight Compact language, compiler and runtime, and was written with the help of the [`compact-core`](https://github.com/midnightntwrk/midnight-expert/tree/main/plugins/compact-core) and [`compact-examples`](https://github.com/midnightntwrk/midnight-expert/tree/main/plugins/compact-examples) Claude Code plugins from the Midnight Foundation. It is an independent community project and is not affiliated with or endorsed by the Midnight Foundation.

## How it works

The owner deploys the switch with a heartbeat interval, a grace period, a hidden beneficiary and a reference to an off-chain "legacy" payload (for example the hash or CID of an encrypted letter, key share or set of instructions).

```
           checkIn (owner)                    checkIn during grace (owner)
          ┌─────────────┐                ┌──────────────────────────────┐
          ▼             │                │                              │
      ┌────────┐  deadline passed   ┌───────────┐  grace period over  ┌─────────┐
 ───▶ │ armed  │ ─────────────────▶ │ triggered │ ──────────────────▶ │ claimed │
      └────────┘   trigger (anyone) └───────────┘  claim (beneficiary)└─────────┘
          │                              │
          └──────── cancel (owner) ──────┴──────▶ cancelled
```

| Circuit | Who | What it does |
|---|---|---|
| `checkIn(now)` | Owner | Proof of life. Sets `deadline = now + heartbeatInterval`. Also revives a triggered switch while the grace period is running. |
| `setBeneficiary(commitment)` | Owner | Replaces the beneficiary commitment. |
| `setLegacy(ref)` | Owner | Points to a new off-chain legacy payload. |
| `cancel()` | Owner | Permanently disarms the switch. |
| `trigger()` | Anyone | Moves an armed switch to `triggered` once `deadline` has passed. Claims open at `deadline + gracePeriod`. |
| `claim()` | Beneficiary | Proves knowledge of the key and salt behind the commitment, reveals the beneficiary's public key as `heir` and makes them the owner. |
| `publicKey(sk)` / `commitBeneficiary(pk, salt)` | Pure | Helpers to derive keys and commitments off-chain (exported as `pureCircuits`). |

### Privacy model

- **Secret keys never leave the user's machine.** They are supplied by the `localSecretKey` witness, and only a domain-separated hash (`persistentHash`) is compared on-chain.
- **The beneficiary is hidden.** The ledger stores only `persistentCommit(beneficiaryPublicKey, salt)`. Nobody can tell who the beneficiary is, or check a guess, until the beneficiary claims. The owner shares the salt with the beneficiary off-chain.
- **Disclosure is explicit.** Every value that reaches the public ledger is wrapped in `disclose()`: the owner's public key, the deadline timestamps, and the heir's public key when they claim.
- **Time is checked on-chain.** `checkIn` accepts a caller-supplied `now` only if it is within one hour before the block time (`blockTimeGte` and `blockTimeLt`). `trigger` and `claim` compare only against ledger values.

### Public ledger

`owner`, `heartbeatInterval` (sealed), `gracePeriod` (sealed), `deadline`, `claimableAt`, `beneficiaryCommitment`, `legacyRef`, `state`, `heartbeats`, `revivals`, `heir`.

## Repository layout

```
contract/
  deadman.compact     # the Compact contract
  witnesses.ts        # TypeScript witness implementations (private state)
  managed/            # compiler output (generated, gitignored)
test/
  simulator.ts        # in-memory simulator built on @midnight-ntwrk/compact-runtime
  deadman.test.ts     # node:test suite covering the whole lifecycle
.claude/settings.json # enables the compact-core / compact-examples plugins in Claude Code
```

## Getting started

### Prerequisites

- Node.js 22 or later
- The Compact toolchain (compiler 0.37.0, language 0.29):

  ```bash
  curl --proto '=https' --tlsv1.2 -LsSf https://github.com/midnightntwrk/compact/releases/latest/download/compact-installer.sh | sh
  compact update
  ```

### Build and test

```bash
npm install
npm run compile      # compact compile contract/deadman.compact contract/managed/deadman
npm run typecheck
npm test
```

`npm run compile:fast` skips proving-key generation for quicker iteration. The tests run every circuit locally through `@midnight-ntwrk/compact-runtime` with a simulated block time. They do not need a node, wallet or proof server.

### Building on it with Claude Code

This repo includes a `.claude/settings.json` that registers the official Midnight plugin marketplace. To install the plugins yourself:

```bash
claude plugin marketplace add midnightntwrk/midnight-expert
claude plugin install compact-core@midnight-expert
claude plugin install compact-examples@midnight-expert
```

Ideas for extending the contract:

- Multiple beneficiaries, held in a `MerkleTree`, with nullifiers so each can claim once.
- Escrowed shielded tokens released on `claim` (see the `compact-tokens` skill).
- Guardian co-signers who can extend the deadline on the owner's behalf.

## Security notes

This is an example contract and has not been audited. In particular:

- The constructor trusts the deployer's `now`, so a deployer could set a distant first deadline. That only affects their own switch.
- Use a fresh, random 32-byte salt each time you commit to a beneficiary, and share it with them over a secure channel.
- Block time is approximate. Use heartbeat intervals and grace periods measured in days, not seconds.

## License

[Apache-2.0](LICENSE)
