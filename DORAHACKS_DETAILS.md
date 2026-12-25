# JUDAS v5.0 — First Native Protocol 25 BN254-G1 LSAG Ring Whistleblower & Anti-Dark-DAO Quarantine on Stellar

> **"Turn every bribed multisig & Dark DAO into a hair-trigger trap — where 1 honest insider vetoes anonymously via 1-of-5 BN254-G1 LSAG Ring Signatures and leaks ZERO identity."**

- **Live Production App:** https://stellar-judas.vercel.app
- **Demo Video (1080p Toret Dynamic Walkthrough):** https://youtu.be/AB4Xksg4Skg
- **GitHub Repository:** https://github.com/PhucPM89/stellar-judas
- **Verified Proof Totals:** **33/33** Rust unit tests PASS (`0` warnings) · **13/13** Live Attack Lab PASS · **3** Live Protocol 30 Contracts · **0 stroops** solvency drift

---

## v5.0 First-Principles Breakthroughs (Red-Team Hardened)

1. **First Native Protocol 25 `BN254-G1` Linkable Spontaneous Anonymous Group (`LSAG`) Ring Signature Whistleblower (`contracts/judas_ring`):**
   - Contract `JudasLsagRing` (`CDDVKI354ITMYFQTWUPFP3Y4P6ALOHT6M5SZJ5LQYDG3PLDIEUOA446W`, `31,376 B` optimized WASM).
   - Defeats Ari Juels / Phil Daian **Dark DAOs** (smart-contract bribes leaving ZERO off-chain chat receipts!). Large treasury spends enter a mandatory pre-execution quarantine; ANY 1 of `N` bonded insiders fires a relayer-sponsored **1-of-N `BN254-G1` LSAG Ring Veto** verified natively via `bn254.g1_msm` — mathematically proving an insider defected while leaking **ZERO identity**, with Linkable Key Image `I = x_i · H_p(P_i)` blocking double-griefing.
   - **Red-Team Hardened:** On-curve BN254 validation + duplicate ring-key rejection, `key_image` bound directly into the LSAG challenge hash, canonical `< r` non-zero `Fr` scalar checks, authorized `proposer_admin` gating, solvency checks in `execute_clean_spend`, and `rescue_frozen_treasury` for guardian recovery.
   - **Live On-Chain Proof (Ledger `#6436842`):** 1-of-5 Relayer-Sponsored LSAG Ring Veto & Cartel Slash for **`0.00718 XLM`** (`minResourceFee = 71,829 stroops`) — saved **80 XLM** treasury, slashed **50 XLM** cartel bond, **0** insider identity leaked — TX [`f89e214a...3c5aae`](https://stellar.expert/explorer/testnet/tx/f89e214ae0009c517022314b2f71da31a38cb20b723c0ba0c59c3ce3443c5aae).
2. **Front-Run-Proof, Relayer-Sponsored Zero-Trace BN254-G1 Schnorr Stealth Claims (`JudasVault`):**
   - Contract `JudasVault` (`CDFNGNTPKDOAEE4ME4J3WM5UTJBSVA333FEWOTPVXFRB5ROKHAYI2UEE`, `40,931 B`) + `JudasMultisigAccount` (`CBRCKKARRU3MAYMW4FEBESSNFTD5J6CG4IGFH5UBGS34PCLJHO2Z2KXL`, `6,391 B` `CustomAccountInterface::__check_auth`).
   - Whistleblowers lock ONLY stealth pubkey `P = s·G1`, then claim at a brand-new 0-XLM address via Fiat-Shamir Schnorr `(R, z)` (`z·G1 == R + e·P`) relayed by any third party — zero secret preimage ever touches the mempool.
3. **YieldBlox $10.8M Killer — Single-Price SEP-40 Oracle Outlier & EWMA Circuit-Breaker:**
   - Even if a compromised oracle NEVER equivocates (only signs ONE 98× fake price), any watchtower submits that single Ed25519 attestation to slash 100% of bond, trip the EWMA circuit breaker, and atomically freeze linked `JudasMultisigAccount` signers.

## Additional Verified Live Protocol 30 Testnet Proofs
- **LIVE YieldBlox Single-Price Outlier Slash (BLND/USDC `$10.00 = 98x` EWMA, Ledger `#6433312`):** https://stellar.expert/explorer/testnet/tx/07fc4b0cd322b43af4d66545f20fcffad2e42949f24a7a3f7bcd3f517cc53626
- **LIVE Front-Run-Proof Relayer-Sponsored BN254-G1 Schnorr Claim (7.80 XLM + 0.20 XLM Relayer, Ledger `#6433313`):** https://stellar.expert/explorer/testnet/tx/1015e0e3e3365a8c2cbc47b5a163ffda43e0510254d96ee0b29cabd8038f5bcc
- **LIVE SEP-40 Oracle Equivocation Slash + Atomic `JudasMultisigAccount` Freeze (Ledger `#6433306`):** https://stellar.expert/explorer/testnet/tx/a08f9cc0e6211aa614b04fdb32069d4b3e809c938806c513ce832b833d9cc03c

## Verification Suite
- `cargo test --workspace` → **33/33 PASS** (`30` `judas_vault` + `2` `judas_account` + `1` `judas_ring`, `0` warnings)
- Live Production Attack Lab (`https://stellar-judas.vercel.app`) → **13/13 PASS** (`0` exploits succeeded)
- Exact Solvency Invariant → **`151.00 / 151.00 XLM`** (`JudasVault`) & **`100.00 / 100.00 XLM`** (`JudasLsagRing`), **`0` stroops drift**
