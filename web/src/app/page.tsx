"use client";

import { useCallback, useEffect, useState } from "react";
import { EyeOff, Users, Terminal, ShieldCheck, ExternalLink } from "lucide-react";
import JudasArenaView, { type JudasStatePayload } from "@/components/JudasArenaView";
import MultisigXrayView from "@/components/MultisigXrayView";
import JudasAttackLabView from "@/components/JudasAttackLabView";
import JudasSolvencyView from "@/components/JudasSolvencyView";
import { DEPLOYMENT } from "@/lib/deployment";

type TabId = "arena" | "xray" | "attack" | "solvency";

const TABS: { id: TabId; label: string; icon: typeof EyeOff }[] = [
  { id: "arena", label: "Betrayal Arena", icon: EyeOff },
  { id: "xray", label: "Mainnet Multisig X-Ray", icon: Users },
  { id: "attack", label: "Attack Lab (7/7)", icon: Terminal },
  { id: "solvency", label: "BN254 & Solvency", icon: ShieldCheck },
];

export default function HomePage() {
  const [tab, setTab] = useState<TabId>("arena");
  const [state, setState] = useState<JudasStatePayload | null>(null);

  const loadState = useCallback(async () => {
    try {
      const res = await fetch("/api/judas/state", { cache: "no-store" });
      if (res.ok) setState(await res.json());
    } catch {
      // retry on action
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  return (
    <div className="min-h-screen bg-[#06070B] text-slate-100 flex flex-col">
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#06070B]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.jpg"
              alt="JUDAS"
              className="w-8 h-8 rounded-lg border border-amber-400/40 object-cover shrink-0"
            />
            <div className="leading-none">
              <div className="text-sm font-extrabold tracking-widest text-white whitespace-nowrap">
                JUDAS
              </div>
              <div className="text-[10px] font-mono text-slate-400 whitespace-nowrap">
                BN254 ANTI-COLLUSION · P30
              </div>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-1.5">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? "bg-amber-500/20 text-amber-200 border border-amber-400/50"
                      : "text-slate-400 hover:text-white hover:bg-slate-900 border border-transparent"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {t.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 h-7 rounded-full bg-slate-900 border border-slate-800 text-[11px] font-mono text-slate-300 whitespace-nowrap">
              <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
              {state?.ledgerSequence ? `L#${state.ledgerSequence}` : "Testnet P30"}
            </span>
            <a
              href={`https://stellar.expert/explorer/testnet/contract/${DEPLOYMENT.contract.contractId}`}
              target="_blank"
              rel="noreferrer"
              className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-slate-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              Contract <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          </div>
        </div>

        <div className="md:hidden border-t border-slate-800/70 px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  active
                    ? "bg-amber-500/20 text-amber-200 border border-amber-400/50"
                    : "text-slate-400 bg-slate-900/60 border border-slate-800"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {t.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-7">
        {tab === "arena" && <JudasArenaView state={state} onRefresh={loadState} />}
        {tab === "xray" && <MultisigXrayView />}
        {tab === "attack" && <JudasAttackLabView />}
        {tab === "solvency" && <JudasSolvencyView state={state} />}
      </main>

      <footer className="border-t border-slate-900 py-5 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs font-mono text-slate-500">
          <div>JUDAS v1.0 · Cryptographic Anti-Collusion &amp; BN254 Stealth Whistleblowing on Stellar Protocol 30</div>
          <a
            href={`https://stellar.expert/explorer/testnet/contract/${DEPLOYMENT.contract.contractId}`}
            target="_blank"
            rel="noreferrer"
            className="hover:text-amber-400 transition-colors"
          >
            JudasVault ({DEPLOYMENT.contract.wasmSizeBytes} B · P25 BN254)
          </a>
        </div>
      </footer>
    </div>
  );
}
