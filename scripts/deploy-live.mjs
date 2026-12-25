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

function deployWasmViaCli(wasmRelPath, secretKey, label, saltHex, ctorArgs = []) {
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
  if (ctorArgs.length > 0) args.push("--", ...ctorArgs);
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
  const tx = new TransactionBuilder(acc, { fee: "1500000", networkPassphrase: Networks.TESTNET })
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
  for (let i = 0; i < 35 && getRes.status === "NOT_FOUND"; i++) {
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

  const saltBase = Date.now().toString(16).padStart(64, "0");
  const vaultWasmRel = "target/wasm32v1-none/release/judas_vault.wasm";
  const acctWasmRel = "target/wasm32v1-none/release/judas_account.wasm";
  const judasId = deployWasmViaCli(
    vaultWasmRel,
    funder.secret(),
    "JudasVault v2.0 (SEP-40 Oracle Equivocation + BN254 Stealth)",
    "44" + saltBase.slice(2)
  );
  const vaultSize = fs.statSync(path.join(ROOT, vaultWasmRel)).size;

  const pk0Hex = Buffer.from(demoS0.rawPublicKey()).toString("hex");
  const pk1Hex = Buffer.from(demoS1.rawPublicKey()).toString("hex");
  const pk2Hex = Buffer.from(demoS2.rawPublicKey()).toString("hex");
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
      i128(100_000_000),
      i128(300_000_000),
      u32(8000),
    ],
    funder,
    "Create Committee #1 (2-of-3 Bridge · 30 XLM Bonds + 30 XLM Treasury)"
  );
  txs.push(c1.record);

  const bribeMsg1 = await simRead(judasId, "preview_bribe_payload", [u64(1), u64(7), addr(attackerDest.publicKey()), i128(300_000_000)], funder.publicKey());
  const secret1 = crypto.createHash("sha256").update("Judas:v2:Genesis:Secret:1").digest();
  const commit1 = await simRead(judasId, "compute_stealth_commitment", [bytes(secret1), addr(anonClaimer.publicKey())], funder.publicKey());
  const ev1 = vecSc([
    sigStruct(0, demoS0.sign(Buffer.from(bribeMsg1))),
    sigStruct(1, demoS1.sign(Buffer.from(bribeMsg1))),
  ]);

  const bet1 = await invoke(
    judasId,
    "betray_collusion",
    [u64(1), u64(7), addr(attackerDest.publicKey()), i128(300_000_000), ev1, bytes(commit1)],
    funder,
    "Committee #1 · Cartel Betrayal: Freeze 30 XLM Treasury, Slash 20 XLM Bonds, Lock 16 XLM Stealth"
  );
  txs.push(bet1.record);

  const claim1 = await invoke(
    judasId,
    "claim_anonymous_bounty",
    [u64(1), bytes(secret1), addr(anonClaimer.publicKey())],
    anonClaimer,
    "Committee #1 · Anonymous Whistleblower claims 16.00 XLM via Native BN254 G1 MSM!"
  );
  txs.push(claim1.record);

  // 2. Committee #2: v2.0 LIVE SEP-40 ORACLE PRICE EQUIVOCATION SLASH + JudasMultisigAccount ATOMIC FREEZE!
  const c2 = await invoke(
    judasId,
    "create_committee",
    [
      addr(funder.publicKey()),
      addr(XLM_SAC),
      str("Committee #2 · SEP-40 Reflector Oracle Equivocation Guard"),
      addr(guardian.publicKey()),
      pksSc,
      u32(2),
      i128(80_000_000), // 8 XLM bond per signer
      i128(200_000_000), // 20 XLM protected Blend/Oracle treasury
      u32(8000),
    ],
    funder,
    "v2.0 · Create Committee #2 (SEP-40 Oracle Guard · 24 XLM Bonds + 20 XLM Treasury)"
  );
  txs.push(c2.record);

  // Deploy native CustomAccountInterface JudasMultisigAccount bound to Committee #2!
  const judasAcctId = deployWasmViaCli(
    acctWasmRel,
    funder.secret(),
    "JudasMultisigAccount v2.0 (CustomAccountInterface Atomic Betrayal Freeze)",
    "55" + saltBase.slice(2),
    [
      "--judas_vault",
      judasId,
      "--committee_id",
      "2",
      "--threshold_m",
      "2",
      "--signer_pks",
      JSON.stringify([pk0Hex, pk1Hex, pk2Hex]),
    ]
  );
  const acctSize = fs.statSync(path.join(ROOT, acctWasmRel)).size;

  const frozenBefore = await simRead(judasAcctId, "check_live_freeze", [], funder.publicKey());
  console.log("🔐 JudasMultisigAccount (__check_auth) freeze status BEFORE SEP-40 betrayal:", frozenBefore);

  // Signer #2 signs TWO conflicting SEP-40 prices for BLND/USDC at the exact same timestamp!
  const ts = 1_766_600_777n;
  const priceA = 1_400_000n; // $0.14 honest price
  const priceB = 140_000_000n; // $14.00 manipulated Blend/YieldBlox attack price
  const sepMsgA = await simRead(judasId, "preview_sep40_oracle_price", [u64(2), str("BLND/USDC"), u64(ts), i128(priceA)], funder.publicKey());
  const sepMsgB = await simRead(judasId, "preview_sep40_oracle_price", [u64(2), str("BLND/USDC"), u64(ts), i128(priceB)], funder.publicKey());
  const secret2 = crypto.createHash("sha256").update("Judas:v2:SEP40:Oracle:Secret:2").digest();
  const commit2 = await simRead(judasId, "compute_stealth_commitment", [bytes(secret2), addr(anonClaimer.publicKey())], funder.publicKey());

  const sepSlash = await invoke(
    judasId,
    "betray_oracle_price_equivocation",
    [
      u64(2),
      u32(2),
      str("BLND/USDC"),
      u64(ts),
      i128(priceA),
      bytes(demoS2.sign(Buffer.from(sepMsgA))),
      i128(priceB),
      bytes(demoS2.sign(Buffer.from(sepMsgB))),
      bytes(commit2),
    ],
    funder,
    "v2.0 · LIVE SEP-40 Oracle Price Equivocation Slash (BLND/USDC $0.14 vs $14.00) -> 8 XLM Slashed + Atomic Multisig Freeze!"
  );
  txs.push(sepSlash.record);

  const frozenAfter = await simRead(judasAcctId, "check_live_freeze", [], funder.publicKey());
  console.log("❄️  JudasMultisigAccount (__check_auth) freeze status AFTER SEP-40 betrayal:", frozenAfter);
  if (frozenAfter !== true) throw new Error("Expected JudasMultisigAccount to be frozen atomically!");

  const claim2 = await invoke(
    judasId,
    "claim_anonymous_bounty",
    [u64(2), bytes(secret2), addr(anonClaimer.publicKey())],
    anonClaimer,
    "v2.0 · Anonymous Oracle Whistleblower claims 6.40 XLM via Native BN254 G1 Pedersen Opening!"
  );
  txs.push(claim2.record);

  // 3. Committee #3: v3.0 LIVE YIELDBLOX SINGLE-PRICE OUTLIER SLASH + BN254-G1 SCHNORR RELAYED ZERO-TRACE CLAIM!
  const c3 = await invoke(
    judasId,
    "create_committee",
    [
      addr(funder.publicKey()),
      addr(XLM_SAC),
      str("Committee #3 · v3.0 YieldBlox EWMA & Schnorr Stealth"),
      addr(guardian.publicKey()),
      pksSc,
      u32(2),
      i128(100_000_000), // 10 XLM bond per signer
      i128(250_000_000), // 25 XLM protected lending pool treasury
      u32(8000),
    ],
    funder,
    "v3.0 · Create Committee #3 (YieldBlox EWMA Guard · 30 XLM Bonds + 25 XLM Treasury)"
  );
  txs.push(c3.record);

  const cfgGuard = await invoke(
    judasId,
    "configure_oracle_guard",
    [addr(guardian.publicKey()), u64(3), str("BLND/USDC"), i128(1_000_000), u32(1500)],
    guardian,
    "v3.0 · Configure BLND/USDC EWMA Oracle Circuit-Breaker ($0.10 anchor, ±15% max deviation)"
  );
  txs.push(cfgGuard.record);

  // Legitimate 2-of-3 honest EWMA update ($0.108 = +8% within 15%)
  const tsHonest = BigInt(Math.floor(Date.now() / 1000)) + 10n;
  const honestMsg = await simRead(judasId, "preview_sep40_oracle_price", [u64(3), str("BLND/USDC"), u64(tsHonest), i128(1_080_000)], funder.publicKey());
  const honestQuorum = vecSc([
    sigStruct(0, demoS0.sign(Buffer.from(honestMsg))),
    sigStruct(1, demoS1.sign(Buffer.from(honestMsg))),
  ]);
  const honestUpdate = await invoke(
    judasId,
    "submit_honest_oracle_price",
    [u64(3), str("BLND/USDC"), u64(tsHonest), i128(1_080_000), honestQuorum],
    funder,
    "v3.0 · Honest 2-of-3 SEP-40 EWMA Update (BLND/USDC -> $0.108, EWMA anchor $0.102)"
  );
  txs.push(honestUpdate.record);

  // Compromised signer #2 signs ONE SINGLE 100x manipulated price ($10.00) — NO equivocation!
  const BN254_R = 0x30644e72e131a029b85045b68181585d2833e84879b9709143e1f593f0000001n;
  const s3Raw = crypto.createHash("sha256").update("Judas:v3:Schnorr:Secret:3").digest();
  s3Raw[0] &= 0x1f;
  const k3Raw = crypto.createHash("sha256").update("Judas:v3:Schnorr:Nonce:3").digest();
  k3Raw[0] &= 0x1f;
  const stealthPk3 = await simRead(judasId, "compute_schnorr_stealth_pk", [bytes(s3Raw)], funder.publicKey());
  const nonceR3 = await simRead(judasId, "compute_schnorr_stealth_pk", [bytes(k3Raw)], funder.publicKey());

  const tsAttack = tsHonest + 5n;
  const attackMsg = await simRead(judasId, "preview_sep40_oracle_price", [u64(3), str("BLND/USDC"), u64(tsAttack), i128(100_000_000)], funder.publicKey());
  const outlierSlash = await invoke(
    judasId,
    "betray_oracle_outlier",
    [
      u64(3),
      u32(2),
      str("BLND/USDC"),
      u64(tsAttack),
      i128(100_000_000),
      bytes(demoS2.sign(Buffer.from(attackMsg))),
      bytes(stealthPk3),
    ],
    funder,
    "v3.0 · LIVE YieldBlox Single-Price Outlier Slash (BLND/USDC $10.00 = 98x EWMA) -> 10 XLM Slashed + Circuit-Breaker Tripped!"
  );
  txs.push(outlierSlash.record);

  // Relayer-sponsored Zero-Trace BN254-G1 Schnorr Claim: funder acts as public relayer (0.2 XLM fee), anonClaimer gets 7.8 XLM with ZERO secret revealed on-chain!
  const relayerFee3 = 2_000_000n;
  const eBytes3 = await simRead(
    judasId,
    "preview_schnorr_challenge",
    [u64(3), addr(anonClaimer.publicKey()), addr(funder.publicKey()), i128(relayerFee3), bytes(stealthPk3), bytes(nonceR3)],
    funder.publicKey()
  );
  const s3Big = BigInt("0x" + s3Raw.toString("hex"));
  const k3Big = BigInt("0x" + k3Raw.toString("hex"));
  const e3Big = BigInt("0x" + Buffer.from(eBytes3).toString("hex"));
  const z3Big = (k3Big + ((e3Big * s3Big) % BN254_R)) % BN254_R;
  const z3Buf = Buffer.from(z3Big.toString(16).padStart(64, "0"), "hex");

  const schnorrClaim = await invoke(
    judasId,
    "claim_bounty_schnorr_relayed",
    [u64(3), addr(anonClaimer.publicKey()), addr(funder.publicKey()), i128(relayerFee3), bytes(nonceR3), bytes(z3Buf)],
    funder,
    "v3.0 · Front-Run-Proof Relayer-Sponsored BN254-G1 Schnorr Claim (7.80 XLM Recipient + 0.20 XLM Relayer, 0 Secret On-Chain!)"
  );
  txs.push(schnorrClaim.record);

  // 4. Committee #4: Active Live Judge Interactive Bribe & SEP-40 Arena!
  const c4 = await invoke(
    judasId,
    "create_committee",
    [
      addr(funder.publicKey()),
      addr(XLM_SAC),
      str("Committee #4 · Live Judge Interactive Bribe & Oracle Arena"),
      addr(guardian.publicKey()),
      pksSc,
      u32(2),
      i128(50_000_000),
      i128(150_000_000),
      u32(8000),
    ],
    funder,
    "Create Committee #4 (Active Live Judge Interactive Bribe & SEP-40 Arena)"
  );
  txs.push(c4.record);

  const instab = await simRead(judasId, "compute_bribe_instability", [u64(4), i128(60_000_000)], funder.publicKey());
  const sol = await simRead(judasId, "audit_solvency", [addr(XLM_SAC)], funder.publicKey());
  const st = await simRead(judasId, "get_stats", [], funder.publicKey());

  const dep = {
    version: "3.0.0",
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
      wasmSizeBytes: vaultSize,
      explorerUrl: `https://stellar.expert/explorer/testnet/contract/${judasId}`,
    },
    multisigAccount: {
      contractId: judasAcctId,
      wasmSizeBytes: acctSize,
      linkedCommitteeId: 2,
      frozenBeforeBetrayal: Boolean(frozenBefore),
      frozenAfterBetrayal: Boolean(frozenAfter),
      explorerUrl: `https://stellar.expert/explorer/testnet/contract/${judasAcctId}`,
    },
    bribeInstabilitySample: {
      committeeId: Number(instab.committee_id),
      whistleblowerPayoffStroops: String(instab.whistleblower_payoff),
      bribePerSignerStroops: String(instab.bribe_per_signer),
      defectionDominates: Boolean(instab.defection_dominates),
      leverageBps: Number(instab.leverage_bps),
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
      oracleSlashesCount: Number(st.oracle_slashes_count),
      outlierSlashesCount: Number(st.outlier_slashes_count ?? 0),
      claimedBountyCount: Number(st.claimed_bounty_count),
      schnorrClaimsCount: Number(st.schnorr_claims_count ?? 0),
      totalSlashedStroops: String(st.total_slashed_stroops),
      totalWhistleblowerPaidStroops: String(st.total_bounties_paid),
      totalTreasuryProtectedStroops: String(st.total_treasury_protected),
    },
    transactions: txs,
  };

  fs.mkdirSync(path.join(ROOT, "deployments"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "deployments", "testnet.json"), JSON.stringify(dep, null, 2));
  console.log("\n🗡️ JUDAS v3.0 LIVE TESTNET DEPLOYMENT COMPLETE!");
  console.log("   JudasVault          :", judasId, `(${vaultSize} B)`);
  console.log("   JudasMultisigAccount:", judasAcctId, `(${acctSize} B · __check_auth)`);
  console.log("   Stats               :", dep.statsSnapshot);
  console.log("   Solvency            :", dep.solvencySnapshot);
}

main().catch((e) => {
  console.error("❌ JUDAS v2.0 DEPLOY FAILED:", e);
  process.exit(1);
});
