import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "JUDAS — Cryptographic Anti-Collusion & Bribe-Destroyer on Stellar Protocol 30",
  description:
    "Break multisig & oracle bribery using Protocol 25 native BN254 G1 Pedersen Stealth Whistleblowing on Stellar Soroban.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased selection:bg-amber-500/30 selection:text-amber-100">
        {children}
      </body>
    </html>
  );
}
