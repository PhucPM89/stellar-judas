"use client";

import { useState } from "react";
import {
  ShieldAlert,
  Sparkles,
  ExternalLink,
  Plus,
  Lock,
  Unlock,
  RefreshCw,
  CheckCircle2,
  EyeOff,
} from "lucide-react";

export interface JudasStatePayload {
  network: string;
  ledgerSequence: number;
  contractId: string;
  wasmSizeBytes: number;
  stats: {
    committeeCount: number;
    betrayalCount: number;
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

  async function runAction(action: "spawn" | "betray" | "claim") {
    setBusy(action);
    setError(null);
    try {
      const payload: Record<string, unknown> = { action };
      if (action === "betray") {
        payload.committeeId = current?.id;
        payload.colludingIndices = cartelMembers;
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
      if (action === "betray") {
        setPendingClaim({
          bountyId: json.bountyId,
          secretHex: json.secretHex,
          commitmentHex: json.commitmentHex,
          rewardXlm: json.rewardXlm,
        });
      }
      if (action === "claim") {
        setPendingClaim(null);
      }
      setLogs((prev) => [
        {
          id: `${Date.now()}-${action}`,
          summary: json.summary,
          txHash: json.txHash,
          ledger: json.ledger,
          explorerUrl: json.explorerUrl,
          tone: action === "claim" ? "cyan" : action === "betray" ? "gold" : "zinc",
        },
        ...prev.slice(0, 5),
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
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="judas-card p-6 md:p-8 relative overflow-hidden border-amber-500/30">
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-[11px] font-mono font-semibold text-amber-300 mb-3">
              <EyeOff className="w-3.5 h-3.5 shrink-0" />
              PROTOCOL 25 BN254 STEALTH ANTI-COLLUSION · LIVE STELLAR P30
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white leading-[1.12]">
              Bribe Any Multisig Cartel.{" "}
              <span className="bg-gradient-to-r from-amber-300 via-yellow-300 to-sky-300 bg-clip-text text-transparent">
                Watch One Betray Them All Anonymously.
              </span>
            </h1>
            <p className="text-sm sm:text-base text-slate-300 mt-3 leading-relaxed">
              Every M-of-N multisig, bridge, and oracle dies to covert bribery. <strong className="text-white">JUDAS</strong> turns every bribe into a fatal Prisoner&apos;s Dilemma: any single conspirator can submit the colluding Ed25519 signatures + an unlinkable <strong className="text-sky-300">Protocol 25 BN254 G1 Pedersen Commitment</strong> to freeze the treasury, slash <strong className="text-amber-300">100% of cartel bonds</strong>, and collect <strong className="text-sky-300">80% anonymously</strong> from a fresh zero-history wallet.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 shrink-0">
            <div className="p-3.5 rounded-xl bg-slate-950/90 border border-amber-500/35">
              <div className="text-[10px] font-mono text-slate-400 uppercase">Treasury Saved</div>
              <div className="text-xl font-bold font-mono text-amber-300 mt-1">
                {(state?.stats.totalTreasuryProtectedXlm ?? 45).toFixed(1)} XLM
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-950/90 border border-sky-500/35">
              <div className="text-[10px] font-mono text-slate-400 uppercase">Anon Paid (BN254)</div>
              <div className="text-xl font-bold font-mono text-sky-300 mt-1">
                {(state?.stats.totalBountiesPaidXlm ?? 16).toFixed(1)} XLM
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800 col-span-2 sm:col-span-1">
              <div className="text-[10px] font-mono text-slate-400 uppercase">Live Solvency</div>
              <div className="text-xl font-bold font-mono text-white mt-1">
                {state?.solvency.isSolvent === false ? "DRIFT" : "100% EXACT"}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Bribe & Anonymous Betrayal Arena */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 judas-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-widest text-amber-400 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5" />
                Live Interactive Bribe &amp; Stealth Betrayal Arena
              </div>
              <h2 className="text-xl font-bold text-white mt-0.5">
                Betray a Bribed Multisig Live on Protocol 30
              </h2>
            </div>

            <button
              onClick={() => runAction("spawn")}
              disabled={busy !== null}
              className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-amber-400" />
              {busy === "spawn" ? "Deploying Committee..." : "Spawn Fresh 2-of-3 Committee"}
            </button>
          </div>

          {/* Committee Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono text-slate-500">COMMITTEE:</span>
            {committees.map((c) => {
              const sel = current?.id === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-mono border transition-colors ${
                    sel
                      ? "bg-amber-500/20 border-amber-400/60 text-amber-200 font-bold"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-600"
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
                isActive
                  ? "bg-slate-950/90 border-slate-800"
                  : "bg-sky-950/20 border-sky-500/45"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <div className="text-xs font-mono text-slate-400">
                    COMMITTEE #{current.id} · {current.thresholdM}-OF-{current.signers.length} MULTISIG
                  </div>
                  <div className="text-2xl font-bold font-mono text-white mt-0.5">
                    {current.treasuryXlm.toFixed(1)} XLM Treasury{" "}
                    <span className="text-sm font-normal text-amber-300">
                      + {current.totalBondedXlm.toFixed(1)} XLM Slashable Bonds
                    </span>
                  </div>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-mono font-bold border inline-flex items-center gap-1.5 ${
                    isActive
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : "bg-sky-500/20 border-sky-400/50 text-sky-200"
                  }`}
                >
                  {isActive ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                  {isActive ? "ACTIVE" : "FROZEN BY BETRAYAL"}
                </span>
              </div>

              {/* Signers Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-4">
                {current.signers.map((s) => {
                  const chosen = cartelMembers.includes(s.index);
                  return (
                    <button
                      key={s.index}
                      type="button"
                      disabled={!isActive || s.slashed}
                      onClick={() => toggleMember(s.index)}
                      className={`p-3 rounded-lg border text-left transition-all ${
                        s.slashed
                          ? "bg-rose-950/30 border-rose-500/40 text-rose-300 opacity-80"
                          : chosen && isActive
                          ? "bg-amber-500/15 border-amber-400/60 text-amber-100"
                          : "bg-slate-900/70 border-slate-800 text-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-mono font-bold">
                        <span>Signer #{s.index}</span>
                        <span>{s.slashed ? "SLASHED" : `${s.bondXlm.toFixed(0)} XLM`}</span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 mt-1">
                        {s.slashed ? "100% Bond Confiscated" : chosen && isActive ? "Bribed Conspirator ✓" : "Honest Signer"}
                      </div>
                    </button>
                  );
                })}
              </div>

              {isActive && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-300">
                    <strong className="text-amber-300">Step 1 (Betrayal):</strong> Select bribed conspirators above ({cartelMembers.length} selected → {(cartelMembers.length * 5).toFixed(0)} XLM bond at stake). One conspirator secretly turns whistleblower, commits a fresh random BN254 Pedersen point <code className="text-sky-300">C = s·G + H(anon)·H</code>, and slashes 100% of the cartel!
                  </p>
                  <button
                    onClick={() => runAction("betray")}
                    disabled={busy !== null}
                    className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                  >
                    <Sparkles className="w-4 h-4" />
                    {busy === "betray"
                      ? "Submitting Collusion Proof + BN254 Commitment..."
                      : `Trigger Judas Betrayal → Freeze Treasury & Lock ${(cartelMembers.length * 4).toFixed(1)} XLM Stealth Bounty`}
                  </button>
                </div>
              )}

              {pendingClaim && (
                <div className="mt-4 p-4 rounded-xl bg-sky-950/40 border border-sky-400/50 space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono text-sky-300">
                    <span>STEP 2 · UNLINKABLE PROTOCOL 25 BN254 STEALTH CLAIM READY</span>
                    <span className="font-bold">+{pendingClaim.rewardXlm.toFixed(2)} XLM</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-300 break-all bg-slate-950/90 p-2.5 rounded-lg border border-slate-800">
                    BN254 G1 Commitment C: 0x{pendingClaim.commitmentHex.slice(0, 40)}…
                  </div>
                  <button
                    onClick={() => runAction("claim")}
                    disabled={busy !== null}
                    className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-400 hover:from-sky-400 hover:to-cyan-300 text-slate-950 text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {busy === "claim"
                      ? "Verifying BN254 g1_msm On-Chain..."
                      : `Claim ${pendingClaim.rewardXlm.toFixed(2)} XLM Anonymously From Fresh Zero-History Wallet`}
                  </button>
                </div>
              )}

              {!isActive && !pendingClaim && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div className="text-xs text-slate-300">
                    Committee #{current.id} is <strong className="text-sky-300">permanently frozen</strong> protecting {current.treasuryXlm.toFixed(1)} XLM from the bribed cartel. Spawn a fresh committee to replay live!
                  </div>
                  <button
                    onClick={() => runAction("spawn")}
                    disabled={busy !== null}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shrink-0 disabled:opacity-50"
                  >
                    Spawn New Committee
                  </button>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-rose-950/70 border border-rose-500/50 text-xs font-mono text-rose-200">
              {error}
            </div>
          )}

          {/* Live Execution Receipts */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-slate-500">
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
                      : "bg-slate-950 border-slate-800 text-slate-200"
                  }`}
                >
                  <span>{l.summary}</span>
                  <a
                    href={l.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-[11px] underline inline-flex items-center gap-1 shrink-0"
                  >
                    L#{l.ledger} · {l.txHash.slice(0, 8)}… <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ))
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <a
                  href={`https://stellar.expert/explorer/testnet/tx/${state?.proofTxs?.[1]?.hash || "b239b13746088122c6749792511e16e23108b473d620e982720401b1a151aa36"}`}
                  target="_blank"
                  rel="noreferrer"
                  className="p-3 rounded-lg bg-amber-950/20 border border-amber-500/35 hover:border-amber-400/60 transition-colors"
                >
                  <div className="font-mono text-[10px] text-amber-400">GENESIS BETRAYAL · COMMITTEE #1</div>
                  <div className="text-slate-200 font-semibold mt-0.5 flex items-center justify-between">
                    <span>20 XLM Slashed · 30 XLM Frozen</span>
                    <ExternalLink className="w-3 h-3 text-amber-400 shrink-0" />
                  </div>
                </a>
                <a
                  href={`https://stellar.expert/explorer/testnet/tx/${state?.proofTxs?.[2]?.hash || "e4e0bbdadf9bc44dee48d83467947e48e7a4e66a567d868dbe7c5bce6d386cd5"}`}
                  target="_blank"
                  rel="noreferrer"
                  className="p-3 rounded-lg bg-sky-950/25 border border-sky-500/35 hover:border-sky-400/60 transition-colors"
                >
                  <div className="font-mono text-[10px] text-sky-400">PROTOCOL 25 BN254 STEALTH CLAIM</div>
                  <div className="text-slate-200 font-semibold mt-0.5 flex items-center justify-between">
                    <span>16.00 XLM Paid Anonymously</span>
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
            <div className="text-[11px] font-mono uppercase tracking-widest text-slate-400 mb-2">
              Why No Bribe Cartel Can Ever Form
            </div>
            <h3 className="text-lg font-bold text-white">
              Zero-Trust Prisoner&apos;s Dilemma + BN254 Anonymity
            </h3>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              In naive slashing protocols, whistleblowers must reveal their payout address upfront — letting the briber identify and retaliate against them. <strong className="text-slate-200">JUDAS hides the whistleblower inside a Protocol 25 BN254 G1 Pedersen Commitment</strong> using a Nothing-Up-My-Sleeve generator <code className="text-sky-300">H</code> with unknown discrete log.
            </p>
          </div>

          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800">
              <div className="text-xs font-semibold text-amber-300">1. Self-Incriminating Bribe Signatures</div>
              <div className="text-xs text-slate-400 mt-1">
                Signing an unauthorized drain or double-signing an oracle epoch creates an unforgeable Ed25519 weapon any co-conspirator can submit to <code className="text-amber-200">betray_collusion()</code>.
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800">
              <div className="text-xs font-semibold text-sky-300">2. Information-Theoretically Hiding BN254 Point</div>
              <div className="text-xs text-slate-400 mt-1">
                Whistleblower commits <code className="text-sky-200">C = s·G + H(fresh_addr)·H</code>. Validated on-chain via Protocol 25 <code className="text-sky-200">g1_is_on_curve()</code> — leaks zero bits about who betrayed the cartel.
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800">
              <div className="text-xs font-semibold text-emerald-300">3. Frontrun-Proof Native BN254 MSM Claim</div>
              <div className="text-xs text-slate-400 mt-1">
                From a brand-new wallet, whistleblower opens <code className="text-emerald-200">(s, fresh_addr)</code>. Native <code className="text-emerald-200">bn254.g1_msm()</code> binds the payout strictly to <code className="text-emerald-200">fresh_addr</code> — mempool frontrunners are mathematically rejected!
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800/80 text-[11px] font-mono text-slate-400 flex items-center justify-between">
            <span>JudasVault: 23,049 B · 13 Fns · P25 BN254</span>
            <a
              href={`https://stellar.expert/explorer/testnet/contract/${state?.contractId || "CCIIMSQKGQJA4HWRGYIFZYMRNK7YM3BUA4YHY44DDN2MSOWB7MDF4ZWE"}`}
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
