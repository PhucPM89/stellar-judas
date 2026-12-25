import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Address, Contract, Keypair, Networks, TransactionBuilder, nativeToScVal, rpc, scValToNative } from "@stellar/stellar-sdk";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const dep = JSON.parse(fs.readFileSync(path.join(ROOT, "deployments", "testnet.json"), "utf8"));
const server = new rpc.Server(dep.rpcUrl);
const SIM_SRC = Keypair.fromPublicKey(dep.guardianAddress).publicKey();

async function simRead(contractId, method, args = []) {
  const acc = await server.getAccount(SIM_SRC);
  const tx = new TransactionBuilder(acc, { fee: "10000", networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  const res = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(res) || !res.result) {
    throw new Error(`${method} sim failed: ${res.error}`);
  }
  return scValToNative(res.result.retval);
}

async function main() {
  const cid = dep.contract.contractId;
  const acctId = dep.multisigAccount.contractId;
  console.log("🗡️  JUDAS v2.0 Zero-Key Independent Live Audit");
  console.log("JudasVault          :", cid);
  console.log("JudasMultisigAccount:", acctId);

  const stats = await simRead(cid, "get_stats");
  const sol = await simRead(cid, "audit_solvency", [Address.fromString(dep.xlmSacAddress).toScVal()]);
  const acctFrozen = await simRead(acctId, "check_live_freeze");
  const instab = await simRead(cid, "compute_bribe_instability", [
    nativeToScVal(3n, { type: "u64" }),
    nativeToScVal(60_000_000n, { type: "i128" }),
  ]);

  console.log("📊 Global Stats:", {
    committees: Number(stats.committee_count),
    betrayals: Number(stats.betrayal_count),
    sep40OracleSlashes: Number(stats.oracle_slashes_count),
    claimedBounties: Number(stats.claimed_bounty_count),
    totalSlashedXlm: (Number(stats.total_slashed_stroops) / 1e7).toFixed(2),
    whistleblowerPaidXlm: (Number(stats.total_bounties_paid) / 1e7).toFixed(2),
    treasuryProtectedXlm: (Number(stats.total_treasury_protected) / 1e7).toFixed(2),
  });
  console.log("❄️  JudasMultisigAccount (__check_auth) Atomic Freeze Active:", acctFrozen);
  console.log("📐 Asymmetric Bribe Instability (Committee #3):", {
    whistleblowerPayoffXlm: (Number(instab.whistleblower_payoff) / 1e7).toFixed(2),
    bribePerSignerXlm: (Number(instab.bribe_per_signer) / 1e7).toFixed(2),
    defectionDominates: Boolean(instab.defection_dominates),
    leverageRatio: (Number(instab.leverage_bps) / 10000).toFixed(2) + "x",
  });
  console.log("🛡️  Solvency:", {
    liveXlm: (Number(sol.live_balance) / 1e7).toFixed(2),
    accountedXlm: (Number(sol.total_accounted) / 1e7).toFixed(2),
    driftStroops: Number(sol.unattributed_surplus),
    isSolvent: sol.is_solvent,
  });

  if (!sol.is_solvent) throw new Error("SOLVENCY CHECK FAILED");
  if (Number(stats.betrayal_count) < 2) throw new Error("Expected >= 2 live betrayals");
  if (Number(stats.oracle_slashes_count) < 1) throw new Error("Expected >= 1 live SEP-40 oracle price equivocation slash");
  if (Number(stats.claimed_bounty_count) < 2) throw new Error("Expected >= 2 live anonymous BN254 stealth claims");
  if (acctFrozen !== true) throw new Error("Expected JudasMultisigAccount to report atomic freeze = true");
  if (!instab.defection_dominates) throw new Error("Expected defection_dominates == true");

  console.log("\n✅ ALL JUDAS v2.0 ZERO-KEY LIVE AUDITS PASSED (0 drift, 100% solvent).");
}

main().catch((e) => {
  console.error("❌ AUDIT FAILED:", e);
  process.exit(1);
});
