"use client";

import { useEffect, useState } from "react";
import { Users, RefreshCw, ExternalLink, Copy, Check, ShieldAlert } from "lucide-react";

interface XrayData {
  address: string;
  preset: { id: string; label: string; category: string; address: string; note: string } | null;
  presets: { id: string; label: string; category: string; address: string; note: string }[];
  xlmBalance: number;
  signerCount: number;
  totalWeight: number;
  signers: { key: string; weight: number; type: string }[];
  thresholds: { low: number; med: number; high: number };
  minBribeMed: number;
  minBribeHigh: number;
  riskTier: string;
  gameTheory: {
    effectiveCartelSizeK: number;
    bondPerSignerXlm: number;
    whistleblowerPct: number;
    totalCartelBondsXlm: number;
    singleDefectorAnonymousBountyXlm: number;
    minBribeToBeatJudasXlm: number;
  };
}

function fmt(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return v.toFixed(1);
}

export default function MultisigXrayView() {
  const [address, setAddress] = useState("GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN");
  const [bondXlm, setBondXlm] = useState(50000);
  const [data, setData] = useState<XrayData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function scan(addr: string, bond: number) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/mainnet/multisig-xray?address=${encodeURIComponent(addr)}&bondXlm=${bond}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scan failed");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    scan(address, bondXlm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const badgeSrc = data
    ? `/api/badge/${data.address}?k=${data.minBribeMed}&n=${data.signerCount}`
    : `/api/badge/${address}?k=1&n=1`;

  return (
    <div className="space-y-6">
      <div className="judas-card p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-[0.2em] text-amber-400 mb-2">
              <Users className="w-3.5 h-3.5" />
              Live Stellar Public Mainnet Multisig Telemetry (horizon.stellar.org)
            </div>
            <h2 className="text-2xl font-bold text-white tracking-tight">
              Mainnet Multisig Collusion-Risk X-Ray
            </h2>
            <p className="text-sm text-slate-400 mt-1 max-w-2xl">
              Audit real Stellar Mainnet issuers &amp; foundation multisigs. Measure the exact minimum bribe coalition size <code className="text-amber-300">k</code> required to hijack medium/high thresholds — and how JUDAS bonds shatter cartel stability.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <label className="text-xs font-mono text-slate-400 whitespace-nowrap">
              Signer Bond: <span className="text-amber-300 font-bold">{fmt(bondXlm)} XLM</span>
            </label>
            <input
              type="range"
              min={10000}
              max={500000}
              step={10000}
              value={bondXlm}
              onChange={(e) => {
                const v = Number(e.target.value);
                setBondXlm(v);
                scan(address, v);
              }}
              className="w-28 accent-amber-400 cursor-pointer"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mb-4">
          {(data?.presets || [
            { id: "circle-usdc-issuer", label: "Circle USDC Issuer (Mainnet)", address: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" },
            { id: "sdf-enterprise", label: "SDF Enterprise Fund", address: "GDKIJJIKXLOM2NRMPNQZUUYK24ZPVFC6426GZAEP3KUK6KEJLACCWNMX" },
            { id: "aquarius-issuer", label: "Aquarius AQUA Issuer", address: "GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA" },
            { id: "coinbase-hot", label: "Coinbase Stellar Custodian", address: "GDQP2KPQGKIHYJGXNUIYOMHARUARCA7DJT5FO2FFOOKY3B2WSQHG4W37" },
          ]).map((p) => (
            <button
              key={p.id}
              onClick={() => {
                setAddress(p.address);
                scan(p.address, bondXlm);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                address === p.address
                  ? "bg-amber-500/20 border-amber-400/60 text-amber-200"
                  : "bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-600"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            scan(address, bondXlm);
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Paste any Stellar Mainnet G... multisig address"
            className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-amber-400/60"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2.5 rounded-lg bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Scan Multisig Quorum
          </button>
        </form>

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs font-mono text-rose-200">
            {error}
          </div>
        )}
      </div>

      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 judas-card p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-widest text-slate-400">
                  {data.preset ? `${data.preset.category} · ${data.preset.label}` : "Stellar Mainnet Account"}
                </div>
                <div className="text-3xl font-bold font-mono text-white mt-1">
                  {data.minBribeMed === 0 ? "Locked" : `${data.minBribeMed} of ${data.signerCount}`}{" "}
                  <span className="text-base font-normal text-slate-400">min bribe coalition (Med)</span>
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-1 break-all">{data.address}</div>
              </div>
              <span className="px-3 py-1 rounded-full text-[11px] font-mono font-bold bg-amber-500/15 border border-amber-400/50 text-amber-200 whitespace-nowrap">
                {data.riskTier.replaceAll("_", " ")}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800">
                <div className="text-[11px] font-mono text-slate-500">ACTIVE SIGNERS</div>
                <div className="text-xl font-bold font-mono text-white mt-1">{data.signerCount}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800">
                <div className="text-[11px] font-mono text-slate-500">THRESHOLDS (L/M/H)</div>
                <div className="text-xl font-bold font-mono text-amber-300 mt-1">
                  {data.thresholds.low}/{data.thresholds.med}/{data.thresholds.high}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800">
                <div className="text-[11px] font-mono text-slate-500">NATIVE XLM</div>
                <div className="text-xl font-bold font-mono text-sky-300 mt-1">{fmt(data.xlmBalance)}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-rose-950/25 border border-rose-500/35">
                <div className="text-[11px] font-mono uppercase text-rose-400 mb-1">Classic Unbonded Multisig</div>
                <div className="text-2xl font-bold font-mono text-rose-300">0 XLM Slashed</div>
                <div className="text-xs text-slate-400 mt-1">
                  Briber pays {data.gameTheory.effectiveCartelSizeK} signers silently with zero cryptographic penalty or whistleblower incentive.
                </div>
              </div>
              <div className="p-4 rounded-xl bg-sky-950/25 border border-sky-400/40">
                <div className="text-[11px] font-mono uppercase text-sky-400 mb-1">JUDAS BN254 Anti-Collusion</div>
                <div className="text-2xl font-bold font-mono text-sky-300">
                  +{fmt(data.gameTheory.singleDefectorAnonymousBountyXlm)} XLM
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  Instant anonymous bounty for the 1st defector (80% of {fmt(data.gameTheory.totalCartelBondsXlm)} XLM cartel bonds)!
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs text-slate-400 font-mono">
              <span>
                Min Bribe Required to Beat Defection:{" "}
                <strong className="text-amber-300">{fmt(data.gameTheory.minBribeToBeatJudasXlm)} XLM</strong>
              </span>
              <a
                href={`https://stellar.expert/explorer/public/account/${data.address}`}
                target="_blank"
                rel="noreferrer"
                className="text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
              >
                Stellar Expert <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          <div className="lg:col-span-5 judas-card p-6 flex flex-col justify-between space-y-5">
            <div>
              <div className="flex items-center justify-between mb-3">
                <div className="text-xs font-mono uppercase tracking-widest text-slate-400 inline-flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                  Live Embeddable Collusion Badge
                </div>
                <button
                  onClick={() => {
                    const origin = typeof window !== "undefined" ? window.location.origin : "";
                    navigator.clipboard?.writeText(`![JUDAS Anti-Collusion Badge](${origin}/api/badge/${data.address})`);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="text-[11px] font-mono text-slate-300 hover:text-white inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 border border-slate-800"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  {copied ? "Copied MD" : "Copy Markdown"}
                </button>
              </div>
              <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950 p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={badgeSrc} alt="JUDAS Live Collusion Badge" className="w-full h-auto rounded-lg" />
              </div>
            </div>

            <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-4">
              <div className="text-[11px] font-mono uppercase tracking-widest text-slate-400 mb-2">
                Live Signer Weight Breakdown ({data.signers.length})
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto text-[11px] font-mono">
                {data.signers.slice(0, 8).map((s, idx) => (
                  <div key={`${s.key}-${idx}`} className="flex items-center justify-between py-1 border-b border-slate-800/70">
                    <span className="text-slate-300">
                      {s.key.slice(0, 8)}…{s.key.slice(-6)}
                    </span>
                    <span className="text-amber-300 font-bold">weight={s.weight}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
