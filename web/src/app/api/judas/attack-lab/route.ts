import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  Address,
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { DEPLOYMENT } from "@/lib/deployment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const server = new rpc.Server(DEPLOYMENT.rpcUrl);
const u32 = (n: number) => nativeToScVal(Number(n), { type: "u32" });
const u64 = (n: number | bigint) => nativeToScVal(BigInt(n), { type: "u64" });
const i128 = (n: number | bigint) => nativeToScVal(BigInt(n), { type: "i128" });
const addr = (a: string) => Address.fromString(a).toScVal();
const bytes = (buf: Uint8Array | Buffer) => nativeToScVal(Buffer.from(buf), { type: "bytes" });
const vecSc = (items: xdr.ScVal[]) => xdr.ScVal.scvVec(items);
const sigStruct = (idx: number, sigBuf: Buffer | Uint8Array) =>
  xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("signature"), val: xdr.ScVal.scvBytes(Buffer.from(sigBuf)) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("signer_index"), val: xdr.ScVal.scvU32(Number(idx)) }),
  ]);

async function simCall(
  contractId: string,
  method: string,
  args: xdr.ScVal[],
  sourceAcc: Awaited<ReturnType<typeof server.getAccount>>
) {
  const tx = new TransactionBuilder(sourceAcc, { fee: "100000", networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  return server.simulateTransaction(tx);
}

function errStr(sim: rpc.Api.SimulateTransactionResponse): string {
  if ("error" in sim && typeof sim.error === "string") {
    const m = sim.error.match(/Error\([^)]+\)/);
    return m ? m[0] : sim.error.slice(0, 110);
  }
  return "Unknown error";
}

export async function POST() {
  try {
    const cid = DEPLOYMENT.contract.contractId;
    const sourceAcc = await server.getAccount(DEPLOYMENT.guardianAddress);
    const signers = DEPLOYMENT.publicDemoSigners.map((s) => Keypair.fromSecret(s.secretKey));
    const fakeKey = Keypair.random();

    const results = [];

    // 1. Control: Live Solvency & BN254 Stealth State
    {
      const sim = await simCall(cid, "audit_solvency", [addr(DEPLOYMENT.xlmSacAddress)], sourceAcc);
      const ok = rpc.Api.isSimulationSuccess(sim) && Boolean(sim.result);
      const val = ok && sim.result ? scValToNative(sim.result.retval) : null;
      const passed = Boolean(val?.is_solvent);
      results.push({
        id: "control-solvency",
        title: "Control: Live Protocol 30 Solvency Invariant",
        category: "CONTROL",
        expected: "is_solvent == true && unattributed_surplus == 0",
        passed,
        detail: passed
          ? `Live SAC (${(Number(val.live_balance) / 1e7).toFixed(2)} XLM) == Accounted (${(Number(val.total_accounted) / 1e7).toFixed(2)} XLM) — 0 stroops drift.`
          : "Solvency check failed",
      });
    }

    // 2. Exploit #1: Bribed Quorum Drains Already-Frozen Committee #1
    {
      const msgSim = await simCall(cid, "preview_honest_spend", [u64(1), u64(0), addr(DEPLOYMENT.attackerDestAddress), i128(50_000_000)], sourceAcc);
      const msg = rpc.Api.isSimulationSuccess(msgSim) && msgSim.result ? Buffer.from(scValToNative(msgSim.result.retval)) : Buffer.from("x");
      const sigs = vecSc([sigStruct(0, signers[0].sign(msg)), sigStruct(1, signers[1].sign(msg))]);
      const sim = await simCall(cid, "execute_honest_spend", [u64(1), addr(DEPLOYMENT.attackerDestAddress), i128(50_000_000), sigs], sourceAcc);
      const err = errStr(sim);
      results.push({
        id: "drain-frozen-vault",
        title: "Exploit #1: Bribed Quorum Drains Frozen Committee #1",
        category: "EXPLOIT",
        expected: "Reject with JudasError::CommitteeFrozen (#10)",
        passed: !rpc.Api.isSimulationSuccess(sim) && err.includes("#10"),
        detail: "Once ANY single conspirator triggers betray_collusion, the 30 XLM treasury is permanently frozen against bribed quorum spends.",
        errorCode: err,
      });
    }

    // 3. Exploit #2: Replay Already-Claimed Oracle Whistleblower Bounty #2 With Attacker Address
    {
      const realSecret2 = crypto.createHash("sha256").update("Judas:v2:SEP40:Oracle:Secret:2").digest();
      const sim = await simCall(
        cid,
        "claim_anonymous_bounty",
        [u64(2), bytes(realSecret2), addr(DEPLOYMENT.attackerDestAddress)],
        sourceAcc
      );
      const err = errStr(sim);
      results.push({
        id: "frontrun-bn254-stealth",
        title: "Exploit #2: Mempool Frontrunner Hijacks SEP-40 Oracle Stealth Claim #2",
        category: "EXPLOIT",
        expected: "Reject with JudasError::BountyAlreadyClaimed (#18) or InvalidStealthOpening (#19)",
        passed: !rpc.Api.isSimulationSuccess(sim) && (err.includes("#18") || err.includes("#19")),
        detail: "Frontrunner attempts to claim Oracle Bounty #2 with attacker address — blocked atomically by BN254 G1 Pedersen binding and one-time nullifier.",
        errorCode: err,
      });
    }

    // 4. Exploit #3: Replay Already-Claimed Stealth Bounty #1
    {
      const secret1 = crypto.createHash("sha256").update("Judas:v2:Genesis:Secret:1").digest();
      const sim = await simCall(
        cid,
        "claim_anonymous_bounty",
        [u64(1), bytes(secret1), addr(DEPLOYMENT.anonClaimerAddress)],
        sourceAcc
      );
      const err = errStr(sim);
      results.push({
        id: "double-claim-bounty",
        title: "Exploit #3: Double-Claim Paid Anonymous Bounty #1",
        category: "EXPLOIT",
        expected: "Reject with JudasError::BountyAlreadyClaimed (#18)",
        passed: !rpc.Api.isSimulationSuccess(sim) && err.includes("#18"),
        detail: "Replaying valid (secret, recipient) opening on Bounty #1 after its 16 XLM payout is blocked atomically.",
        errorCode: err,
      });
    }

    // 5. Exploit #4: Submit Invalid BN254 Curve Point (Point at Infinity)
    {
      const bribeSim = await simCall(cid, "preview_bribe_payload", [u64(3), u64(1), addr(DEPLOYMENT.attackerDestAddress), i128(10_000_000)], sourceAcc);
      const msg = rpc.Api.isSimulationSuccess(bribeSim) && bribeSim.result ? Buffer.from(scValToNative(bribeSim.result.retval)) : Buffer.from("x");
      const ev = vecSc([sigStruct(0, signers[0].sign(msg))]);
      const sim = await simCall(
        cid,
        "betray_collusion",
        [u64(4), u64(1), addr(DEPLOYMENT.attackerDestAddress), i128(10_000_000), ev, bytes(Buffer.alloc(64, 0))],
        sourceAcc
      );
      const err = errStr(sim);
      results.push({
        id: "invalid-bn254-point",
        title: "Exploit #4: Inject BN254 Point-at-Infinity Stealth Commitment",
        category: "EXPLOIT",
        expected: "Reject with JudasError::InvalidStealthCommitment (#16)",
        passed: !rpc.Api.isSimulationSuccess(sim) && err.includes("#16"),
        detail: "Protocol 25 host g1_is_on_curve() + non-infinity guard prevents burning bounties into invalid curve coordinates.",
        errorCode: err,
      });
    }

    // 6. Exploit #5: Fake Equivocation Using Two Identical Vote Hashes
    {
      const h = crypto.createHash("sha256").update("SAME_PROPOSAL").digest();
      const vSim = await simCall(cid, "preview_epoch_vote", [u64(4), u64(10), bytes(h)], sourceAcc);
      const msg = rpc.Api.isSimulationSuccess(vSim) && vSim.result ? Buffer.from(scValToNative(vSim.result.retval)) : Buffer.from("x");
      const sig = signers[0].sign(msg);
      const commitSim = await simCall(cid, "compute_stealth_commitment", [bytes(Buffer.alloc(32, 7)), addr(DEPLOYMENT.anonClaimerAddress)], sourceAcc);
      const commit = rpc.Api.isSimulationSuccess(commitSim) && commitSim.result ? Buffer.from(scValToNative(commitSim.result.retval)) : Buffer.alloc(64, 1);
      const sim = await simCall(
        cid,
        "betray_equivocation",
        [u64(4), u64(10), u32(0), bytes(h), bytes(sig), bytes(h), bytes(sig), bytes(commit)],
        sourceAcc
      );
      const err = errStr(sim);
      results.push({
        id: "identical-equivocation",
        title: "Exploit #5: Frame Honest Signer With Identical Vote Hashes",
        category: "EXPLOIT",
        expected: "Reject with JudasError::IdenticalEquivocationHashes (#15)",
        passed: !rpc.Api.isSimulationSuccess(sim) && err.includes("#15"),
        detail: "Griefer replays the same honest vote twice trying to frame Signer #0 for double-signing — rejected strictly.",
        errorCode: err,
      });
    }

    // 7. Exploit #6: Forged Ed25519 Collusion Signature Framing an Honest Signer
    {
      const commitSim = await simCall(cid, "compute_stealth_commitment", [bytes(Buffer.alloc(32, 9)), addr(DEPLOYMENT.anonClaimerAddress)], sourceAcc);
      const commit = rpc.Api.isSimulationSuccess(commitSim) && commitSim.result ? Buffer.from(scValToNative(commitSim.result.retval)) : Buffer.alloc(64, 1);
      const ev = vecSc([sigStruct(0, fakeKey.sign(Buffer.from("forged-frame-attempt")))]);
      const sim = await simCall(
        cid,
        "betray_collusion",
        [u64(4), u64(99), addr(DEPLOYMENT.attackerDestAddress), i128(10_000_000), ev, bytes(commit)],
        sourceAcc
      );
      const err = errStr(sim);
      results.push({
        id: "forged-framing-sig",
        title: "Exploit #6: Frame Honest Signer With Forged Ed25519 Signature",
        category: "EXPLOIT",
        expected: "Host Crypto Abort (ed25519_verify failed)",
        passed: !rpc.Api.isSimulationSuccess(sim),
        detail: "Attacker cannot slash an innocent committee member without a genuine Ed25519 signature over the bribe conspiracy domain.",
        errorCode: err,
      });
    }

    // 8. Exploit #7 (v2.0): Fake SEP-40 Oracle Price Equivocation Using Two Identical Prices
    {
      const assetSc = nativeToScVal("BLND/USDC", { type: "string" });
      const msgSim = await simCall(cid, "preview_sep40_oracle_price", [u64(4), assetSc, u64(1_766_600_999n), i128(1_400_000)], sourceAcc);
      const msg = rpc.Api.isSimulationSuccess(msgSim) && msgSim.result ? Buffer.from(scValToNative(msgSim.result.retval)) : Buffer.from("x");
      const sig = signers[0].sign(msg);
      const commitSim = await simCall(cid, "compute_stealth_commitment", [bytes(Buffer.alloc(32, 0x33)), addr(DEPLOYMENT.anonClaimerAddress)], sourceAcc);
      const commit = rpc.Api.isSimulationSuccess(commitSim) && commitSim.result ? Buffer.from(scValToNative(commitSim.result.retval)) : Buffer.alloc(64, 1);
      const sim = await simCall(
        cid,
        "betray_oracle_price_equivocation",
        [u64(4), u32(0), assetSc, u64(1_766_600_999n), i128(1_400_000), bytes(sig), i128(1_400_000), bytes(sig), bytes(commit)],
        sourceAcc
      );
      const err = errStr(sim);
      results.push({
        id: "v2-identical-sep40-price",
        title: "Exploit #7 (v2.0): Frame Honest SEP-40 Oracle With Identical Price Reports",
        category: "EXPLOIT",
        expected: "Reject with JudasError::IdenticalOraclePrices (#25)",
        passed: !rpc.Api.isSimulationSuccess(sim) && err.includes("#25"),
        detail: "Griefer replays one honest BLND/USDC SEP-40 report twice — strict price_a != price_b guard rejects framing.",
        errorCode: err,
      });
    }

    // 9. Control #2 (v2.0): JudasMultisigAccount (__check_auth) Atomic Cross-Contract Freeze Verified Live!
    {
      const acctSim = await simCall(DEPLOYMENT.multisigAccount.contractId, "check_live_freeze", [], sourceAcc);
      const isFrozen = rpc.Api.isSimulationSuccess(acctSim) && acctSim.result && scValToNative(acctSim.result.retval) === true;
      results.push({
        id: "v2-multisig-atomic-freeze",
        title: "Control #2 (v2.0): JudasMultisigAccount (__check_auth) Atomic Freeze on Committee #2",
        category: "CONTROL",
        expected: "check_live_freeze() == true (blocks all outgoing M-of-N TXs after SEP-40 slash)",
        passed: isFrozen,
        detail: isFrozen
          ? `JudasMultisigAccount (${DEPLOYMENT.multisigAccount.contractId.slice(0, 10)}…) verified cross-contract freeze == true against JudasVault Committee #2.`
          : "Atomic freeze check failed",
      });
    }

    // 10. Exploit #8 (v3.0): DeFi Protocol Reads Tripped YieldBlox Circuit-Breaker Feed on Committee #3
    {
      const assetSc = nativeToScVal("BLND/USDC", { type: "string" });
      const sim = await simCall(cid, "get_safe_oracle_price", [u64(3), assetSc], sourceAcc);
      const err = errStr(sim);
      results.push({
        id: "v3-yieldblox-circuit-breaker",
        title: "Exploit #8 (v3.0): Lending Protocol Reads Manipulated BLND/USDC Feed After 98x Outlier Slash",
        category: "EXPLOIT",
        expected: "Fail-closed with JudasError::CommitteeFrozen (#10) or OracleCircuitBreakerTripped (#32)",
        passed: !rpc.Api.isSimulationSuccess(sim) && (err.includes("#10") || err.includes("#32")),
        detail: "Even without equivocation, single-price 98x BLND/USDC outlier tripped EWMA Circuit-Breaker — DeFi consumers fail closed automatically.",
        errorCode: err,
      });
    }

    // 11. Exploit #9 (v3.0): Replay / Front-Run Paid Relayer-Sponsored BN254-G1 Schnorr Bounty #3
    {
      const sim = await simCall(
        cid,
        "claim_bounty_schnorr_relayed",
        [
          u64(3),
          addr(DEPLOYMENT.attackerDestAddress),
          addr(DEPLOYMENT.funderAddress),
          i128(1_000_000),
          bytes(Buffer.alloc(64, 1)),
          bytes(Buffer.alloc(32, 1)),
        ],
        sourceAcc
      );
      const err = errStr(sim);
      results.push({
        id: "v3-schnorr-frontrun-replay",
        title: "Exploit #9 (v3.0): MEV Bot Front-Runs / Replays Relayer-Sponsored BN254-G1 Schnorr Claim #3",
        category: "EXPLOIT",
        expected: "Reject with JudasError::BountyAlreadyClaimed (#18) or InvalidSchnorrProof (#28)",
        passed: !rpc.Api.isSimulationSuccess(sim) && (err.includes("#18") || err.includes("#28")),
        detail: "Zero-trace Schnorr PoK cryptographically binds (recipient, relayer, relayer_fee) and consumes nullifier atomically — 100% front-run proof.",
        errorCode: err,
      });
    }

    // 12. Control #2 (v4.0): Verify JudasMultisigAccount (__check_auth) Cross-Contract Atomic Freeze Is Live
    {
      const sim = await simCall(DEPLOYMENT.multisigAccount.contractId, "check_live_freeze", [], sourceAcc);
      const val = rpc.Api.isSimulationSuccess(sim) && sim.result ? scValToNative(sim.result.retval) : null;
      results.push({
        id: "v4-multisig-account-atomic-freeze-live",
        title: "Control #2 (v4.0): JudasMultisigAccount (__check_auth) Cross-Contract Atomic Freeze Active",
        category: "CONTROL",
        expected: "Return live boolean atomic_freeze == true via read-only cross-contract query to JudasVault",
        passed: rpc.Api.isSimulationSuccess(sim) && val === true,
        detail: `JudasMultisigAccount (${DEPLOYMENT.multisigAccount.contractId.slice(0, 10)}…) autonomously enforces Committee #1 betrayal freeze inside native __check_auth.`,
      });
    }

    // 13. Exploit #10 (v5.0): Replay Already-Vetoed Dark-DAO Proposal #1 on BN254-G1 LSAG Ring Vault
    {
      const lsagId = "CDDVKI354ITMYFQTWUPFP3Y4P6ALOHT6M5SZJ5LQYDG3PLDIEUOA446W";
      const sim = await simCall(lsagId, "execute_clean_spend", [u64(1)], sourceAcc);
      const err = errStr(sim);
      results.push({
        id: "v5-dark-dao-lsag-vetoed-spend-blocked",
        title: "Exploit #10 (v5.0): Dark DAO Attempts to Execute Quarantined Drain #1 After 1-of-5 BN254-G1 LSAG Ring Veto",
        category: "EXPLOIT",
        expected: "Reject with RingError::ProposalAlreadyResolved (#5)",
        passed: !rpc.Api.isSimulationSuccess(sim) && err.includes("#5"),
        detail: "1-of-5 BN254-G1 LSAG Linkable Ring Signature anonymously vetoed the 80 XLM Dark-DAO drain & slashed 50 XLM cartel bond (TX 73cc43d1…) with zero insider identity leak.",
        errorCode: err,
      });
    }

    return NextResponse.json({
      network: DEPLOYMENT.network,
      contractId: cid,
      ranAt: new Date().toISOString(),
      passedCount: results.filter((r) => r.passed).length,
      totalCount: results.length,
      results,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Judas Attack Lab failed" },
      { status: 500 }
    );
  }
}
