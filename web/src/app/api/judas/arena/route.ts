import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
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
export const maxDuration = 60;

const server = new rpc.Server(DEPLOYMENT.rpcUrl);
const u32 = (n: number) => nativeToScVal(Number(n), { type: "u32" });
const u64 = (n: number | bigint) => nativeToScVal(BigInt(n), { type: "u64" });
const i128 = (n: number | bigint) => nativeToScVal(BigInt(n), { type: "i128" });
const str = (s: string) => nativeToScVal(s, { type: "string" });
const addr = (a: string) => Address.fromString(a).toScVal();
const bytes = (buf: Uint8Array | Buffer) => nativeToScVal(Buffer.from(buf), { type: "bytes" });
const vecSc = (items: xdr.ScVal[]) => xdr.ScVal.scvVec(items);
const sigStruct = (idx: number, sigBuf: Buffer | Uint8Array) =>
  xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("signature"), val: xdr.ScVal.scvBytes(Buffer.from(sigBuf)) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("signer_index"), val: xdr.ScVal.scvU32(Number(idx)) }),
  ]);

function loadSecrets(): { funderSecret: string | null; anonClaimerSecret: string | null } {
  let funderSecret = process.env.JUDAS_FUNDER_SECRET?.trim() || null;
  let anonClaimerSecret = process.env.JUDAS_ANON_SECRET?.trim() || null;
  if (!funderSecret || !anonClaimerSecret) {
    try {
      const p = path.resolve(process.cwd(), "..", ".secrets.local.json");
      if (fs.existsSync(p)) {
        const j = JSON.parse(fs.readFileSync(p, "utf8"));
        funderSecret = funderSecret || j.funderSecret?.trim() || null;
        anonClaimerSecret = anonClaimerSecret || j.anonClaimerSecret?.trim() || null;
      }
    } catch {
      // ignore serverless
    }
  }
  return { funderSecret, anonClaimerSecret };
}

async function simRead(contractId: string, method: string, args: xdr.ScVal[], sourcePub: string) {
  const acc = await server.getAccount(sourcePub);
  const tx = new TransactionBuilder(acc, { fee: "10000", networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) {
    throw new Error(`${method} failed: ${"error" in sim ? sim.error : "unknown"}`);
  }
  return scValToNative(sim.result.retval);
}

async function invokeTx(contractId: string, method: string, args: xdr.ScVal[], signer: Keypair) {
  const acc = await server.getAccount(signer.publicKey());
  const tx = new TransactionBuilder(acc, { fee: "1000000", networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(60)
    .build();
  const prep = await server.prepareTransaction(tx);
  prep.sign(signer);
  const sent = await server.sendTransaction(prep);
  if (sent.status === "ERROR") throw new Error(`sendTransaction ERROR: ${JSON.stringify(sent.errorResult)}`);
  let got = await server.getTransaction(sent.hash);
  for (let i = 0; i < 24 && got.status === "NOT_FOUND"; i++) {
    await new Promise((r) => setTimeout(r, 1200));
    got = await server.getTransaction(sent.hash);
  }
  if (got.status !== "SUCCESS") throw new Error(`TX ${sent.hash} status=${got.status}`);
  return {
    txHash: sent.hash,
    ledger: got.ledger,
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${sent.hash}`,
    retval: got.returnValue ? scValToNative(got.returnValue) : null,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body.action || "");
    const { funderSecret, anonClaimerSecret } = loadSecrets();
    if (!funderSecret || !anonClaimerSecret) {
      return NextResponse.json({ error: "Judas Testnet relayer secrets not configured" }, { status: 503 });
    }

    const funder = Keypair.fromSecret(funderSecret);
    const anonClaimer = Keypair.fromSecret(anonClaimerSecret);
    const signers = DEPLOYMENT.publicDemoSigners.map((s) => Keypair.fromSecret(s.secretKey));
    const cid = DEPLOYMENT.contract.contractId;

    if (action === "spawn") {
      const pks = vecSc(signers.map((kp) => bytes(kp.rawPublicKey())));
      const res = await invokeTx(
        cid,
        "create_committee",
        [
          addr(funder.publicKey()),
          addr(DEPLOYMENT.xlmSacAddress),
          str("Live Judge Bribe Arena (2-of-3 · 15 XLM Bonds)"),
          addr(DEPLOYMENT.guardianAddress),
          pks,
          u32(2),
          i128(50_000_000),  // 5 XLM bond per signer (15 XLM total)
          i128(150_000_000), // 15 XLM protected treasury
          u32(8000),         // 80% anonymous whistleblower bounty
        ],
        funder
      );
      return NextResponse.json({
        ok: true,
        action: "spawn",
        committeeId: Number(res.retval),
        txHash: res.txHash,
        ledger: res.ledger,
        explorerUrl: res.explorerUrl,
        summary: `Deployed Live 2-of-3 Committee #${Number(res.retval)} (15 XLM Slashable Bonds + 15 XLM Treasury)`,
      });
    }

    if (action === "betray") {
      const committeeId = Number(body.committeeId || 0);
      const colludingIndices: number[] = Array.isArray(body.colludingIndices)
        ? body.colludingIndices.map(Number).filter((i: number) => i >= 0 && i <= 2)
        : [0, 1];
      if (!committeeId || colludingIndices.length === 0) {
        return NextResponse.json({ error: "committeeId and colludingIndices required" }, { status: 400 });
      }
      const epoch = BigInt(Math.floor(Date.now() / 1000));
      const bribeMsg = await simRead(
        cid,
        "preview_bribe_payload",
        [u64(committeeId), u64(epoch), addr(DEPLOYMENT.attackerDestAddress), i128(150_000_000)],
        funder.publicKey()
      );
      const secretBuf = crypto.randomBytes(32);
      const commitment = await simRead(
        cid,
        "compute_stealth_commitment",
        [bytes(secretBuf), addr(anonClaimer.publicKey())],
        funder.publicKey()
      );
      const ev = vecSc(colludingIndices.map((idx) => sigStruct(idx, signers[idx].sign(Buffer.from(bribeMsg)))));
      const res = await invokeTx(
        cid,
        "betray_collusion",
        [u64(committeeId), u64(epoch), addr(DEPLOYMENT.attackerDestAddress), i128(150_000_000), ev, bytes(commitment)],
        funder
      );
      const b = res.retval;
      const slashedXlm = Number(b?.total_slashed_stroops || 0) / 1e7;
      const rewardXlm = Number(b?.whistleblower_reward || 0) / 1e7;
      const cHex = Buffer.from(commitment).toString("hex");
      return NextResponse.json({
        ok: true,
        action: "betray",
        committeeId,
        bountyId: Number(b?.id || 0),
        secretHex: secretBuf.toString("hex"),
        commitmentHex: cHex,
        bn254X: cHex.slice(0, 64),
        bn254Y: cHex.slice(64, 128),
        slashedXlm,
        rewardXlm,
        txHash: res.txHash,
        ledger: res.ledger,
        explorerUrl: res.explorerUrl,
        summary: `CARTEL BETRAYED on #${committeeId}! Treasury FROZEN, ${slashedXlm.toFixed(2)} XLM slashed, ${rewardXlm.toFixed(2)} XLM locked in BN254 G1 Stealth Commitment (Bounty #${Number(b?.id || 0)}).`,
      });
    }

    if (action === "equivocate") {
      const committeeId = Number(body.committeeId || 0);
      const signerIndex = Math.min(2, Math.max(0, Number(body.signerIndex ?? 2)));
      if (!committeeId) {
        return NextResponse.json({ error: "committeeId required" }, { status: 400 });
      }
      const epoch = BigInt(Math.floor(Date.now() / 1000));
      const hashA = crypto.createHash("sha256").update(`ORACLE_PRICE_0.25:${epoch}`).digest();
      const hashB = crypto.createHash("sha256").update(`ORACLE_PRICE_9.99_MANIPULATED:${epoch}`).digest();
      const voteA = await simRead(cid, "preview_epoch_vote", [u64(committeeId), u64(epoch), bytes(hashA)], funder.publicKey());
      const voteB = await simRead(cid, "preview_epoch_vote", [u64(committeeId), u64(epoch), bytes(hashB)], funder.publicKey());
      const secretBuf = crypto.randomBytes(32);
      const commitment = await simRead(
        cid,
        "compute_stealth_commitment",
        [bytes(secretBuf), addr(anonClaimer.publicKey())],
        funder.publicKey()
      );
      const res = await invokeTx(
        cid,
        "betray_equivocation",
        [
          u64(committeeId),
          u64(epoch),
          u32(signerIndex),
          bytes(hashA),
          bytes(signers[signerIndex].sign(Buffer.from(voteA))),
          bytes(hashB),
          bytes(signers[signerIndex].sign(Buffer.from(voteB))),
          bytes(commitment),
        ],
        funder
      );
      const b = res.retval;
      const slashedXlm = Number(b?.total_slashed_stroops || 0) / 1e7;
      const rewardXlm = Number(b?.whistleblower_reward || 0) / 1e7;
      const cHex = Buffer.from(commitment).toString("hex");
      return NextResponse.json({
        ok: true,
        action: "equivocate",
        committeeId,
        bountyId: Number(b?.id || 0),
        secretHex: secretBuf.toString("hex"),
        commitmentHex: cHex,
        bn254X: cHex.slice(0, 64),
        bn254Y: cHex.slice(64, 128),
        slashedXlm,
        rewardXlm,
        txHash: res.txHash,
        ledger: res.ledger,
        explorerUrl: res.explorerUrl,
        summary: `DOUBLE-SIGN EQUIVOCATION SLASHED on #${committeeId} (Signer #${signerIndex})! Treasury FROZEN, ${slashedXlm.toFixed(2)} XLM slashed, ${rewardXlm.toFixed(2)} XLM locked in BN254 Stealth Commitment (Bounty #${Number(b?.id || 0)}).`,
      });
    }

    if (action === "claim") {
      const bountyId = Number(body.bountyId || 0);
      const secretHex = String(body.secretHex || "").trim();
      if (!bountyId || secretHex.length !== 64) {
        return NextResponse.json({ error: "bountyId and 64-char hex secretHex required" }, { status: 400 });
      }
      const secretBuf = Buffer.from(secretHex, "hex");
      const res = await invokeTx(
        cid,
        "claim_anonymous_bounty",
        [u64(bountyId), bytes(secretBuf), addr(anonClaimer.publicKey())],
        anonClaimer
      );
      const paidXlm = Number(res.retval || 0) / 1e7;
      return NextResponse.json({
        ok: true,
        action: "claim",
        bountyId,
        paidXlm,
        recipient: anonClaimer.publicKey(),
        txHash: res.txHash,
        ledger: res.ledger,
        explorerUrl: res.explorerUrl,
        summary: `ANONYMOUS BN254 STEALTH CLAIM PAID! ${paidXlm.toFixed(2)} XLM verified via Protocol 25 g1_msm and paid to unlinkable wallet ${anonClaimer.publicKey().slice(0, 8)}…!`,
      });
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Judas Arena execution failed" },
      { status: 500 }
    );
  }
}
