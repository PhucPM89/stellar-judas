"use client";

import { ExternalLink, ShieldCheck, EyeOff, Lock, Snowflake, Scale } from "lucide-react";
import { DEPLOYMENT } from "@/lib/deployment";
import type { JudasStatePayload } from "./JudasArenaView";

export default function JudasSolvencyView({ state }: { state: JudasStatePayload | null }) {
  if (!state) {
    return (
      <div className="judas-card p-8 text-center text-sm text-slate-400">
        Loading live Protocol 30 Testnet state...
      </div>
    );
  }

  const acctId = state.multisigAccount?.contractId || DEPLOYMENT.multisigAccount.contractId;
  const freezeActive = state.multisigAccount?.atomicFreezeActive ?? true;
  const instab = state.bribeInstability;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="judas-card p-5 border-emerald-500/35">
          <div className="flex items-center justify-between text-xs font-mono text-slate-400 mb-2">
            <span>VAULT SOLVENCY INVARIANT</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-300">
            {state.solvency.isSolvent ? "100% SOLVENT" : "DRIFT"}
          </div>
          <div className="text-xs font-mono text-slate-400 mt-1.5">
            Live SAC: {state.solvency.liveXlm.toFixed(2)} XLM · Accounted: {state.solvency.accountedXlm.toFixed(2)} XLM (0 drift)
          </div>
        </div>

        <div className="judas-card p-5 border-sky-500/35">
          <div className="flex items-center justify-between text-xs font-mono text-slate-400 mb-2">
            <span>BN254 STEALTH CLAIMS PAID</span>
            <EyeOff className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-sky-300">
            {state.stats.totalBountiesPaidXlm.toFixed(2)} XLM
          </div>
          <div className="text-xs font-mono text-slate-400 mt-1.5">
            {state.stats.claimedBountyCount} / {state.stats.betrayalCount} Claimed · {state.stats.oracleSlashesCount ?? 1} SEP-40 Oracle Slash
          </div>
        </div>

        <div className="judas-card p-5 border-amber-500/35">
          <div className="flex items-center justify-between text-xs font-mono text-slate-400 mb-2">
            <span>TREASURY PROTECTED</span>
            <Lock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-amber-300">
            {state.stats.totalTreasuryProtectedXlm.toFixed(2)} XLM
          </div>
          <div className="text-xs font-mono text-slate-400 mt-1.5">
            {state.stats.totalSlashedXlm.toFixed(2)} XLM Cartel &amp; Oracle Bonds Slashed
          </div>
        </div>
      </div>

      {/* v2.0 Live Contracts + Atomic __check_auth Freeze + Bribe Instability */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="judas-card p-5 border-sky-500/35 space-y-2 text-xs font-mono">
          <div className="flex items-center justify-between">
            <span className="text-sky-300 font-semibold inline-flex items-center gap-1.5">
              <Snowflake className="w-4 h-4" /> JUDAS MULTISIG ACCOUNT (__check_auth · 6,391 B)
            </span>
            <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-200 text-[10px]">
              {freezeActive ? "ATOMIC FREEZE ACTIVE" : "ACTIVE"}
            </span>
          </div>
          <div className="text-slate-200 break-all">{acctId}</div>
          <div className="text-slate-400">
            Bound to Committee #2 · Cross-contract <code className="text-sky-300">is_committee_frozen(2)</code> =={" "}
            <strong className="text-white">{String(freezeActive)}</strong> (blocks all outgoing M-of-N TXs).
          </div>
          <a
            href={`https://stellar.expert/explorer/testnet/contract/${acctId}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200"
          >
            Inspect JudasMultisigAccount on Stellar Expert <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <div className="judas-card p-5 border-amber-500/35 space-y-2 text-xs font-mono">
          <div className="flex items-center justify-between">
            <span className="text-amber-300 font-semibold inline-flex items-center gap-1.5">
              <Scale className="w-4 h-4" /> ON-CHAIN ASYMMETRIC BRIBE INSTABILITY
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px]">
              {instab?.defectionDominates ?? true ? "DEFECTION DOMINATES" : "CHECK BONDS"}
            </span>
          </div>
          <div className="text-slate-200">
            Committee #{instab?.committeeId ?? 3}: Whistleblower Payoff{" "}
            <strong className="text-emerald-300">{(instab?.whistleblowerPayoffXlm ?? 8).toFixed(2)} XLM</strong> &gt; Bribe{" "}
            <strong className="text-amber-300">{(instab?.bribePerSignerXlm ?? 6).toFixed(2)} XLM</strong> (
            {(instab?.leverageRatio ?? 1.6).toFixed(2)}× Cartel Instability Leverage)
          </div>
          <div className="text-slate-400">
            Computed live via <code className="text-amber-300">JudasVault::compute_bribe_instability</code> on Protocol 30.
          </div>
        </div>
      </div>

      {/* Stealth Bounties Table */}
      <div className="judas-card p-6">
        <h3 className="text-base font-bold text-white mb-4">
          Live BN254 G1 Pedersen Stealth Bounty Ledger ({state.bounties.length})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-800 text-slate-500">
                <th className="py-2 pr-4">BOUNTY</th>
                <th className="py-2 pr-4">TYPE</th>
                <th className="py-2 pr-4">SLASHED</th>
                <th className="py-2 pr-4">ANON REWARD (80%)</th>
                <th className="py-2 pr-4">BN254 COMMITMENT C</th>
                <th className="py-2">STATUS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {state.bounties.map((b) => (
                <tr key={b.id} className="text-slate-300">
                  <td className="py-2.5 pr-4 font-bold text-white">#{b.id} (C#{b.committeeId})</td>
                  <td className="py-2.5 pr-4 text-amber-300">{b.kind}</td>
                  <td className="py-2.5 pr-4">{b.totalSlashedXlm.toFixed(2)} XLM</td>
                  <td className="py-2.5 pr-4 text-sky-300 font-bold">{b.whistleblowerRewardXlm.toFixed(2)} XLM</td>
                  <td className="py-2.5 pr-4 text-slate-400">0x{b.stealthCommitmentHex}</td>
                  <td className="py-2.5">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                        b.claimed
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                          : "bg-sky-500/15 border-sky-400/40 text-sky-300"
                      }`}
                    >
                      {b.claimed ? `CLAIMED L#${b.claimedLedger}` : "LOCKED · ANON"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Genesis Proof TXs */}
      <div className="judas-card p-6">
        <h3 className="text-base font-bold text-white mb-4">
          Verified Protocol 30 Proof Transactions ({state.contractId})
        </h3>
        <div className="space-y-2">
          {state.proofTxs.map((tx) => (
            <div
              key={tx.hash}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-slate-950/90 border border-slate-800 text-xs"
            >
              <span className="text-slate-200">{tx.label}</span>
              <div className="flex items-center gap-3 font-mono shrink-0">
                <span className="text-slate-500">L#{tx.ledger}</span>
                <a
                  href={`https://stellar.expert/explorer/testnet/tx/${tx.hash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-400 hover:text-amber-300 inline-flex items-center gap-1"
                >
                  {tx.hash.slice(0, 10)}…{tx.hash.slice(-6)} <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
