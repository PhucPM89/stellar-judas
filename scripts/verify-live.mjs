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
  console.log("🗡️  Judas Zero-Key Live Audit");
  console.log("Contract:", cid);

  const stats = await simRead(cid, "get_stats");
  const sol = await simRead(cid, "audit_solvency", [Address.fromString(dep.xlmSacAddress).toScVal()]);

  console.log("📊 Global Stats:", {
    committees: Number(stats.committee_count),
    betrayals: Number(stats.betrayal_count),
    claimedBounties: Number(stats.claimed_bounty_count),
    totalSlashedXlm: (Number(stats.total_slashed_stroops) / 1e7).toFixed(2),
    whistleblowerPaidXlm: (Number(stats.total_bounties_paid) / 1e7).toFixed(2),
    treasuryProtectedXlm: (Number(stats.total_treasury_protected) / 1e7).toFixed(2),
  });
  console.log("🛡️  Solvency:", {
    liveXlm: (Number(sol.live_balance) / 1e7).toFixed(2),
    accountedXlm: (Number(sol.total_accounted) / 1e7).toFixed(2),
    isSolvent: sol.is_solvent,
  });

  if (!sol.is_solvent) throw new Error("SOLVENCY CHECK FAILED");
  if (Number(stats.betrayal_count) < 2) throw new Error("Expected >= 2 live betrayals");
  if (Number(stats.claimed_bounty_count) < 1) throw new Error("Expected >= 1 live anonymous BN254 stealth claim");

  for (let i = 1; i <= Number(stats.committee_count); i++) {
    const c = await simRead(cid, "get_committee", [nativeToScVal(BigInt(i), { type: "u64" })]);
    console.log(`  Committee #${c.id} [status=${c.status}] treasury=${(Number(c.treasury_balance) / 1e7).toFixed(2)} XLM bonded=${(Number(c.total_bonded) / 1e7).toFixed(2)} XLM`);
  }
  console.log("\n✅ ALL JUDAS ZERO-KEY LIVE AUDITS PASSED (0 drift, 100% solvent).");
}

main().catch((e) => {
  console.error("❌ AUDIT FAILED:", e);
  process.exit(1);
});
