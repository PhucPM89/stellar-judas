"use client";

import { useEffect, useState } from "react";
import {
  ShieldAlert,
  Sparkles,
  ExternalLink,
  Plus,
  Lock,
  Unlock,
  RefreshCw,
  CheckCircle2,
  GitFork,
} from "lucide-react";
import { DEPLOYMENT } from "@/lib/deployment";

export interface JudasStatePayload {
  version?: string;
  network: string;
  ledgerSequence: number;
  contractId: string;
  wasmSizeBytes: number;
  multisigAccount?: {
    contractId: string;
    wasmSizeBytes: number;
    linkedCommitteeId: number;
    atomicFreezeActive: boolean;
  };
  bribeInstability?: {
    committeeId: number;
    whistleblowerPayoffXlm: number;
    bribePerSignerXlm: number;
    defectionDominates: boolean;
    leverageRatio: number;
  };
  oracleGuard?: {
    committeeId: number;
    assetPair: string;
    ewmaPrice: string;
    maxDeviationBps: number;
    circuitBroken: boolean;
    lastUpdateLedger: number;
  } | null;
  stats: {
    committeeCount: number;
    betrayalCount: number;
    oracleSlashesCount?: number;
    outlierSlashesCount?: number;
    schnorrClaimsCount?: number;
    claimedBountyCount: number;
    totalSlashedXlm: number;
    totalBountiesPaidXlm: number;
    totalTreasuryProtectedXlm: number;
  };
  solvency: {
    liveXlm: number;
    accountedXlm: number;
    isSolvent: boolean;
  };
  committees: {
    id: number;
    label: string;
    status: string;
    thresholdM: number;
    whistleblowerBps: number;
    treasuryXlm: number;
    totalBondedXlm: number;
    nonce: number;
    signers: { index: number; bondXlm: number; slashed: boolean; pkHex: string }[];
  }[];
  bounties: {
    id: number;
    committeeId: number;
    kind: string;
    slashedSignersCount: number;
    totalSlashedXlm: number;
    whistleblowerRewardXlm: number;
    victimCompensationXlm: number;
    stealthCommitmentHex: string;
    claimed: boolean;
    createdLedger: number;
    claimedLedger: number;
  }[];
  proofTxs: { label: string; hash: string; ledger: number }[];
}

interface PendingClaim {
  bountyId: number;
  secretHex: string;
  commitmentHex: string;
  bn254X?: string;
  bn254Y?: string;
  rewardXlm: number;
}

interface ArenaLog {
  id: string;
  summary: string;
  txHash: string;
  ledger: number;
  explorerUrl: string;
  tone: "gold" | "cyan" | "zinc";
}

const STORAGE_KEY = "judas_pending_bn254_claim_v1";

export default function JudasArenaView({
  state,
  onRefresh,
}: {
  state: JudasStatePayload | null;
  onRefresh: () => Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [cartelMembers, setCartelMembers] = useState<number[]>([0, 1]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingClaim, setPendingClaim] = useState<PendingClaim | null>(null);
  const [logs, setLogs] = useState<ArenaLog[]>([]);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) setPendingClaim(JSON.parse(saved));
    } catch {
      // ignore
    }
  }, []);

  const persistClaim = (next: PendingClaim | null) => {
    setPendingClaim(next);
    try {
      if (next) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      else sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const committees = state?.committees || [];
  const activeCommittees = committees.filter((c) => c.status === "Active");
  const current =
    committees.find((c) => c.id === selectedId) ||
    activeCommittees[activeCommittees.length - 1] ||
    committees[committees.length - 1] ||
    null;

  function toggleMember(idx: number) {
    setCartelMembers((prev) =>
      prev.includes(idx)
        ? prev.length > 1
          ? prev.filter((x) => x !== idx)
          : prev
        : [...prev, idx].sort()
    );
  }

  async function runAction(action: "spawn" | "betray" | "equivocate" | "claim") {
    setBusy(action);
    setError(null);
    try {
      const payload: Record<string, unknown> = { action };
      if (action === "betray") {
        payload.committeeId = current?.id;
        payload.colludingIndices = cartelMembers;
      }
      if (action === "equivocate") {
        payload.committeeId = current?.id;
        payload.signerIndex = cartelMembers[0] ?? 2;
      }
      if (action === "claim" && pendingClaim) {
        payload.bountyId = pendingClaim.bountyId;
        payload.secretHex = pendingClaim.secretHex;
      }
      const res = await fetch("/api/judas/arena", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);

      if (action === "spawn" && json.committeeId) {
        setSelectedId(json.committeeId);
      }
      if (action === "betray" || action === "equivocate") {
        persistClaim({
          bountyId: json.bountyId,
          secretHex: json.secretHex,
          commitmentHex: json.commitmentHex,
          bn254X: json.bn254X,
          bn254Y: json.bn254Y,
          rewardXlm: json.rewardXlm,
        });
      }
      if (action === "claim") {
        persistClaim(null);
      }
      setLogs((prev) => [
        {
          id: `${Date.now()}-${action}`,
          summary: json.summary,
          txHash: json.txHash,
          ledger: json.ledger,
          explorerUrl: json.explorerUrl,
          tone: action === "claim" ? "cyan" : action === "betray" || action === "equivocate" ? "gold" : "zinc",
        },
        ...prev.slice(0, 6),
      ]);
      await onRefresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Transaction failed");
    } finally {
      setBusy(null);
    }
  }

  const isActive = current?.status === "Active";

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <div className="inline-flex items-center gap-2 text-xs mono uppercase tracking-[0.2em] text-amber-400">
            <ShieldAlert className="w-3.5 h-3.5" />
            Live Protocol 30 Bribe &amp; Equivocation Arena
          </div>
          <h1 className="mt-2 text-3xl sm:text-4xl font-medium tracking-[-0.035em] text-white">
            Betray a Bribed Multisig Live on Protocol 30
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">
            Test both on-chain betrayal modes live: <strong className="text-amber-300 font-medium">Mode 1 (Bribe Cartel Slashing)</strong> and <strong className="text-sky-300 font-medium">Mode 2 (Oracle Double-Sign Equivocation)</strong>, then open your Protocol 25 BN254 G1 Pedersen Commitment from a zero-history wallet.
          </p>
        </div>

        <button
          onClick={() => runAction("spawn")}
          disabled={busy !== null}
          className="px-4 py-2.5 rounded-xl bg-white hover:bg-stone-200 text-[#07080d] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          {busy === "spawn" ? "Deploying Committee..." : "Spawn Fresh 2-of-3 Committee"}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 judas-card p-6 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] mono text-slate-500">COMMITTEE:</span>
            {committees.map((c) => {
              const sel = current?.id === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs mono border transition-colors ${
                    sel
                      ? "bg-white text-[#07080d] border-white font-semibold"
                      : "bg-white/[0.03] border-white/10 text-slate-400 hover:border-white/25 hover:text-white"
                  }`}
                >
                  #{c.id} · {c.status === "Active" ? "ACTIVE" : "FROZEN"} ({c.treasuryXlm.toFixed(0)} XLM)
                </button>
              );
            })}
          </div>

          {current && (
            <div
              className={`p-5 rounded-xl border ${
                isActive ? "bg-[#0b0d14] border-white/10" : "bg-sky-950/20 border-sky-400/40"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <div className="text-[11px] mono text-slate-400">
                    COMMITTEE #{current.id} · {current.thresholdM}-OF-{current.signers.length} BONDED MULTISIG
                  </div>
                  <div className="tabular-nums text-3xl font-medium text-white mt-1">
                    {current.treasuryXlm.toFixed(1)} XLM{" "}
                    <span className="text-sm font-normal text-amber-300">
                      + {current.totalBondedXlm.toFixed(1)} XLM Slashable Bonds
                    </span>
                  </div>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs mono font-semibold border inline-flex items-center gap-1.5 ${
                    isActive
                      ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-300"
                      : "bg-sky-500/20 border-sky-400/50 text-sky-200"
                  }`}
                >
                  {isActive ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                  {isActive ? "ACTIVE" : "FROZEN BY BETRAYAL"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-5">
                {current.signers.map((s) => {
                  const chosen = cartelMembers.includes(s.index);
                  return (
                    <button
                      key={s.index}
                      type="button"
                      disabled={!isActive || s.slashed}
                      onClick={() => toggleMember(s.index)}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        s.slashed
                          ? "bg-rose-950/30 border-rose-500/40 text-rose-300 opacity-85"
                          : chosen && isActive
                          ? "bg-amber-500/15 border-amber-400/60 text-amber-100"
                          : "bg-white/[0.03] border-white/10 text-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mono font-semibold">
                        <span>Signer #{s.index}</span>
                        <span>{s.slashed ? "SLASHED" : `${s.bondXlm.toFixed(0)} XLM`}</span>
                      </div>
                      <div className="text-[10px] mono text-slate-400 mt-1">
                        {s.slashed ? "100% Bond Slashed" : chosen && isActive ? "Bribed Conspirator ✓" : "Honest Signer"}
                      </div>
                    </button>
                  );
                })}
              </div>

              {isActive && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    onClick={() => runAction("betray")}
                    disabled={busy !== null}
                    className="p-4 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-[#07080d] text-left transition-all disabled:opacity-50"
                  >
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="inline-flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4" />
                        Mode 1: Betray Bribe Cartel
                      </span>
                      <span className="mono text-[10px] px-1.5 py-0.5 rounded bg-black/15">
                        {cartelMembers.length} SIGNERS
                      </span>
                    </div>
                    <div className="text-[11px] font-medium mt-1.5 opacity-90">
                      {busy === "betray"
                        ? "Submitting Ed25519 collusion proof + BN254 C..."
                        : `Freeze treasury, slash ${(cartelMembers.length * 5).toFixed(0)} XLM, lock ${(cartelMembers.length * 4).toFixed(1)} XLM stealth bounty.`}
                    </div>
                  </button>

                  <button
                    onClick={() => runAction("equivocate")}
                    disabled={busy !== null}
                    className="p-4 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/45 text-sky-100 text-left transition-all disabled:opacity-50"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-sky-300">
                      <span className="inline-flex items-center gap-1.5">
                        <GitFork className="w-4 h-4" />
                        Mode 2: Oracle Double-Sign
                      </span>
                      <span className="mono text-[10px] px-1.5 py-0.5 rounded bg-sky-400/15">
                        SIGNER #{cartelMembers[0] ?? 2}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300 mt-1.5">
                      {busy === "equivocate"
                        ? "Proving conflicting epoch votes on-chain..."
                        : "Submit 2 conflicting Ed25519 votes (hashA != hashB) → slash 5 XLM & lock 4 XLM stealth bounty."}
                    </div>
                  </button>
                </div>
              )}

              {pendingClaim && (
                <div className="mt-4 p-4 rounded-xl bg-sky-950/35 border border-sky-400/50 space-y-3">
                  <div className="flex items-center justify-between text-xs mono text-sky-300">
                    <span>STEP 2 · BN254 G1 PEDERSEN COMMITMENT INSPECTOR (SAVED IN SESSION)</span>
                    <span className="font-semibold">+{pendingClaim.rewardXlm.toFixed(2)} XLM</span>
                  </div>
                  <div className="text-[10px] mono text-slate-300 bg-black/60 p-3 rounded-lg border border-white/10 space-y-1 break-all">
                    <div>
                      <span className="text-slate-500">BN254 G1.X:</span> 0x{(pendingClaim.bn254X || pendingClaim.commitmentHex.slice(0, 64))}
                    </div>
                    <div>
                      <span className="text-slate-500">BN254 G1.Y:</span> 0x{(pendingClaim.bn254Y || pendingClaim.commitmentHex.slice(64, 128))}
                    </div>
                  </div>
                  <button
                    onClick={() => runAction("claim")}
                    disabled={busy !== null}
                    className="w-full py-3 px-4 rounded-xl bg-white hover:bg-stone-200 text-[#07080d] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {busy === "claim"
                      ? "Verifying Protocol 25 bn254.g1_msm On-Chain..."
                      : `Claim ${pendingClaim.rewardXlm.toFixed(2)} XLM Anonymously From Fresh Zero-History Wallet`}
                  </button>
                </div>
              )}

              {!isActive && !pendingClaim && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div className="text-xs text-slate-300">
                    Committee #{current.id} is <strong className="text-sky-300">permanently frozen</strong> protecting {current.treasuryXlm.toFixed(1)} XLM from the bribed cartel. Spawn a fresh committee to replay live.
                  </div>
                  <button
                    onClick={() => runAction("spawn")}
                    disabled={busy !== null}
                    className="px-4 py-2 rounded-lg bg-white hover:bg-stone-200 text-[#07080d] text-xs font-semibold shrink-0 disabled:opacity-50"
                  >
                    Spawn New Committee
                  </button>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-rose-950/70 border border-rose-500/50 text-xs mono text-rose-200">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] mono uppercase tracking-wider text-slate-500">
              <span>Live On-Chain Betrayal &amp; BN254 Claim Receipts</span>
              <button onClick={onRefresh} className="inline-flex items-center gap-1 text-slate-400 hover:text-white">
                <RefreshCw className="w-3 h-3" /> Sync Ledger
              </button>
            </div>
            {logs.length > 0 ? (
              logs.map((l) => (
                <div
                  key={l.id}
                  className={`p-3 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    l.tone === "cyan"
                      ? "bg-sky-950/35 border-sky-400/45 text-sky-100"
                      : l.tone === "gold"
                      ? "bg-amber-950/30 border-amber-500/45 text-amber-100"
                      : "bg-white/[0.03] border-white/10 text-slate-200"
                  }`}
                >
                  <span>{l.summary}</span>
                  <a
                    href={l.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mono text-[11px] underline inline-flex items-center gap-1 shrink-0"
                  >
                    L#{l.ledger} · {l.txHash.slice(0, 8)}… <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ))
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <a
                  href={`https://stellar.expert/explorer/testnet/tx/${state?.proofTxs?.[0]?.hash || DEPLOYMENT.proofTxs[0].hash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="p-3 rounded-lg bg-amber-950/20 border border-amber-500/35 hover:border-amber-400/60 transition-colors"
                >
                  <div className="mono text-[10px] text-amber-400">GENESIS BETRAYAL · COMMITTEE #1</div>
                  <div className="text-slate-200 font-medium mt-0.5 flex items-center justify-between">
                    <span>20 XLM Slashed · 30 XLM Frozen</span>
                    <ExternalLink className="w-3 h-3 text-amber-400 shrink-0" />
                  </div>
                </a>
                <a
                  href={`https://stellar.expert/explorer/testnet/tx/${state?.proofTxs?.[2]?.hash || DEPLOYMENT.proofTxs[2].hash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="p-3 rounded-lg bg-sky-950/25 border border-sky-500/35 hover:border-sky-400/60 transition-colors"
                >
                  <div className="mono text-[10px] text-sky-400">v2.0 SEP-40 ORACLE SLASH · COMMITTEE #2</div>
                  <div className="text-slate-200 font-medium mt-0.5 flex items-center justify-between">
                    <span>BLND/USDC Slash + Atomic Freeze</span>
                    <ExternalLink className="w-3 h-3 text-sky-400 shrink-0" />
                  </div>
                </a>
              </div>
            )}
          </div>
        </div>

        {/* Right: Cryptographic Architecture */}
        <div className="lg:col-span-5 judas-card p-6 flex flex-col justify-between space-y-5">
          <div>
            <div className="text-[11px] mono uppercase tracking-widest text-slate-400 mb-2">
              Protocol 25 Elliptic-Curve Privacy
            </div>
            <h3 className="text-lg font-medium text-white">
              Zero-Trust Prisoner&apos;s Dilemma + BN254 Anonymity
            </h3>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Naive slashing fails because whistleblowers expose their address and face retaliation. <strong className="text-slate-200 font-medium">JUDAS commits the whistleblower inside a BN254 G1 Pedersen Point</strong> using a Nothing-Up-My-Sleeve generator <code className="text-sky-300">H</code> with unknown discrete log.
            </p>
          </div>

          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
              <div className="text-xs font-medium text-amber-300">1. Self-Incriminating Ed25519 Proofs</div>
              <div className="text-xs text-slate-400 mt-1">
                Signing an unauthorized drain or double-signing an oracle epoch creates an unforgeable weapon any co-conspirator can submit.
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
              <div className="text-xs font-medium text-sky-300">2. Information-Theoretically Hiding BN254 Point</div>
              <div className="text-xs text-slate-400 mt-1">
                <code className="text-sky-200">C = s·G + H(fresh_addr)·H</code> validated on-chain via <code className="text-sky-200">g1_is_on_curve()</code> leaks 0 bits about who defected.
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
              <div className="text-xs font-medium text-emerald-300">3. Frontrun-Proof Native BN254 MSM Claim</div>
              <div className="text-xs text-slate-400 mt-1">
                Opening <code className="text-emerald-200">(s, fresh_addr)</code> runs native <code className="text-emerald-200">bn254.g1_msm()</code> — mempool frontrunners substituting their own address are mathematically rejected.
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-black/60 border border-white/10 text-[11px] mono text-slate-400 flex items-center justify-between">
            <span>JudasVault v2.0: {(state?.wasmSizeBytes ?? DEPLOYMENT.contract.wasmSizeBytes).toLocaleString()} B · 17 Fns · SEP-40 + BN254</span>
            <a
              href={`https://stellar.expert/explorer/testnet/contract/${state?.contractId || DEPLOYMENT.contract.contractId}`}
              target="_blank"
              rel="noreferrer"
              className="text-amber-400 hover:text-amber-300 inline-flex items-center gap-1"
            >
              Verify Contract <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
