"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, Check, Copy, EyeOff, RefreshCw } from "lucide-react";
import { JudasPrismArt } from "@/components/JudasPrismArt";
import JudasArenaView, { type JudasStatePayload } from "@/components/JudasArenaView";
import MultisigXrayView from "@/components/MultisigXrayView";
import JudasAttackLabView from "@/components/JudasAttackLabView";
import JudasSolvencyView from "@/components/JudasSolvencyView";
import { DEPLOYMENT } from "@/lib/deployment";

type ViewId = "overview" | "arena" | "xray" | "attack" | "solvency";

const CODE_SNIPPETS = [
  {
    id: "pedersen",
    title: "Protocol 25 BN254 G1 Pedersen Stealth Commitment",
    desc: "Information-theoretically hiding & computationally binding via NUMS generator H and native g1_msm.",
    code: `// Inside JudasVault::pedersen_commit (soroban-sdk 30.1.0 + Protocol 25 BN254)
fn pedersen_commit(env: &Env, secret: &BytesN<32>, recipient: &Address) -> Bn254G1Affine {
    let bn = env.crypto().bn254();
    let g = Bn254G1Affine::from_bytes(BytesN::from_array(env, &BN254_G1_GEN));
    let h = Bn254G1Affine::from_bytes(BytesN::from_array(env, &BN254_G1_NUMS_H));
    let s_fr = Bn254Fr::from_bytes(secret.clone());
    let r_fr = Bn254Fr::from_bytes(env.crypto().sha256(&recipient.to_string().to_bytes()).to_bytes());
    bn.g1_msm(vec![env, g, h], vec![env, s_fr, r_fr]) // 1 native host MSM call!
}`,
  },
  {
    id: "betray",
    title: "Freeze Treasury & Slash 100% of Colluding Cartel Bonds",
    desc: "Any single conspirator submitting off-chain colluding signatures collapses the cartel atomically.",
    code: `// Inside JudasVault::betray_collusion
env.crypto().ed25519_verify(&sb.ed25519_pk, &bribe_payload_msg, &item.signature);
total_slashed += sb.bond_stroops;
sb.bond_stroops = 0;
sb.slashed = true;
vault.status = CommitteeStatus::FrozenByBetrayal; // Malicious quorum blocked forever!
// Lock 80% behind BN254 Stealth Commitment C, pay 20% to guardian recovery.`,
  },
  {
    id: "claim",
    title: "Unlinkable & Frontrun-Proof Anonymous Bounty Claim",
    desc: "Fresh zero-history wallet opens (secret, recipient) — mempool frontrunners cannot swap recipient.",
    code: `// Inside JudasVault::claim_anonymous_bounty
let computed = Self::pedersen_commit(&env, &secret, &recipient).to_bytes();
if computed != bounty.stealth_commitment {
    return Err(JudasError::InvalidStealthOpening); // Frontrunner rejected!
}
bounty.claimed = true;
token::Client::new(&env, &vault.token).transfer(&self_addr, &recipient, &bounty.whistleblower_reward);`,
  },
];

export default function HomePage() {
  const [view, setView] = useState<ViewId>("overview");
  const [state, setState] = useState<JudasStatePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [codeTab, setCodeTab] = useState(0);
  const [copied, setCopied] = useState(false);
  const [circleXray, setCircleXray] = useState<{
    minBribeMed: number;
    signerCount: number;
    thresholds: { low: number; med: number; high: number };
    singleDefectorAnonymousBountyXlm: number;
  } | null>(null);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, xRes] = await Promise.all([
        fetch("/api/judas/state", { cache: "no-store" }),
        fetch("/api/mainnet/multisig-xray?address=GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", {
          cache: "no-store",
        }),
      ]);
      if (sRes.ok) setState(await sRes.json());
      if (xRes.ok) {
        const xj = await xRes.json();
        setCircleXray({
          minBribeMed: xj.minBribeMed,
          signerCount: xj.signerCount,
          thresholds: xj.thresholds,
          singleDefectorAnonymousBountyXlm: xj.gameTheory.singleDefectorAnonymousBountyXlm,
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const navigate = (next: ViewId) => {
    setView(next);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const navItems: { id: ViewId; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "arena", label: "Betrayal Arena" },
    { id: "xray", label: "Mainnet X-Ray" },
    { id: "attack", label: "Attack Lab" },
    { id: "solvency", label: "BN254 & Solvency" },
  ];

  const activeSnippet = CODE_SNIPPETS[codeTab];

  return (
    <div className="min-h-screen overflow-x-clip bg-[#07080d] text-white">
      {/* Minimal Architectural Sticky Nav */}
      <header className="sticky top-0 z-50 border-b border-white/[0.08] bg-[#07080d]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5 sm:px-6">
          <button
            onClick={() => navigate("overview")}
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-left transition hover:opacity-90"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.jpg"
              alt="JUDAS"
              className="h-7 w-7 shrink-0 rounded-full border border-amber-400/40 object-cover"
            />
            <span className="text-sm font-semibold tracking-wider text-white">JUDAS</span>
            <span className="hidden rounded border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 mono text-[10px] font-medium text-amber-300 xl:inline-block">
              v4.0 · BN254 + EWMA
            </span>
          </button>

          <nav className="hidden items-center gap-1 lg:flex">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => navigate(item.id)}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] transition ${
                  view === item.id
                    ? "bg-white/12 font-medium text-white"
                    : "text-slate-400 hover:bg-white/[0.04] hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            <button
              onClick={loadState}
              className="hidden items-center gap-2 whitespace-nowrap rounded-full border border-white/12 px-3 py-1.5 text-xs text-slate-300 transition hover:border-white/30 hover:text-white sm:inline-flex"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
              <span className="mono tabular-nums">
                {state?.ledgerSequence ? `p30 #${state.ledgerSequence.toLocaleString()}` : "Protocol 30"}
              </span>
              <RefreshCw className={`h-3 w-3 shrink-0 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              onClick={() => navigate("arena")}
              className="whitespace-nowrap rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-[#07080d] transition hover:bg-stone-200"
            >
              Betray Cartel
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto border-t border-white/[0.06] px-4 py-2 lg:hidden">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => navigate(item.id)}
              className={`whitespace-nowrap rounded-md px-3 py-1 text-xs ${
                view === item.id ? "bg-white/15 font-medium text-white" : "text-slate-400"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* ================================================================= */}
      {/* VIEW 1: OVERVIEW (MIDNIGHT INK <-> IMPERIAL PARCHMENT EDITORIAL)  */}
      {/* ================================================================= */}
      {view === "overview" && (
        <div>
          <section className="relative overflow-hidden bg-[#07080d] pt-20 pb-14 sm:pt-24 sm:pb-16">
            <JudasPrismArt />
            <div className="relative mx-auto max-w-6xl px-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/35 bg-amber-500/10 px-3.5 py-1 text-xs text-amber-200">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400 animate-pulse" />
                <span>JUDAS · Protocol 25 Native BN254 G1 Stealth Anti-Collusion on Stellar</span>
              </div>

              <h1 className="mt-8 max-w-5xl text-5xl font-medium leading-[0.97] tracking-[-0.045em] text-white sm:text-7xl lg:text-[78px]">
                Bribe any multisig cartel.
                <br />
                One betrays them anonymously.
              </h1>

              <p className="mt-7 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Every M-of-N multisig, bridge, and SEP-40 oracle dies to covert bribery (like Stellar&apos;s $10.8M YieldBlox exploit).
                JUDAS v3.0 combines <strong className="font-medium text-amber-300">SEP-40 Oracle Price Equivocation Fraud Proofs</strong>,
                a native <strong className="font-medium text-white">JudasMultisigAccount (__check_auth) Atomic Freeze</strong>, and{" "}
                <strong className="font-medium text-sky-300">Protocol 25 BN254 G1 Pedersen Stealth Bounties</strong> paying 80% anonymously.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-3.5">
                <button
                  onClick={() => navigate("arena")}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3.5 text-sm font-semibold text-[#07080d] shadow-xl shadow-white/10 transition hover:bg-stone-200"
                >
                  Trigger Live Cartel Betrayal + BN254 Claim
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  onClick={() => navigate("xray")}
                  className="inline-flex items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-6 py-3.5 text-sm font-medium text-amber-100 transition hover:border-amber-300/60 hover:bg-amber-500/20"
                >
                  Audit Mainnet Multisig Thresholds
                </button>
                <button
                  onClick={() => navigate("attack")}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/[0.03] px-6 py-3.5 text-sm font-medium text-white transition hover:border-white/40 hover:bg-white/[0.08]"
                >
                  Run 12-Vector Attack Lab
                </button>
              </div>

              {/* 4 Hairline Architectural Metrics */}
              <div className="mt-16 grid grid-cols-2 gap-8 border-t border-white/15 pt-8 sm:grid-cols-4">
                <div>
                  <div className="text-xs text-slate-400">Live Treasury Frozen &amp; Saved</div>
                  <div className="tabular-nums mt-2 text-2xl font-medium tracking-tight text-amber-300 sm:text-3xl">
                    {(state?.stats.totalTreasuryProtectedXlm ?? 50).toFixed(1)} <span className="text-sm text-slate-400">XLM</span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Relayer BN254-G1 Schnorr Claims</div>
                  <div className="tabular-nums mt-2 text-2xl font-medium tracking-tight text-sky-300 sm:text-3xl">
                    {state?.stats.schnorrClaimsCount ?? 1} <span className="text-sm text-slate-400">0-Trace</span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">YieldBlox EWMA Outlier Slashes</div>
                  <div className="tabular-nums mt-2 text-2xl font-medium tracking-tight text-rose-300 sm:text-3xl">
                    {state?.stats.outlierSlashesCount ?? 1} · {state?.oracleGuard?.circuitBroken ? "HALTED" : "LIVE"}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Attack Lab / Solvency Drift</div>
                  <div className="tabular-nums mt-2 text-2xl font-medium tracking-tight text-white sm:text-3xl">
                    12/12 · 0 XLM
                  </div>
                </div>
              </div>

              {/* Live v4.0 On-Chain Breakthrough Telemetry Strip */}
              <div className="mt-8 grid gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-rose-400/25 bg-rose-500/[0.06] p-4">
                  <div className="mono text-[10px] uppercase tracking-wider text-rose-300">YieldBlox $10.8M EWMA Oracle Guard</div>
                  <div className="mt-1.5 flex items-center justify-between text-sm font-medium text-white">
                    <span>{state?.oracleGuard?.assetPair ?? "BLND/USDC"} · Committee #3</span>
                    <span className="rounded bg-rose-500/20 px-2 py-0.5 mono text-[11px] text-rose-200">
                      {state?.oracleGuard?.circuitBroken ? "CIRCUIT BROKEN" : "MONITORING"}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs text-slate-400">
                    EWMA baseline: <span className="mono text-slate-200">{state?.oracleGuard?.ewmaPrice ?? "5000000"}</span> · Max dev:{" "}
                    <span className="mono text-slate-200">{((state?.oracleGuard?.maxDeviationBps ?? 1500) / 100).toFixed(1)}%</span> · 98× outlier slashed live on Testnet.
                  </div>
                </div>
                <div className="rounded-xl border border-sky-400/25 bg-sky-500/[0.06] p-4">
                  <div className="mono text-[10px] uppercase tracking-wider text-sky-300">Relayer BN254-G1 Schnorr Zero-Trace</div>
                  <div className="mt-1.5 flex items-center justify-between text-sm font-medium text-white">
                    <span>z·G1 == R + e·P (0 Secret On-Chain)</span>
                    <span className="rounded bg-sky-500/20 px-2 py-0.5 mono text-[11px] text-sky-200">
                      {state?.stats.schnorrClaimsCount ?? 1} CLAIMED
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs text-slate-400">
                    Defector wallet NEVER pays XLM gas and NEVER reveals secret scalar <span className="mono text-slate-200">s</span> — front-run proof &amp; zero gas-link.
                  </div>
                </div>
                <div className="rounded-xl border border-amber-400/25 bg-amber-500/[0.06] p-4">
                  <div className="mono text-[10px] uppercase tracking-wider text-amber-300">JudasMultisigAccount (__check_auth)</div>
                  <div className="mt-1.5 flex items-center justify-between text-sm font-medium text-white">
                    <span>Cross-Contract Atomic Freeze</span>
                    <span className="rounded bg-amber-500/20 px-2 py-0.5 mono text-[11px] text-amber-200">
                      {state?.multisigAccount?.atomicFreezeActive ? "FROZEN LIVE" : "ARMED"}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs text-slate-400">
                    Linked to Committee #{state?.multisigAccount?.linkedCommitteeId ?? 1} · Paid{" "}
                    <span className="mono text-slate-200">{(state?.stats.totalBountiesPaidXlm ?? 22.4).toFixed(1)} XLM</span> in anonymous bounties.
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Live Mainnet Circle USDC Multisig Callout Banner directly under Hero */}
          <section className="bg-[#07080d] pb-16 pt-2">
            <div className="mx-auto max-w-6xl px-6">
              <div className="rounded-2xl border border-white/12 bg-[#0d101a] p-6 sm:p-8 shadow-2xl">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-5">
                  <div>
                    <div className="mono text-[11px] uppercase tracking-[0.2em] text-amber-400">
                      Live Horizon Mainnet Multisig Collusion Telemetry
                    </div>
                    <h2 className="mt-1 text-xl font-medium tracking-tight text-white">
                      Circle USDC Issuer on Stellar Mainnet: {circleXray ? `${circleXray.minBribeMed}-of-${circleXray.signerCount}` : "2-of-4"} Minimum Bribe Coalition
                    </h2>
                  </div>
                  <button
                    onClick={() => navigate("xray")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20 whitespace-nowrap shrink-0"
                  >
                    Open Full Mainnet Multisig X-Ray <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="rounded-xl border border-white/10 bg-black/50 p-4">
                    <div className="mono text-[11px] text-slate-400">LIVE HORIZON THRESHOLDS (L/M/H)</div>
                    <div className="tabular-nums mt-1.5 text-2xl font-medium text-white">
                      {circleXray
                        ? `${circleXray.thresholds.low} / ${circleXray.thresholds.med} / ${circleXray.thresholds.high}`
                        : "2 / 2 / 2"}
                    </div>
                    <div className="mt-1 text-xs text-slate-400">Queried live from horizon.stellar.org</div>
                  </div>
                  <div className="rounded-xl border border-rose-500/30 bg-rose-950/15 p-4">
                    <div className="mono text-[11px] text-rose-400">CLASSIC UNBONDED MULTISIG</div>
                    <div className="tabular-nums mt-1.5 text-2xl font-medium text-rose-300">0 XLM Slashed</div>
                    <div className="mt-1 text-xs text-slate-400">Bribe 2 signers off-chain with zero defection risk</div>
                  </div>
                  <div className="rounded-xl border border-sky-400/35 bg-sky-950/20 p-4">
                    <div className="mono text-[11px] text-sky-400">JUDAS BN254 STEALTH SHIELD</div>
                    <div className="tabular-nums mt-1.5 text-2xl font-medium text-sky-300">
                      +{(circleXray?.singleDefectorAnonymousBountyXlm ?? 80000).toLocaleString()} XLM
                    </div>
                    <div className="mt-1 text-xs text-slate-300">Instant anonymous bounty for 1st defector (50K bond/signer)</div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <div className="midnight-to-parchment h-20" />

          {/* Warm Imperial Parchment Editorial Canvas */}
          <section className="parchment-canvas py-20 text-[#07080d]">
            <div className="mx-auto max-w-6xl px-6">
              <div className="grid grid-cols-1 items-end gap-6 md:grid-cols-12">
                <h2 className="text-4xl font-medium leading-[1.04] tracking-[-0.04em] text-[#07080d] sm:text-5xl md:col-span-7">
                  Destabilize bribery with
                  <br />
                  native elliptic-curve privacy.
                </h2>
                <p className="text-base leading-relaxed text-black/65 md:col-span-5">
                  When betrayal pays 80% of every conspirator&apos;s bond and the briber can never discover
                  who turned whistleblower, no bribe coalition is ever game-theoretically stable.
                </p>
              </div>

              {/* 3 Jet-Black Interactive Cards */}
              <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3">
                <div className="flex flex-col justify-between rounded-2xl bg-[#0c0e16] p-7 text-white shadow-2xl">
                  <div>
                    <div className="rounded-xl border border-white/10 bg-[#141724] p-5">
                      <div className="flex items-center justify-between border-b border-white/10 pb-3 text-xs">
                        <span className="text-slate-400">Dual Betrayal Modes</span>
                        <span className="font-medium text-amber-300">Live Protocol 30</span>
                      </div>
                      <ul className="mt-3.5 space-y-2.5 text-xs text-slate-200">
                        <li className="flex items-center justify-between">
                          <span>Bribe Conspiracy Slash</span>
                          <span className="mono text-amber-300">20 XLM Slashed</span>
                        </li>
                        <li className="flex items-center justify-between">
                          <span>Oracle Equivocation Slash</span>
                          <span className="mono text-sky-300">5 XLM Slashed</span>
                        </li>
                        <li className="flex items-center justify-between">
                          <span>Instant Treasury Freeze</span>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        </li>
                      </ul>
                      <button
                        onClick={() => navigate("arena")}
                        className="mt-5 w-full rounded-lg bg-white py-2.5 text-xs font-semibold text-[#07080d] transition hover:bg-stone-200"
                      >
                        Launch Betrayal Arena
                      </button>
                    </div>
                    <h3 className="mt-6 text-xl font-medium tracking-tight text-white">
                      Bribe &amp; Equivocation Slasher
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-400">
                      Test both collusion-payload betrayal and double-sign equivocation live on Testnet
                      with atomic treasury freezing.
                    </p>
                  </div>
                  <button
                    onClick={() => navigate("arena")}
                    className="mt-6 inline-flex items-center justify-between border-t border-white/10 pt-4 text-sm font-medium text-white hover:text-slate-300"
                  >
                    <span>Open Betrayal Arena</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex flex-col justify-between rounded-2xl bg-[#0c0e16] p-7 text-white shadow-2xl">
                  <div>
                    <div className="rounded-xl border border-white/10 bg-[#141724] p-5">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>Protocol 25 Native Host</span>
                        <span className="text-sky-400">BN254 G1 MSM</span>
                      </div>
                      <div className="mono mt-3 rounded-lg border border-white/10 bg-[#07080d] px-3 py-2 text-xs text-sky-200">
                        C = s · G + SHA256(addr) · H
                      </div>
                      <div className="mt-4 space-y-2 border-t border-white/10 pt-3.5 text-xs">
                        <div className="flex items-center justify-between rounded-lg bg-white/[0.04] px-3 py-2">
                          <span className="text-slate-300">NUMS Generator H</span>
                          <span className="mono text-amber-300">0 Trapdoor</span>
                        </div>
                        <div className="flex items-center justify-between rounded-lg bg-white/[0.04] px-3 py-2">
                          <span className="text-slate-300">Frontrunner Substitution</span>
                          <span className="mono text-emerald-300">Blocked (#19)</span>
                        </div>
                      </div>
                      <button
                        onClick={() => navigate("solvency")}
                        className="mt-4 w-full rounded-lg bg-white py-2.5 text-xs font-semibold text-[#07080d] transition hover:bg-stone-200"
                      >
                        Inspect BN254 Bounty Ledger
                      </button>
                    </div>
                    <h3 className="mt-6 text-xl font-medium tracking-tight text-white">
                      Unlinkable BN254 Stealth Claims
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-400">
                      Whistleblowers collect 80% of slashed cartel bonds from a fresh zero-history wallet
                      verified by native Protocol 25 multi-scalar multiplication.
                    </p>
                  </div>
                  <button
                    onClick={() => navigate("solvency")}
                    className="mt-6 inline-flex items-center justify-between border-t border-white/10 pt-4 text-sm font-medium text-white hover:text-slate-300"
                  >
                    <span>Inspect BN254 Ledger</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex flex-col justify-between rounded-2xl bg-[#0c0e16] p-7 text-white shadow-2xl">
                  <div>
                    <div className="rounded-xl border border-white/10 bg-[#141724] p-5">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>Mainnet Multisig Telemetry</span>
                        <span className="mono text-emerald-400">Live Horizon</span>
                      </div>
                      <ul className="mt-3.5 space-y-2.5 text-xs text-slate-200">
                        <li className="flex items-center justify-between">
                          <span>Circle USDC Issuer</span>
                          <span className="mono text-amber-300">2 of 4</span>
                        </li>
                        <li className="flex items-center justify-between">
                          <span>Aquarius / SDF / Coinbase</span>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        </li>
                        <li className="flex items-center justify-between">
                          <span>Embeddable Collusion SVG</span>
                          <span className="mono text-sky-300">/api/badge</span>
                        </li>
                      </ul>
                      <button
                        onClick={() => navigate("xray")}
                        className="mt-5 w-full rounded-lg bg-white py-2.5 text-xs font-semibold text-[#07080d] transition hover:bg-stone-200"
                      >
                        Scan any Mainnet Multisig
                      </button>
                    </div>
                    <h3 className="mt-6 text-xl font-medium tracking-tight text-white">
                      Mainnet Collusion-Risk X-Ray
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-400">
                      Compute the exact minimum bribe coalition for any Stellar Mainnet account and generate
                      live README security badges.
                    </p>
                  </div>
                  <button
                    onClick={() => navigate("xray")}
                    className="mt-6 inline-flex items-center justify-between border-t border-white/10 pt-4 text-sm font-medium text-white hover:text-slate-300"
                  >
                    <span>Open Mainnet X-Ray</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Protocol 25 Rust Code Showcase */}
              <div className="mt-16 rounded-2xl bg-[#0c0e16] p-7 text-white shadow-2xl sm:p-9">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-5">
                  <div>
                    <div className="mono text-[11px] uppercase tracking-[0.2em] text-amber-400">
                      Native Protocol 25 BN254 · soroban-sdk 30.1.0
                    </div>
                    <h3 className="mt-1 text-2xl font-medium tracking-tight text-white">
                      {activeSnippet.title}
                    </h3>
                    <p className="mt-1 text-sm text-slate-400">{activeSnippet.desc}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {CODE_SNIPPETS.map((s, idx) => (
                      <button
                        key={s.id}
                        onClick={() => setCodeTab(idx)}
                        className={`rounded-lg px-3 py-1.5 text-xs mono transition ${
                          codeTab === idx
                            ? "bg-white text-[#07080d] font-semibold"
                            : "bg-white/[0.06] text-slate-300 hover:bg-white/12"
                        }`}
                      >
                        {s.id}
                      </button>
                    ))}
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(activeSnippet.code);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1600);
                      }}
                      className="rounded-lg border border-white/15 px-2.5 py-1.5 text-xs mono text-slate-300 hover:text-white inline-flex items-center gap-1"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>
                <pre className="mt-5 overflow-x-auto rounded-xl border border-white/10 bg-[#06070c] p-5 text-xs mono leading-relaxed text-slate-200">
                  <code>{activeSnippet.code}</code>
                </pre>
              </div>
            </div>
          </section>

          <div className="parchment-to-midnight h-20" />
        </div>
      )}

      {view !== "overview" && (
        <main className="mx-auto max-w-6xl px-5 sm:px-6 py-10">
          {view === "arena" && <JudasArenaView state={state} onRefresh={loadState} />}
          {view === "xray" && <MultisigXrayView />}
          {view === "attack" && <JudasAttackLabView />}
          {view === "solvency" && <JudasSolvencyView state={state} />}
        </main>
      )}

      <footer className="border-t border-white/[0.08] bg-[#07080d] py-8 px-6">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <EyeOff className="h-3.5 w-3.5 text-amber-400" />
            <span>JUDAS v3.0 · SEP-40 Oracle Equivocation, JudasMultisigAccount (__check_auth) &amp; BN254 Stealth on Stellar P30</span>
          </div>
          <a
            href={`https://stellar.expert/explorer/testnet/contract/${DEPLOYMENT.contract.contractId}`}
            target="_blank"
            rel="noreferrer"
            className="mono inline-flex items-center gap-1 hover:text-white transition"
          >
            JudasVault ({DEPLOYMENT.contract.wasmSizeBytes} B · P25 BN254)
            <ArrowUpRight className="h-3 w-3" />
          </a>
        </div>
      </footer>
    </div>
  );
}
