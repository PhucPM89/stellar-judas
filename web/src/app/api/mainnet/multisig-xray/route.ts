import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface MultisigPreset {
  id: string;
  label: string;
  category: string;
  address: string;
  note: string;
}

const MULTISIG_PRESETS: MultisigPreset[] = [
  {
    id: "circle-usdc-issuer",
    label: "Circle USDC Issuer (Mainnet)",
    category: "Stablecoin Issuer",
    address: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    note: "Largest regulated stablecoin issuer on Stellar Mainnet — inspect signer quorum & collusion threshold",
  },
  {
    id: "sdf-enterprise",
    label: "SDF Enterprise Fund",
    category: "Foundation",
    address: "GDKIJJIKXLOM2NRMPNQZUUYK24ZPVFC6426GZAEP3KUK6KEJLACCWNMX",
    note: "Stellar Development Foundation treasury account",
  },
  {
    id: "aquarius-issuer",
    label: "Aquarius AQUA Issuer",
    category: "DeFi Governance",
    address: "GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA",
    note: "Flagship Stellar liquidity & rewards governance issuer",
  },
  {
    id: "coinbase-hot",
    label: "Coinbase Stellar Custodian",
    category: "Exchange Custodian",
    address: "GDQP2KPQGKIHYJGXNUIYOMHARUARCA7DJT5FO2FFOOKY3B2WSQHG4W37",
    note: "Major Stellar custodian account",
  },
];

function computeMinBribeCoalition(weights: number[], threshold: number): number {
  if (threshold <= 0) return weights.length > 0 ? 1 : 0;
  const sorted = [...weights].filter((w) => w > 0).sort((a, b) => b - a);
  let sum = 0;
  let count = 0;
  for (const w of sorted) {
    sum += w;
    count++;
    if (sum >= threshold) return count;
  }
  return 0; // locked / unattainable
}

const multisigHorizonCache = new Map<string, { acct: Record<string, unknown>; ts: number }>();

async function fetchHorizonAccount(rawAddr: string): Promise<Record<string, unknown>> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`https://horizon.stellar.org/accounts/${rawAddr}`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(7000),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`Horizon Mainnet returned HTTP ${res.status}`);
      const acct = (await res.json()) as Record<string, unknown>;
      multisigHorizonCache.set(rawAddr, { acct, ts: Date.now() });
      return acct;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  const hit = multisigHorizonCache.get(rawAddr);
  if (hit) return hit.acct;
  throw lastErr instanceof Error ? lastErr : new Error("Horizon Mainnet unreachable");
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const rawAddr = (searchParams.get("address") || MULTISIG_PRESETS[0].address).trim().toUpperCase();
  const bondPerSignerXlm = Math.max(100, Math.min(10_000_000, Number(searchParams.get("bondXlm") || 50000)));
  const whistleblowerPct = Math.max(50, Math.min(95, Number(searchParams.get("whistleblowerPct") || 80)));

  if (!/^G[A-Z2-7]{55}$/.test(rawAddr)) {
    return NextResponse.json({ error: "Invalid Stellar G... public address", presets: MULTISIG_PRESETS }, { status: 400 });
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const acct = (await fetchHorizonAccount(rawAddr)) as any;
    const nativeBal = acct.balances?.find((b: { asset_type: string }) => b.asset_type === "native");
    const xlmBalance = Number(nativeBal?.balance || 0);
    const signers = (acct.signers || [])
      .map((s: { key: string; weight: number; type: string }) => ({
        key: s.key,
        weight: Number(s.weight),
        type: s.type,
      }))
      .filter((s: { weight: number }) => s.weight > 0);

    const medT = Number(acct.thresholds?.med_threshold || 0);
    const highT = Number(acct.thresholds?.high_threshold || 0);
    const weights = signers.map((s: { weight: number }) => s.weight);
    const minBribeMed = computeMinBribeCoalition(weights, medT);
    const minBribeHigh = computeMinBribeCoalition(weights, highT);
    const totalWeight = weights.reduce((a: number, b: number) => a + b, 0);

    // Classic multisig: briber bribes `minBribeMed` signers with zero slashing risk.
    // Judas anti-collusion math: if `k` signers collude, ANY single defector secretly submits their
    // k signatures + BN254 Pedersen Stealth Commitment -> earns `whistleblowerPct%` of `k * bondPerSignerXlm` anonymously!
    const effectiveK = Math.max(2, minBribeMed);
    const totalCartelBondsXlm = effectiveK * bondPerSignerXlm;
    const singleDefectorAnonymousBountyXlm = (totalCartelBondsXlm * whistleblowerPct) / 100;
    const minBribeToBeatJudasXlm = effectiveK * singleDefectorAnonymousBountyXlm;

    const riskTier =
      minBribeMed === 0
        ? "IMMUTABLE_LOCKED"
        : minBribeMed === 1
        ? "SINGLE_KEY_CAPTURE"
        : minBribeMed <= 2
        ? "HIGH_COLLUSION_RISK"
        : "MULTI_PARTY_QUORUM";

    const preset = MULTISIG_PRESETS.find((p) => p.address === rawAddr) || null;

    return NextResponse.json({
      source: "horizon.stellar.org (Stellar Public Mainnet)",
      fetchedAt: new Date().toISOString(),
      address: rawAddr,
      preset,
      presets: MULTISIG_PRESETS,
      xlmBalance,
      signerCount: signers.length,
      totalWeight,
      signers,
      thresholds: {
        low: Number(acct.thresholds?.low_threshold || 0),
        med: medT,
        high: highT,
      },
      minBribeMed,
      minBribeHigh,
      riskTier,
      gameTheory: {
        effectiveCartelSizeK: effectiveK,
        bondPerSignerXlm,
        whistleblowerPct,
        totalCartelBondsXlm,
        singleDefectorAnonymousBountyXlm,
        minBribeToBeatJudasXlm,
        collusionStable: false,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Mainnet scan failed", presets: MULTISIG_PRESETS },
      { status: 500 }
    );
  }
}
