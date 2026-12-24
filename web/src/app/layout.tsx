import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://stellar-judas.vercel.app"),
  title: "JUDAS — Bribe any multisig cartel. Watch one betray them anonymously.",
  description:
    "Cryptographic Anti-Collusion & Bribe-Destroyer for Multisigs, Oracles & Bridges on Stellar Protocol 30 using native BN254 G1 Pedersen Stealth Commitments.",
  openGraph: {
    title: "JUDAS — BN254 Stealth Anti-Collusion on Stellar Protocol 30",
    description:
      "Freeze bribed treasuries, slash 100% of colluding bonds, and pay 80% anonymously via Protocol 25 bn254.g1_msm().",
    images: [{ url: "/poster.jpg", width: 1920, height: 1080, alt: "JUDAS Keynote Poster" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "JUDAS — Cryptographic Anti-Collusion on Stellar P30",
    images: ["/poster.jpg"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#07080d] text-white antialiased selection:bg-amber-400/25 selection:text-white">
        {children}
      </body>
    </html>
  );
}
