import { strict as assert } from 'node:assert';
import { beforeEach, describe, it } from 'node:test';
import { SwitchState } from '../contract/managed/deadman/contract/index.js';
import { DeadmanSimulator, bytes, commitBeneficiary, publicKey, type Actor } from './simulator.ts';

const DAY = 24 * 60 * 60;
const START = 1_800_000_000;
const INTERVAL = 30n * BigInt(DAY);
const GRACE = 7n * BigInt(DAY);

const owner: Actor = { secretKey: bytes(1) };
const salt = bytes(9);
const beneficiary: Actor = { secretKey: bytes(2), salt };
const stranger: Actor = { secretKey: bytes(3), salt };

const hex = (u: Uint8Array) => Buffer.from(u).toString('hex');

describe('deadman switch', () => {
  let sim: DeadmanSimulator;

  beforeEach(async () => {
    sim = await DeadmanSimulator.deploy({
      owner,
      interval: INTERVAL,
      grace: GRACE,
      beneficiaryCommitment: commitBeneficiary(publicKey(beneficiary.secretKey), salt),
      legacyRef: bytes(0xaa),
      now: START,
    });
  });

  it('deploys armed, hiding the beneficiary behind a commitment', () => {
    const l = sim.ledger();
    assert.equal(l.state, SwitchState.armed);
    assert.equal(hex(l.owner), hex(publicKey(owner.secretKey)));
    assert.equal(l.deadline, BigInt(START) + INTERVAL);
    assert.equal(l.heir.is_some, false);
    assert.notEqual(hex(l.beneficiaryCommitment), hex(publicKey(beneficiary.secretKey)));
  });

  it('lets the owner check in and extend the deadline', async () => {
    sim.advance(10 * DAY);
    await sim.call(owner, 'checkIn', BigInt(sim.time));
    const l = sim.ledger();
    assert.equal(l.deadline, BigInt(sim.time) + INTERVAL);
    assert.equal(l.heartbeats, 1n);
  });

  it('rejects check-ins from anyone but the owner', async () => {
    await assert.rejects(sim.call(stranger, 'checkIn', BigInt(sim.time)), /not the owner/);
  });

  it('rejects check-in timestamps in the future or too far in the past', async () => {
    await assert.rejects(sim.call(owner, 'checkIn', BigInt(sim.time + DAY)), /future/);
    await assert.rejects(sim.call(owner, 'checkIn', BigInt(sim.time - DAY)), /too old/);
  });

  it('cannot be triggered before the deadline', async () => {
    sim.advance(29 * DAY);
    await assert.rejects(sim.call(stranger, 'trigger'), /still within/);
  });

  it('can be triggered by anyone after the deadline', async () => {
    sim.advance(30 * DAY);
    await sim.call(stranger, 'trigger');
    const l = sim.ledger();
    assert.equal(l.state, SwitchState.triggered);
    assert.equal(l.claimableAt, l.deadline + GRACE);
  });

  it('lets the owner revive a triggered switch during the grace period', async () => {
    sim.advance(31 * DAY);
    await sim.call(stranger, 'trigger');
    await sim.call(owner, 'checkIn', BigInt(sim.time));
    const l = sim.ledger();
    assert.equal(l.state, SwitchState.armed);
    assert.equal(l.revivals, 1n);
    assert.equal(l.deadline, BigInt(sim.time) + INTERVAL);
    await assert.rejects(sim.call(beneficiary, 'claim'), /not been triggered/);
  });

  it('blocks claims during the grace period', async () => {
    sim.advance(31 * DAY);
    await sim.call(stranger, 'trigger');
    await assert.rejects(sim.call(beneficiary, 'claim'), /Grace period still running/);
  });

  it('lets only the committed beneficiary claim after the grace period', async () => {
    sim.advance(31 * DAY);
    await sim.call(stranger, 'trigger');
    sim.advance(7 * DAY);
    await assert.rejects(sim.call(stranger, 'claim'), /not the committed beneficiary/);
    await assert.rejects(
      sim.call({ secretKey: beneficiary.secretKey, salt: bytes(8) }, 'claim'),
      /not the committed beneficiary/,
    );
    await sim.call(beneficiary, 'claim');
    const l = sim.ledger();
    assert.equal(l.state, SwitchState.claimed);
    assert.equal(l.heir.is_some, true);
    assert.equal(hex(l.heir.value), hex(publicKey(beneficiary.secretKey)));
    assert.equal(hex(l.owner), hex(publicKey(beneficiary.secretKey)));
    await assert.rejects(sim.call(owner, 'checkIn', BigInt(sim.time)), /not the owner/);
  });

  it('lets the owner rotate the beneficiary and legacy payload', async () => {
    const newSalt = bytes(7);
    await sim.call(owner, 'setBeneficiary', commitBeneficiary(publicKey(stranger.secretKey), newSalt));
    await sim.call(owner, 'setLegacy', bytes(0xbb));
    assert.equal(hex(sim.ledger().legacyRef), hex(bytes(0xbb)));
    sim.advance(38 * DAY);
    await sim.call(beneficiary, 'trigger');
    await assert.rejects(sim.call(beneficiary, 'claim'), /not the committed beneficiary/);
    await sim.call({ secretKey: stranger.secretKey, salt: newSalt }, 'claim');
    assert.equal(sim.ledger().state, SwitchState.claimed);
  });

  it('can be cancelled by the owner, after which nothing else works', async () => {
    await assert.rejects(sim.call(stranger, 'cancel'), /not the owner/);
    await sim.call(owner, 'cancel');
    assert.equal(sim.ledger().state, SwitchState.cancelled);
    sim.advance(40 * DAY);
    await assert.rejects(sim.call(stranger, 'trigger'), /not armed/);
    await assert.rejects(sim.call(owner, 'checkIn', BigInt(sim.time)), /not armed/);
  });
});
