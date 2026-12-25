# JUDAS v2.0 — SEP-40 Oracle Equivocation Defense, Native Anti-Collusion Multisig (__check_auth) & BN254 G1 Stealth Bounties on Stellar Protocol 30

**Live Production App:** https://stellar-judas.vercel.app  
**Demo Video:** https://youtu.be/RjVtZexRVtY  
**GitHub Repository:** https://github.com/PhucPM89/stellar-judas  
**Live Protocol 30 Contracts:**
- `JudasVault v2.0` (`28,856 B` WASM · 17 fns): `CAQOA5G6K7GSCDFS3YCSICNBOUYX2CT5RVWIJAOBLBGCJUCICYJK6JQR`
- `JudasMultisigAccount v2.0` (`6,391 B` WASM · `CustomAccountInterface::__check_auth`): `CCVG4MH7LROR2JIYBDTRCB7UF7HF24VJQEXVC5NP3V77G6UXDHJH55YY`

## Problem Statement
M-of-N multisigs, bridges, and SEP-40 oracle committees fail catastrophically under covert bribery or single-oracle price manipulation (such as Stellar's $10.8M YieldBlox/Blend oracle exploit). Standard multisigs offer zero incentive for a bribed participant to blow the whistle safely and anonymously.

## Architecture & First-Principles Breakthrough (JUDAS v2.0)
1. **SEP-40 Oracle Price Equivocation Fraud Proofs (`betray_oracle_price_equivocation`):** Zero synthetic bribe strings — real SEP-40 oracle signers who sign two conflicting prices (`price_a != price_b`) for the same `(asset_code, timestamp)` lose 100% of their bond immediately, locking 80% behind a **Protocol 25 BN254 G1 Pedersen Stealth Commitment** (`env.crypto().bn254().g1_msm`).
2. **Native Soroban `JudasMultisigAccount` (`CustomAccountInterface::__check_auth`):** Enforces `2 <= M <= N <= 12` Ed25519 quorum authentication and executes live cross-contract `is_committee_frozen(committee_id)` checks on every outgoing transaction — atomically blocking ALL outgoing spends (`FrozenByBetrayal`) the millisecond betrayal or SEP-40 equivocation triggers.
3. **On-Chain Asymmetric Bribe Instability (`compute_bribe_instability`):** Proves mathematically when `0.80 × M × bond > bribe_per_signer` so defection is the unique dominant strategy.

## Verified Live Protocol 30 Testnet Proofs
- **Cartel Betrayal + Treasury Freeze (Ledger `#6432791`):** `https://stellar.expert/explorer/testnet/tx/ad34266f3c578316fe009e9467cfc348c518f384bf3153db6ce8aeedd54b362a`
- **Anonymous Whistleblower BN254 G1 Stealth Claim — 16.00 XLM (Ledger `#6432792`):** `https://stellar.expert/explorer/testnet/tx/7cc25f779d9dde8e2b0d073b62452282593b5090c3c153b28047cf5da977fd4c`
- **LIVE SEP-40 Oracle Price Equivocation Slash + Atomic `JudasMultisigAccount` Freeze (Ledger `#6432797`):** `https://stellar.expert/explorer/testnet/tx/f97967bd832adc4d4caf01abd40fcd303a5ac098dfdba41319e68c93ca696715`
- **Anonymous Oracle Whistleblower BN254 G1 Stealth Claim — 6.40 XLM (Ledger `#6432798`):** `https://stellar.expert/explorer/testnet/tx/4b9e9ab8aef7dbcf1ac257458d18198ddbb1b073b0111cd39b89f1f28a28face`

## Verification Suite
- `cargo test --workspace` -> **24/24 PASS** across 2 crates (`0` warnings)
- `cd scripts && npm install && cd .. && node scripts/verify-live.mjs` -> **100% PASS** (`0` stroops solvency drift, `JudasMultisigAccount` atomic freeze = `true`)
- Live Web App (`https://stellar-judas.vercel.app`) -> Interactive Betrayal Arena, Mainnet Multisig X-Ray, **9/9 Live On-Chain Attack Lab**, and BN254 Solvency Auditor
