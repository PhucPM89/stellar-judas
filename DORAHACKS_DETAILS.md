# JUDAS v3.0 — Zero-Trace BN254-G1 Schnorr Relayer Stealth Bounties, YieldBlox EWMA Outlier Circuit-Breaker & Native Anti-Collusion Multisig on Stellar Protocol 30

**Live Production App:** https://stellar-judas.vercel.app  
**Demo Video:** https://youtu.be/AB4Xksg4Skg  
**GitHub Repository:** https://github.com/PhucPM89/stellar-judas  
**Live Protocol 30 Contracts:**
- `JudasVault v3.0` (`40,931 B` WASM · 25 fns): `CDFNGNTPKDOAEE4ME4J3WM5UTJBSVA333FEWOTPVXFRB5ROKHAYI2UEE`
- `JudasMultisigAccount v3.0` (`6,391 B` WASM · `CustomAccountInterface::__check_auth`): `CBRCKKARRU3MAYMW4FEBESSNFTD5J6CG4IGFH5UBGS34PCLJHO2Z2KXL`

## Problem Statement
M-of-N multisigs, bridges, and SEP-40 oracle committees fail catastrophically under covert bribery or single-price oracle manipulation (such as Stellar's $10.8M YieldBlox/Blend exploit, where the oracle reported ONE manipulated price without ever equivocating). Meanwhile, naive on-chain whistleblower bounties leak secret preimages in the mempool (allowing MEV bots to front-run and steal rewards) and expose the whistleblower's gas-funding account.

## Architecture & First-Principles Breakthroughs (JUDAS v3.0)
1. **Front-Run-Proof, Relayer-Sponsored Zero-Trace BN254-G1 Schnorr Claim (`claim_bounty_schnorr_relayed`):** Whistleblowers lock ONLY stealth public key `P = s·G1` without revealing any recipient upfront. Later, they sign a Fiat-Shamir Schnorr Proof-of-Knowledge `(R, z)` binding `(network_id, contract, bounty_id, recipient, relayer, relayer_fee, P, R)` verified natively via **Protocol 25 `bn254().g1_mul` + `g1_add`** (`z·G1 == R + e·P`). Secret `s` NEVER enters the mempool, MEV bots cannot swap `recipient`, and ANY public relayer pays gas so the whistleblower receives funds at a brand-new 0-XLM address with zero on-chain link!
2. **YieldBlox $10.8M Killer — Autonomous Single-Price Oracle Outlier & EWMA Circuit-Breaker (`betray_oracle_outlier`, `get_safe_oracle_price`):** Even if a compromised oracle NEVER equivocates (only signs ONE 98x fake price), any watchtower submits that single Ed25519-signed SEP-40 attestation -> contract proves signature + EWMA deviation breach -> slashes 100% of bond, trips circuit breaker (DeFi consumers fail closed automatically), freezes linked multisig smart accounts, and locks 80% in a BN254-G1 Schnorr stealth bounty!
3. **SEP-40 Oracle Price Equivocation + Native `JudasMultisigAccount::__check_auth` Atomic Freeze:** Cross-contract `is_committee_frozen(committee_id)` atomically blocks all outgoing M-of-N spends (`2 <= M <= N <= 12`) the exact ledger betrayal triggers.

## Verified Live Protocol 30 Testnet Proofs
- **v3.0 LIVE YieldBlox Single-Price Outlier Slash (BLND/USDC `$10.00 = 98x` EWMA -> Circuit-Breaker Tripped, Ledger `#6433312`):** `https://stellar.expert/explorer/testnet/tx/07fc4b0cd322b43af4d66545f20fcffad2e42949f24a7a3f7bcd3f517cc53626`
- **v3.0 LIVE Front-Run-Proof Relayer-Sponsored BN254-G1 Schnorr Claim (7.80 XLM Recipient + 0.20 XLM Relayer, 0 Secret On-Chain, Ledger `#6433313`):** `https://stellar.expert/explorer/testnet/tx/1015e0e3e3365a8c2cbc47b5a163ffda43e0510254d96ee0b29cabd8038f5bcc`
- **LIVE SEP-40 Oracle Price Equivocation Slash + Atomic `JudasMultisigAccount` Freeze (Ledger `#6433306`):** `https://stellar.expert/explorer/testnet/tx/a08f9cc0e6211aa614b04fdb32069d4b3e809c938806c513ce832b833d9cc03c`
- **Cartel Betrayal + Treasury Freeze (Ledger `#6433300`):** `https://stellar.expert/explorer/testnet/tx/45bc23b222e3189edbdcd9685a9ccd917dbb5028ff4c5ede8825963076ec3557`
- **Anonymous BN254 G1 MSM Claim — 16.00 XLM (Ledger `#6433301`):** `https://stellar.expert/explorer/testnet/tx/8ed1534cd7804f2133e5eb202291f1bb9fccd7f9bf706bbce3a21a902f6e9625`

## Verification Suite
- `cargo test --workspace` -> **32/32 PASS** across 2 crates (`0` warnings)
- `cd scripts && npm install && cd .. && node scripts/verify-live.mjs` -> **100% PASS** (`0` stroops solvency drift, `151.00/151.00 XLM`, `JudasMultisigAccount` freeze = `true`)
- Live Web App (`https://stellar-judas.vercel.app`) -> Interactive Betrayal Arena, Mainnet Multisig X-Ray, **11/11 Live On-Chain Attack Lab**, and BN254 Solvency Auditor


## v5.0 Native Protocol 25 BN254-G1 LSAG Linkable Ring Signature & Anti-Dark-DAO Quarantine (`contracts/judas_ring`)
- **Contract ID**: `CDDVKI354ITMYFQTWUPFP3Y4P6ALOHT6M5SZJ5LQYDG3PLDIEUOA446W` (31,376 B optimized WASM)
- **First BN254-G1 LSAG Ring Signature on Stellar**: Defeats Ari Juels / Phil Daian Dark DAOs (zero off-chain bribe receipts!) by letting ANY 1 of N committee insiders anonymously veto a quarantined drain via native `bn254.g1_msm` LSAG ring proof + Linkable Key Image anti-double-griefing.
- **Live 1-of-5 Ring Veto & Cartel Slash**: TX `f89e214ae0009c517022314b2f71da31a38cb20b723c0ba0c59c3ce3443c5aae` (Ledger `#6436558`, `0.0071 XLM` fee) ? saved 80 XLM treasury, slashed 50 XLM bond, 0 insider identity leaked.
- **Totals**: 33/33 Rust tests PASS | 13/13 Live Attack Lab PASS | 3 Live Contracts | 0 stroops drift.
