import { NextResponse } from "next/server";
import {
  Address,
  Contract,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";
import { DEPLOYMENT } from "@/lib/deployment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const server = new rpc.Server(DEPLOYMENT.rpcUrl);

async function simRead(
  contractId: string,
  method: string,
  args: ReturnType<typeof nativeToScVal>[],
  sourceAcc: Awaited<ReturnType<typeof server.getAccount>>
) {
  const tx = new TransactionBuilder(sourceAcc, {
    fee: "10000",
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) {
    throw new Error(`${method} failed: ${"error" in sim ? sim.error : "unknown"}`);
  }
  return scValToNative(sim.result.retval);
}

export async function GET() {
  try {
    const cid = DEPLOYMENT.contract.contractId;
    const acctId = DEPLOYMENT.multisigAccount.contractId;
    const sourceAcc = await server.getAccount(DEPLOYMENT.guardianAddress);

    const lsagRingId = "CDCXPIV5TDRLYMPEMW4X7GGW7JGXQXK6W22WPXTUNEQIZG22EU5EO7OY";
    const [stats, sol, acctFrozen, instab, oracleGuardRaw, lsagStats] = await Promise.all([
      simRead(cid, "get_stats", [], sourceAcc),
      simRead(cid, "audit_solvency", [Address.fromString(DEPLOYMENT.xlmSacAddress).toScVal()], sourceAcc),
      simRead(acctId, "check_live_freeze", [], sourceAcc),
      simRead(
        cid,
        "compute_bribe_instability",
        [nativeToScVal(3n, { type: "u64" }), nativeToScVal(60_000_000n, { type: "i128" })],
        sourceAcc
      ),
      simRead(
        cid,
        "get_oracle_guard",
        [nativeToScVal(3n, { type: "u64" }), nativeToScVal("BLND/USDC", { type: "string" })],
        sourceAcc
      ).catch(() => null),
      simRead(lsagRingId, "get_stats", [], sourceAcc).catch(() => null),
    ]);

    const cCount = Number(stats.committee_count || 0);
    const bCount = Number(stats.betrayal_count || 0);

    const cIds = new Set<number>();
    for (let i = 1; i <= Math.min(3, cCount); i++) cIds.add(i);
    for (let i = Math.max(1, cCount - 5); i <= cCount; i++) cIds.add(i);

    const committees = await Promise.all(
      Array.from(cIds)
        .sort((a, b) => a - b)
        .map(async (id) => {
          const c = await simRead(cid, "get_committee", [nativeToScVal(BigInt(id), { type: "u64" })], sourceAcc);
          return {
            id: Number(c.id),
            label: String(c.label),
            status: Number(c.status) === 0 ? "Active" : "FrozenByBetrayal",
            thresholdM: Number(c.threshold_m),
            whistleblowerBps: Number(c.whistleblower_bps),
            treasuryXlm: Number(c.treasury_balance) / 1e7,
            totalBondedXlm: Number(c.total_bonded) / 1e7,
            nonce: Number(c.nonce),
            signers: (c.signers || []).map((s: { bond_stroops: bigint; slashed: boolean; ed25519_pk: Uint8Array }, idx: number) => ({
              index: idx,
              bondXlm: Number(s.bond_stroops) / 1e7,
              slashed: Boolean(s.slashed),
              pkHex: Buffer.from(s.ed25519_pk).toString("hex").slice(0, 14) + "…",
            })),
          };
        })
    );

    const bIds = new Set<number>();
    for (let i = 1; i <= Math.min(3, bCount); i++) bIds.add(i);
    for (let i = Math.max(1, bCount - 5); i <= bCount; i++) bIds.add(i);

    const bounties = await Promise.all(
      Array.from(bIds)
        .sort((a, b) => a - b)
        .map(async (id) => {
          const b = await simRead(cid, "get_bounty", [nativeToScVal(BigInt(id), { type: "u64" })], sourceAcc);
          const k = Number(b.betrayal_kind);
          return {
            id: Number(b.id),
            committeeId: Number(b.committee_id),
            kind:
              k === 1
                ? "Bribe Conspiracy"
                : k === 3
                ? "SEP-40 Oracle Price Equivocation"
                : k === 4
                ? "YieldBlox EWMA Price Outlier"
                : "Double-Sign Equivocation",
            slashedSignersCount: Number(b.slashed_signers_count),
            totalSlashedXlm: Number(b.total_slashed_stroops) / 1e7,
            whistleblowerRewardXlm: Number(b.whistleblower_reward) / 1e7,
            victimCompensationXlm: Number(b.victim_compensation) / 1e7,
            stealthCommitmentHex: Buffer.from(b.stealth_commitment).toString("hex").slice(0, 24) + "…",
            claimed: Boolean(b.claimed),
            createdLedger: Number(b.created_ledger),
            claimedLedger: Number(b.claimed_ledger),
          };
        })
    );

    return NextResponse.json({
      version: DEPLOYMENT.version,
      network: DEPLOYMENT.network,
      ledgerSequence: Number(stats.ledger_sequence || sol.ledger_sequence || 0),
      contractId: cid,
      wasmSizeBytes: DEPLOYMENT.contract.wasmSizeBytes,
      multisigAccount: {
        contractId: acctId,
        wasmSizeBytes: DEPLOYMENT.multisigAccount.wasmSizeBytes,
        linkedCommitteeId: DEPLOYMENT.multisigAccount.linkedCommitteeId,
        atomicFreezeActive: Boolean(acctFrozen),
      },
      bribeInstability: {
        committeeId: Number(instab.committee_id),
        whistleblowerPayoffXlm: Number(instab.whistleblower_payoff) / 1e7,
        bribePerSignerXlm: Number(instab.bribe_per_signer) / 1e7,
        defectionDominates: Boolean(instab.defection_dominates),
        leverageRatio: Number(instab.leverage_bps) / 10000,
      },
      oracleGuard: oracleGuardRaw
        ? {
            committeeId: Number(oracleGuardRaw.committee_id || 3),
            assetPair: String(oracleGuardRaw.asset_code || "BLND/USDC"),
            ewmaPrice: String(oracleGuardRaw.anchor_price ?? "0"),
            lastPrice: String(oracleGuardRaw.last_price ?? "0"),
            maxDeviationBps: Number(oracleGuardRaw.max_deviation_bps || 0),
            circuitBroken: Boolean(oracleGuardRaw.circuit_breaker_tripped),
            updatesCount: Number(oracleGuardRaw.updates_count || 0),
            lastUpdateLedger: Number(oracleGuardRaw.last_timestamp || 0),
          }
        : null,
      stats: {
        committeeCount: cCount,
        betrayalCount: bCount,
        oracleSlashesCount: Number(stats.oracle_slashes_count || 0),
        outlierSlashesCount: Number(stats.outlier_slashes_count || 0),
        schnorrClaimsCount: Number(stats.schnorr_claims_count || 0),
        claimedBountyCount: Number(stats.claimed_bounty_count || 0),
        totalSlashedXlm: Number(stats.total_slashed_stroops || 0) / 1e7,
        totalBountiesPaidXlm: Number(stats.total_bounties_paid || 0) / 1e7,
        totalTreasuryProtectedXlm: Number(stats.total_treasury_protected || 0) / 1e7,
      },
      solvency: {
        liveXlm: Number(sol.live_balance || 0) / 1e7,
        accountedXlm: Number(sol.total_accounted || 0) / 1e7,
        isSolvent: Boolean(sol.is_solvent),
      },
      lsagRingV5: lsagStats
        ? {
            contractId: lsagRingId,
            committeeCount: Number(lsagStats.committee_count || 0),
            proposalCount: Number(lsagStats.proposal_count || 0),
            lsagVetoesExecuted: Number(lsagStats.lsag_vetoes_executed || 0),
            totalTreasurySavedXlm: Number(lsagStats.total_treasury_saved || 0) / 1e7,
            totalCartelSlashedXlm: Number(lsagStats.total_cartel_slashed || 0) / 1e7,
          }
        : null,
      committees,
      bounties,
      proofTxs: DEPLOYMENT.proofTxs,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to query Judas Testnet state" },
      { status: 500 }
    );
  }
}
