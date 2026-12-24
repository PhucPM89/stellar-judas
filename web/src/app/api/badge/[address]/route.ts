import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ address: string }> }
) {
  const { address } = await context.params;
  const addr = (address || "").trim().toUpperCase();
  const { searchParams } = new URL(req.url);
  const kHint = Number(searchParams.get("k") || "NaN");
  const nHint = Number(searchParams.get("n") || "NaN");

  let minK = Number.isFinite(kHint) ? kHint : 1;
  let totalN = Number.isFinite(nHint) ? nHint : 1;

  if (!Number.isFinite(kHint) && /^G[A-Z2-7]{55}$/.test(addr)) {
    try {
      const res = await fetch(`https://horizon.stellar.org/accounts/${addr}`, {
        headers: { Accept: "application/json" },
        next: { revalidate: 60 },
      });
      if (res.ok) {
        const acct = await res.json();
        const signers = (acct.signers || []).filter((s: { weight: number }) => Number(s.weight) > 0);
        totalN = signers.length;
        const med = Number(acct.thresholds?.med_threshold || 0);
        const weights = signers.map((s: { weight: number }) => Number(s.weight)).sort((a: number, b: number) => b - a);
        let sum = 0;
        let cnt = 0;
        for (const w of weights) {
          sum += w;
          cnt++;
          if (sum >= med) break;
        }
        minK = med <= 0 ? 1 : sum >= med ? cnt : 0;
      }
    } catch {
      // keep fallback
    }
  }

  const shortAddr = addr.length > 14 ? `${addr.slice(0, 6)}...${addr.slice(-6)}` : addr || "STELLAR";
  const accent = minK <= 1 ? "#F43F5E" : minK <= 2 ? "#F5B700" : "#38BDF8";
  const badgeLabel =
    minK === 0 ? "LOCKED QUORUM" : minK === 1 ? "1-KEY CAPTURE RISK" : `${minK}-OF-${totalN} BRIBE COALITION`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="140" viewBox="0 0 520 140" fill="none">
  <rect width="520" height="140" rx="14" fill="#080A10" stroke="#1E293B" stroke-width="1.5"/>
  <rect x="0" y="0" width="6" height="140" rx="3" fill="${accent}"/>
  <text x="24" y="30" fill="#94A3B8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" letter-spacing="1.5">JUDAS · ANTI-COLLUSION X-RAY BADGE</text>
  <rect x="330" y="14" width="172" height="22" rx="11" fill="#111827" stroke="${accent}" stroke-opacity="0.6"/>
  <text x="416" y="29" text-anchor="middle" fill="${accent}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="9.5" font-weight="700">${badgeLabel}</text>
  <text x="24" y="58" fill="#F8FAFC" font-family="ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="700">${shortAddr}</text>
  <text x="24" y="88" fill="#64748B" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11">MIN BRIBE COALITION</text>
  <text x="24" y="112" fill="${accent}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="18" font-weight="700">${minK} OF ${totalN} SIGNERS</text>
  <line x1="258" y1="74" x2="258" y2="120" stroke="#1E293B" stroke-width="1"/>
  <text x="276" y="88" fill="#64748B" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11">JUDAS BN254 STEALTH SHIELD</text>
  <text x="276" y="112" fill="#38BDF8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="17" font-weight="700">80% ANON BETRAYAL</text>
</svg>`;

  return new NextResponse(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=30",
    },
  });
}
