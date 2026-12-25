import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  Address,
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  xdr,
  rpc,
} from "@stellar/stellar-sdk";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const RPC_URL = "https://soroban-testnet.stellar.org";
const XLM_SAC = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const server = new rpc.Server(RPC_URL);

// BN254 curve parameters (y^2 = x^3 + 3 mod p, order r)
const P = 0x30644e72e131a029b85045b68181585d97816a916871ca8d3c208c16d87cfd47n;
const R = 0x30644e72e131a029b85045b68181585d2833e84879b9709143e1f593f0000001n;
const G1 = [1n, 2n];
const H_NUMS = [
  0x2e7ecd930892feed62964998de9fe63912d5f07aee8972480a1d100ac503b9f1n,
  0x0409cec08657d928683ba75a351466db267eff78b2239ca7cc082d1ee7051216n,
];

const mod = (a, m) => ((a % m) + m) % m;
function modInv(a, m) {
  let t = 0n, newT = 1n, r = m, newR = mod(a, m);
  while (newR !== 0n) {
    const q = r / newR;
    [t, newT] = [newT, t - q * newT];
    [r, newR] = [newR, r - q * newR];
  }
  return mod(t, m);
}
function g1Add(a, b) {
  if (!a) return b;
  if (!b) return a;
  const [x1, y1] = a, [x2, y2] = b;
  if (x1 === x2) {
    if (mod(y1 + y2, P) === 0n) return null;
    const lam = mod(3n * x1 * x1 * modInv(2n * y1, P), P);
    const x3 = mod(lam * lam - 2n * x1, P);
    return [x3, mod(lam * (x1 - x3) - y1, P)];
  }
  const lam = mod((y2 - y1) * modInv(x2 - x1, P), P);
  const x3 = mod(lam * lam - x1 - x2, P);
  return [x3, mod(lam * (x1 - x3) - y1, P)];
}
function g1Mul(pt, k) {
  let res = null, cur = pt, e = mod(k, R);
  while (e > 0n) {
    if (e & 1n) res = g1Add(res, cur);
    cur = g1Add(cur, cur);
    e >>= 1n;
  }
  return res;
}
const to32 = (v) => Buffer.from(mod(v, R).toString(16).padStart(64, "0"), "hex");
const ptTo64 = ([x, y]) => Buffer.concat([Buffer.from(x.toString(16).padStart(64, "0"), "hex"), Buffer.from(y.toString(16).padStart(64, "0"), "hex")]);
const sha256 = (b) => crypto.createHash("sha256").update(b).digest();

function hashToFr(buf) {
  const h = Buffer.from(sha256(buf));
  h[0] &= 0x1f;
  let v = BigInt("0x" + h.toString("hex"));
  return v === 0n ? 1n : v;
}
function hashPkToG1(pk64) {
  const hFr = hashToFr(Buffer.concat([Buffer.from("JUDAS:V5:LSAG:HP:"), pk64]));
  return g1Mul(H_NUMS, hFr);
}
function lsagChallenge(ringHash, keyImage64, msgBuf, lPt, rPt) {
  return hashToFr(Buffer.concat([Buffer.from("JUDAS:V51:LSAG:CHAL:"), ringHash, keyImage64, msgBuf, ptTo64(lPt), ptTo64(rPt)]));
}

function signLsagRing(ringPts, signerIdx, signerSk, msgBuf) {
  const n = ringPts.length;
  const ringPks64 = ringPts.map(ptTo64);
  const ringHash = sha256(Buffer.concat([Buffer.from("JUDAS:V5:LSAG:RING:"), ...ringPks64]));
  const hpSigner = hashPkToG1(ringPks64[signerIdx]);
  const keyImage = g1Mul(hpSigner, signerSk);
  const keyImage64 = ptTo64(keyImage);

  const alpha = hashToFr(crypto.randomBytes(32));
  const lPi = g1Mul(G1, alpha);
  const rPi = g1Mul(hpSigner, alpha);

  const c = new Array(n);
  const s = new Array(n);
  let cur = (signerIdx + 1) % n;
  c[cur] = lsagChallenge(ringHash, keyImage64, msgBuf, lPi, rPi);

  while (cur !== signerIdx) {
    s[cur] = hashToFr(crypto.randomBytes(32));
    const hpCur = hashPkToG1(ringPks64[cur]);
    const lI = g1Add(g1Mul(G1, s[cur]), g1Mul(ringPts[cur], c[cur]));
    const rI = g1Add(g1Mul(hpCur, s[cur]), g1Mul(keyImage, c[cur]));
    const nxt = (cur + 1) % n;
    c[nxt] = lsagChallenge(ringHash, keyImage64, msgBuf, lI, rI);
    cur = nxt;
  }
  s[signerIdx] = mod(alpha - mod(c[signerIdx] * signerSk, R), R);
  return { c0: to32(c[0]), sBufs: s.map(to32), keyImage64 };
}

async function retry(fn, label) {
  for (let i = 1; i <= 5; i++) {
    try { return await fn(); } catch (e) {
      if (i === 5) throw e;
      await new Promise((r) => setTimeout(r, i * 2500));
    }
  }
}
async function fundKp() {
  const kp = Keypair.random();
  const r = await fetch(`https://friendbot.stellar.org?addr=${kp.publicKey()}`);
  if (!r.ok) throw new Error(`Friendbot ${r.status}`);
  await new Promise((res) => setTimeout(res, 2000));
  return kp;
}
async function sendTx(kp, op, label) {
  return retry(async () => {
    const acc = await server.getAccount(kp.publicKey());
    const built = new TransactionBuilder(acc, { fee: "5000000", networkPassphrase: Networks.TESTNET })
      .addOperation(op).setTimeout(120).build();
    const sim = await server.simulateTransaction(built);
    if (rpc.Api.isSimulationError(sim)) throw new Error(`${label} sim error: ${sim.error}`);
    const prep = await server.prepareTransaction(built);
    prep.sign(kp);
    const sent = await server.sendTransaction(prep);
    if (sent.status === "ERROR") throw new Error(`${label} send ERROR`);
    for (let i = 0; i < 45; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const res = await server.getTransaction(sent.hash);
      if (res.status === "SUCCESS") {
        console.log(`OK [${label}] TX=${sent.hash} ledger=${res.ledger} minResourceFee=${sim.minResourceFee}`);
        return { hash: sent.hash, ledger: res.ledger, minResourceFee: sim.minResourceFee, retval: res.returnValue ? scValToNative(res.returnValue) : null, raw: res };
      }
      if (res.status === "FAILED") throw new Error(`${label} FAILED`);
    }
    throw new Error(`${label} timeout`);
  }, label);
}
async function simRead(kp, cid, method, args = []) {
  const acc = await server.getAccount(kp.publicKey());
  const tx = new TransactionBuilder(acc, { fee: "100000", networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(cid).call(method, ...args)).setTimeout(30).build();
  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) throw new Error(`${method}: ${"error" in sim ? sim.error : "err"}`);
  return scValToNative(sim.result.retval);
}

async function main() {
  const wasmPath = path.join(ROOT, "target/wasm32v1-none/release/judas_ring.optimized.wasm");
  const wasm = fs.readFileSync(wasmPath);
  const [funder, guardian, darkDaoDest, anonWhistleblower, relayer] = await Promise.all([fundKp(), fundKp(), fundKp(), fundKp(), fundKp()]);

  await sendTx(funder, Operation.uploadContractWasm({ wasm }), "upload-judas-ring");
  const wasmHash = sha256(wasm);
  const dep = await sendTx(
    funder,
    Operation.createCustomContract({ address: Address.fromString(funder.publicKey()), wasmHash, salt: crypto.randomBytes(32), constructorArgs: [] }),
    "deploy-judas-ring"
  );
  const cid = Address.fromScVal(dep.raw.returnValue).toString();
  console.log("JudasLsagRing ID:", cid);

  const sks = [111111n, 222222n, 333333n, 444444n, 555555n];
  const ringPts = sks.map((s) => g1Mul(G1, s));
  const ringScVal = xdr.ScVal.scvVec(ringPts.map((pt) => xdr.ScVal.scvBytes(ptTo64(pt))));

  const commTx = await sendTx(
    funder,
    new Contract(cid).call(
      "create_ring_committee",
      Address.fromString(funder.publicKey()).toScVal(),
      Address.fromString(guardian.publicKey()).toScVal(),
      Address.fromString(XLM_SAC).toScVal(),
      nativeToScVal("5-of-5 Dark-DAO Ring Bridge", { type: "string" }),
      ringScVal,
      nativeToScVal(100_000_000n, { type: "i128" }),
      nativeToScVal(50_000_000n, { type: "i128" }),
      nativeToScVal(20, { type: "u32" })
    ),
    "create-ring-committee-1"
  );
  const commId = Number(commTx.retval);

  const propTx = await sendTx(
    funder,
    new Contract(cid).call(
      "propose_quarantined_spend",
      nativeToScVal(BigInt(commId), { type: "u64" }),
      Address.fromString(funder.publicKey()).toScVal(),
      Address.fromString(darkDaoDest.publicKey()).toScVal(),
      nativeToScVal(80_000_000n, { type: "i128" })
    ),
    "propose-dark-dao-drain"
  );
  const propId = Number(propTx.retval);

  const relayerFee = 2_000_000n;
  const vetoMsg = await simRead(relayer, cid, "preview_veto_msg", [
    nativeToScVal(BigInt(propId), { type: "u64" }),
    Address.fromString(anonWhistleblower.publicKey()).toScVal(),
    Address.fromString(relayer.publicKey()).toScVal(),
    nativeToScVal(relayerFee, { type: "i128" }),
  ]);
  // Insider #3 (index 2) secretly signs 1-of-5 BN254-G1 LSAG Ring Veto; Relayer submits!
  const { c0, sBufs, keyImage64 } = signLsagRing(ringPts, 2, sks[2], Buffer.from(vetoMsg));
  const vetoTx = await sendTx(
    relayer,
    new Contract(cid).call(
      "betray_dark_dao_lsag_ring",
      nativeToScVal(BigInt(propId), { type: "u64" }),
      Address.fromString(anonWhistleblower.publicKey()).toScVal(),
      Address.fromString(relayer.publicKey()).toScVal(),
      nativeToScVal(relayerFee, { type: "i128" }),
      xdr.ScVal.scvBytes(c0),
      xdr.ScVal.scvVec(sBufs.map((b) => xdr.ScVal.scvBytes(b))),
      xdr.ScVal.scvBytes(keyImage64)
    ),
    "betray-dark-dao-lsag-1-of-5-ring"
  );

  const stats = await simRead(relayer, cid, "get_stats");
  const sol = await simRead(relayer, cid, "audit_solvency", [Address.fromString(XLM_SAC).toScVal()]);
  console.log("LIVE STATS:", stats);
  console.log("SOLVENCY:", sol);
  if (!sol.is_solvent || sol.live_balance !== sol.total_accounted) throw new Error("Solvency drift!");

  const manifest = {
    version: "5.0.0",
    deployedAt: new Date().toISOString(),
    contractId: cid,
    wasmSizeBytes: wasm.length,
    ringSize: 5,
    keyImageHex: keyImage64.toString("hex"),
    txs: {
      deploy: { hash: dep.hash, ledger: dep.ledger },
      createCommittee: { hash: commTx.hash, ledger: commTx.ledger },
      proposeDarkDaoSpend: { hash: propTx.hash, ledger: propTx.ledger },
      lsagRingVetoAndSlash: { hash: vetoTx.hash, ledger: vetoTx.ledger, minResourceFee: vetoTx.minResourceFee },
    },
    stats: {
      committeeCount: Number(stats.committee_count),
      proposalCount: Number(stats.proposal_count),
      lsagVetoesExecuted: Number(stats.lsag_vetoes_executed),
      totalTreasurySavedStroops: String(stats.total_treasury_saved),
      totalCartelSlashedStroops: String(stats.total_cartel_slashed),
    },
    solvency: { live: String(sol.live_balance), accounted: String(sol.total_accounted), isSolvent: Boolean(sol.is_solvent) },
  };
  fs.mkdirSync(path.join(ROOT, "deployments"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "deployments/v5-lsag-ring.json"), JSON.stringify(manifest, null, 2));
  console.log("=== JUDAS v5.0 BN254-G1 LSAG RING LIVE ON TESTNET! ===");
}

main().catch((e) => { console.error("FAILED:", e); process.exit(1); });
