import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  Address,
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const RPC_URL = "https://soroban-testnet.stellar.org";
const XLM_SAC = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const STELLAR_BIN = "C:\\Users\\minhp\\tools\\stellar-cli\\stellar.exe";
const server = new rpc.Server(RPC_URL);

async function friendbot(pubKey) {
  const res = await fetch(`https://friendbot.stellar.org?addr=${pubKey}`);
  if (!res.ok) {
    const txt = await res.text();
    if (!txt.includes("createAccountAlreadyExist") && !txt.includes("already funded")) {
      throw new Error(`Friendbot failed for ${pubKey}: ${txt.slice(0, 140)}`);
    }
  }
}

function deployWasmViaCli(wasmRelPath, secretKey, label, saltHex) {
  const wasmPath = path.join(ROOT, wasmRelPath);
  const args = [
    "contract",
    "deploy",
    "--wasm",
    wasmPath,
    "--source-account",
    secretKey,
    "--network",
    "testnet",
  ];
  if (saltHex) args.push("--salt", saltHex);
  const out = execFileSync(STELLAR_BIN, args, { encoding: "utf8" }).trim();
  const lines = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const cid = lines[lines.length - 1];
  console.log(`✅ Deployed ${label}: ${cid}`);
  return cid;
}

async function simRead(contractId, method, args, sourcePub) {
  const acc = await server.getAccount(sourcePub);
  const tx = new TransactionBuilder(acc, { fee: "100000", networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  const res = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(res) || !res.result) {
    throw new Error(`simRead(${method}) failed: ${res.error}`);
  }
  return scValToNative(res.result.retval);
}

async function invoke(contractId, method, args, signer, desc) {
  const acc = await server.getAccount(signer.publicKey());
  const tx = new TransactionBuilder(acc, { fee: "1000000", networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(60)
    .build();
  const prepared = await server.prepareTransaction(tx);
  prepared.sign(signer);
  const sendRes = await server.sendTransaction(prepared);
  if (sendRes.status === "ERROR") {
    throw new Error(`[${desc}] sendTransaction ERROR: ${JSON.stringify(sendRes.errorResult)}`);
  }
  let getRes = await server.getTransaction(sendRes.hash);
  for (let i = 0; i < 30 && getRes.status === "NOT_FOUND"; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    getRes = await server.getTransaction(sendRes.hash);
  }
  if (getRes.status !== "SUCCESS") {
    throw new Error(`[${desc}] TX ${sendRes.hash} status=${getRes.status}`);
  }
  const retval = getRes.returnValue ? scValToNative(getRes.returnValue) : null;
  const record = {
    description: desc,
    method,
    hash: sendRes.hash,
    ledger: getRes.ledger,
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${sendRes.hash}`,
  };
  console.log(`✅ [${desc}] ledger=#${getRes.ledger} tx=${sendRes.hash.slice(0, 12)}...`);
  return { record, retval };
}

const u32 = (n) => nativeToScVal(Number(n), { type: "u32" });
const u64 = (n) => nativeToScVal(BigInt(n), { type: "u64" });
const i128 = (n) => nativeToScVal(BigInt(n), { type: "i128" });
const str = (s) => nativeToScVal(s, { type: "string" });
const addr = (a) => Address.fromString(a).toScVal();
const bytes = (buf) => nativeToScVal(Buffer.from(buf), { type: "bytes" });
const vecSc = (items) => xdr.ScVal.scvVec(items);
const sigStruct = (idx, sigBuf) =>
  xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("signature"),
      val: xdr.ScVal.scvBytes(Buffer.from(sigBuf)),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("signer_index"),
      val: xdr.ScVal.scvU32(Number(idx)),
    }),
  ]);

async function main() {
  const secretsPath = path.join(ROOT, ".secrets.local.json");
  let s = fs.existsSync(secretsPath) ? JSON.parse(fs.readFileSync(secretsPath, "utf8")) : {};
  const funder = s.funderSecret ? Keypair.fromSecret(s.funderSecret) : Keypair.random();
  const guardian = s.guardianSecret ? Keypair.fromSecret(s.guardianSecret) : Keypair.random();
  const anonClaimer = s.anonClaimerSecret ? Keypair.fromSecret(s.anonClaimerSecret) : Keypair.random();
  const attackerDest = s.attackerDestSecret ? Keypair.fromSecret(s.attackerDestSecret) : Keypair.random();

  // Intentionally public Testnet demo committee keys (0 privilege) for interactive Judge Bribe/Betrayal Arena
  const demoS0 = s.demoSigner0Secret ? Keypair.fromSecret(s.demoSigner0Secret) : Keypair.random();
  const demoS1 = s.demoSigner1Secret ? Keypair.fromSecret(s.demoSigner1Secret) : Keypair.random();
  const demoS2 = s.demoSigner2Secret ? Keypair.fromSecret(s.demoSigner2Secret) : Keypair.random();

  fs.writeFileSync(
    secretsPath,
    JSON.stringify(
      {
        funderSecret: funder.secret(),
        guardianSecret: guardian.secret(),
        anonClaimerSecret: anonClaimer.secret(),
        attackerDestSecret: attackerDest.secret(),
        demoSigner0Secret: demoS0.secret(),
        demoSigner1Secret: demoS1.secret(),
        demoSigner2Secret: demoS2.secret(),
      },
      null,
      2
    )
  );

  console.log("🔑 Funding Testnet Funder, Guardian, AnonClaimer & AttackerDest via Friendbot...");
  await Promise.all([
    friendbot(funder.publicKey()),
    friendbot(guardian.publicKey()),
    friendbot(anonClaimer.publicKey()),
    friendbot(attackerDest.publicKey()),
  ]);

  const saltHex = "44" + Date.now().toString(16).padStart(62, "0");
  const wasmRel = "target/wasm32v1-none/release/judas_vault.wasm";
  const judasId = deployWasmViaCli(wasmRel, funder.secret(), "JudasVault (Anti-Collusion + BN254 Stealth)", saltHex);
  const wasmSize = fs.statSync(path.join(ROOT, wasmRel)).size;

  const pksSc = vecSc([bytes(demoS0.rawPublicKey()), bytes(demoS1.rawPublicKey()), bytes(demoS2.rawPublicKey())]);
  const txs = [];

  // 1. Committee #1: Live Genesis Bribe Conspiracy Betrayal + Anonymous BN254 Stealth Claim!
  const c1 = await invoke(
    judasId,
    "create_committee",
    [
      addr(funder.publicKey()),
      addr(XLM_SAC),
      str("Committee #1 · 2-of-3 Bridge Cartel Betrayal Proof"),
      addr(guardian.publicKey()),
      pksSc,
      u32(2),
      i128(100_000_000), // 10 XLM bond per signer (30 XLM bonded)
      i128(300_000_000), // 30 XLM treasury protected
      u32(8000), // 80% anonymous whistleblower bounty
    ],
    funder,
    "Create Committee #1 (2-of-3 Bridge · 30 XLM Bonds + 30 XLM Treasury)"
  );
  txs.push(c1.record);

  const bribeMsg1 = await simRead(
    judasId,
    "preview_bribe_payload",
    [u64(1), u64(7), addr(attackerDest.publicKey()), i128(300_000_000)],
    funder.publicKey()
  );
  const secret1 = crypto.createHash("sha256").update("Judas:Genesis:Whistleblower:Secret:1").digest();
  const commit1 = await simRead(
    judasId,
    "compute_stealth_commitment",
    [bytes(secret1), addr(anonClaimer.publicKey())],
    funder.publicKey()
  );
  const ev1 = vecSc([
    sigStruct(0, demoS0.sign(Buffer.from(bribeMsg1))),
    sigStruct(1, demoS1.sign(Buffer.from(bribeMsg1))),
  ]);

  const bet1 = await invoke(
    judasId,
    "betray_collusion",
    [u64(1), u64(7), addr(attackerDest.publicKey()), i128(300_000_000), ev1, bytes(commit1)],
    funder,
    "Judas Betrayal on Committee #1: Freeze 30 XLM Treasury, Slash 20 XLM Cartel Bonds, Lock 16 XLM in BN254 Stealth Commitment"
  );
  txs.push(bet1.record);

  const claim1 = await invoke(
    judasId,
    "claim_anonymous_bounty",
    [u64(1), bytes(secret1), addr(anonClaimer.publicKey())],
    anonClaimer,
    "Anonymous Whistleblower claims 16.00 XLM from zero-history wallet via native Protocol 25 BN254 G1 MSM!"
  );
  txs.push(claim1.record);

  // 2. Committee #2: Live Double-Sign Equivocation Slash Proof!
  const c2 = await invoke(
    judasId,
    "create_committee",
    [
      addr(funder.publicKey()),
      addr(XLM_SAC),
      str("Committee #2 · Oracle Equivocation Slash Proof"),
      addr(guardian.publicKey()),
      pksSc,
      u32(2),
      i128(50_000_000), // 5 XLM bond per signer
      i128(150_000_000), // 15 XLM treasury
      u32(8000),
    ],
    funder,
    "Create Committee #2 (2-of-3 Oracle · 15 XLM Bonds + 15 XLM Treasury)"
  );
  txs.push(c2.record);

  const hashA = crypto.createHash("sha256").update("XLM_USD_PRICE_0.25").digest();
  const hashB = crypto.createHash("sha256").update("XLM_USD_PRICE_9.99_MANIPULATED").digest();
  const voteA = await simRead(judasId, "preview_epoch_vote", [u64(2), u64(42), bytes(hashA)], funder.publicKey());
  const voteB = await simRead(judasId, "preview_epoch_vote", [u64(2), u64(42), bytes(hashB)], funder.publicKey());
  const secret2 = crypto.createHash("sha256").update("Judas:Equivocation:Secret:2").digest();
  const commit2 = await simRead(
    judasId,
    "compute_stealth_commitment",
    [bytes(secret2), addr(anonClaimer.publicKey())],
    funder.publicKey()
  );
  const eq2 = await invoke(
    judasId,
    "betray_equivocation",
    [
      u64(2),
      u64(42),
      u32(2),
      bytes(hashA),
      bytes(demoS2.sign(Buffer.from(voteA))),
      bytes(hashB),
      bytes(demoS2.sign(Buffer.from(voteB))),
      bytes(commit2),
    ],
    funder,
    "Equivocation Slash on Committee #2: Signer #2 double-signed Oracle Epoch #42 -> 5 XLM Slashed (4 XLM Stealth Bounty)"
  );
  txs.push(eq2.record);

  // 3. Committee #3: Active Live Judge Interactive Bribe & Betrayal Arena!
  const c3 = await invoke(
    judasId,
    "create_committee",
    [
      addr(funder.publicKey()),
      addr(XLM_SAC),
      str("Committee #3 · Live Judge Interactive Bribe Arena"),
      addr(guardian.publicKey()),
      pksSc,
      u32(2),
      i128(50_000_000),
      i128(150_000_000),
      u32(8000),
    ],
    funder,
    "Create Committee #3 (Active Live Judge Interactive Bribe/Betrayal Arena)"
  );
  txs.push(c3.record);

  const sol = await simRead(judasId, "audit_solvency", [addr(XLM_SAC)], funder.publicKey());
  const st = await simRead(judasId, "get_stats", [], funder.publicKey());

  const dep = {
    version: "1.0.0",
    deployedAt: new Date().toISOString(),
    network: "Stellar Protocol 30 Testnet",
    rpcUrl: RPC_URL,
    mainnetHorizonUrl: "https://horizon.stellar.org",
    xlmSacAddress: XLM_SAC,
    funderAddress: funder.publicKey(),
    guardianAddress: guardian.publicKey(),
    anonClaimerAddress: anonClaimer.publicKey(),
    attackerDestAddress: attackerDest.publicKey(),
    publicDemoCommitteeSigners: [
      { index: 0, publicKey: demoS0.publicKey(), secretKey: demoS0.secret() },
      { index: 1, publicKey: demoS1.publicKey(), secretKey: demoS1.secret() },
      { index: 2, publicKey: demoS2.publicKey(), secretKey: demoS2.secret() },
    ],
    contract: {
      contractId: judasId,
      wasmSizeBytes: wasmSize,
      explorerUrl: `https://stellar.expert/explorer/testnet/contract/${judasId}`,
    },
    solvencySnapshot: {
      liveBalanceStroops: String(sol.live_balance),
      totalAccountedStroops: String(sol.total_accounted),
      unattributedSurplusStroops: String(sol.unattributed_surplus),
      isSolvent: Boolean(sol.is_solvent),
      ledgerSequence: Number(sol.ledger_sequence),
    },
    statsSnapshot: {
      committeeCount: Number(st.committee_count),
      betrayalCount: Number(st.betrayal_count),
      claimedBountyCount: Number(st.claimed_bounty_count),
      totalSlashedStroops: String(st.total_slashed_stroops),
      totalWhistleblowerPaidStroops: String(st.total_bounties_paid),
      totalTreasuryProtectedStroops: String(st.total_treasury_protected),
    },
    transactions: txs,
  };

  fs.mkdirSync(path.join(ROOT, "deployments"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "deployments", "testnet.json"), JSON.stringify(dep, null, 2));
  console.log("\n🗡️ JUDAS LIVE TESTNET DEPLOYMENT COMPLETE!");
  console.log("   JudasVault:", judasId, `(${wasmSize} B)`);
  console.log("   Solvency  :", dep.solvencySnapshot);
}

main().catch((e) => {
  console.error("❌ JUDAS DEPLOY FAILED:", e);
  process.exit(1);
});
