# JUDAS — DoraHacks Submission Pack (Stellar Hacks: Full Orbit)

## BUIDL Name
JUDAS

## Vision / Tagline (<= 256 chars)
Cryptographic Anti-Collusion & Bribe-Destroyer for Multisigs, Oracles & Bridges on Stellar Protocol 30: any bribed signer can betray the cartel, freeze the treasury, slash 100% of bonds, and claim 80% anonymously via native BN254 G1 Pedersen Stealth Commitments.

## Live Demo URL
https://stellar-judas.vercel.app

## GitHub Repository
https://github.com/PhucPM89/stellar-judas

## Demo Video (Unlisted YouTube)
https://youtu.be/RjVtZexRVtY

## Project Description (Markdown)
### First-Principles Breakthrough: Unstable Bribe Cartels
Every M-of-N multisig, cross-chain bridge, and price oracle dies silently to covert bribery. Naive slashing fails because a whistleblower must expose their identity to collect a reward, inviting retaliation.

**JUDAS** makes bribery mathematically irrational using **Protocol 25 Native `BN254` Elliptic-Curve Cryptography** on Stellar Protocol 30:

1. **Bonded M-of-N Committee (`create_committee`)**: Each of the `N` signers locks a slashable XLM bond alongside the protected treasury.
2. **Self-Incriminating Betrayal (`betray_collusion` / `betray_equivocation`)**: Any single conspirator submits off-chain colluding Ed25519 signatures (or double-signed conflicting `EPOCH_VOTE` oracle signatures requiring zero special bribe domain) together with an **information-theoretically hiding BN254 G1 Pedersen Commitment**:
   `C = secret * G + SHA-256(fresh_recipient) * H`
   (where `H` is a Nothing-Up-My-Sleeve BN254 G1 generator with unknown discrete log, verified on-chain via `env.crypto().bn254().g1_is_on_curve()`).
   - Freezes the multisig treasury immediately (`FrozenByBetrayal`).
   - Slashes **100% of every colluding signer's bond**.
   - Locks **80%** for the anonymous whistleblower and pays **20%** to victim recovery.
3. **Frontrun-Proof Unlinkable Claim (`claim_anonymous_bounty`)**: Later, from a brand-new zero-history Stellar address, the whistleblower reveals `(secret, fresh_recipient)`. Native Protocol 25 `bn254().g1_msm()` verifies the opening on-chain and pays out `80%` — **the briber NEVER learns which signer betrayed them**, and mempool frontrunners cannot substitute their address.

### Live Verifiable Proofs on Stellar Protocol 30 Testnet & Public Mainnet
- **Live Web App (Betrayal Arena + Mainnet Multisig X-Ray):** https://stellar-judas.vercel.app
- **1080p Demo Video (Unlisted YouTube):** https://youtu.be/RjVtZexRVtY
- **Source Code (MIT · 16/16 Rust Tests):** https://github.com/PhucPM89/stellar-judas
- **`JudasVault` Contract (`23,049 B` · 13 exported fns · Protocol 25 BN254):** `CCIIMSQKGQJA4HWRGYIFZYMRNK7YM3BUA4YHY44DDN2MSOWB7MDF4ZWE`
- **Genesis Betrayal (#1):** `b239b13746088122c6749792511e16e23108b473d620e982720401b1a151aa36` (`30.00 XLM` Treasury Frozen, `20.00 XLM` Cartel Slashed, `16.00 XLM` Locked in BN254 Stealth Commitment)
- **Anonymous BN254 G1 MSM Claim (#1):** `e4e0bbdadf9bc44dee48d83467947e48e7a4e66a567d868dbe7c5bce6d386cd5` (`+16.00 XLM` paid to unlinkable zero-history wallet)
- **Oracle Double-Sign Equivocation Slash (#2):** `cd724590cb00dd25e40af4eeb682a7ca3edb008af7656330a09a65185cfda035` (`5.00 XLM` slashed, `4.00 XLM` Stealth Bounty)
- **Live Vault Solvency:** `100% SOLVENT` (`173.00 XLM` accounted · `90.00 XLM` treasury protected · `28.00 XLM` BN254 stealth claims paid · `0` stroops drift)
- **16/16 Rust Unit & Adversarial Tests PASS · 7/7 Live On-Chain Attack Lab Guards · Live Stellar Mainnet Multisig X-Ray (Circle USDC 2-of-4, SDF, Aquarius, Coinbase).**

### Independent Zero-Key Verification (30 Seconds)
```bash
git clone https://github.com/PhucPM89/stellar-judas.git
cd stellar-judas
cargo test --workspace              # 16/16 Rust unit & adversarial tests (0 warnings)
cd scripts && node verify-live.mjs  # Zero-key live Protocol 30 Testnet audit
```
