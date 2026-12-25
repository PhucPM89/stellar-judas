# JUDAS v3.0 — Engineering & Verification Guide

This repository contains **JUDAS v3.0**, a Stellar Protocol 30 (Soroban SDK `30.1.0`) anti-collusion M-of-N & SEP-40 Oracle Whistleblower Defense protocol consisting of two Soroban smart contracts:
1. **`contracts/judas_vault/`** (`17` exported functions) — Bonded M-of-N committee vaults with:
   - **BN254 G1 Pedersen Stealth Bounties** (`env.crypto().bn254().g1_msm`) paying 80% of slashed cartel bonds to zero-history whistleblower wallets
   - **SEP-40 Oracle Price Equivocation Fraud Proofs** (`betray_oracle_price_equivocation`) — zero synthetic bribe domain; slashes oracle signers who sign conflicting prices at the same timestamp (addressing Stellar's `$10.8M` YieldBlox/Blend oracle attack class)
   - **On-Chain Asymmetric Bribe Instability Calculator** (`compute_bribe_instability`) & fast cross-contract freeze reader (`is_committee_frozen`)
2. **`contracts/judas_account/`** — Native Soroban `CustomAccountInterface` (`__check_auth`) M-of-N Smart Account that performs a live cross-contract freeze check against `JudasVault` on every outgoing transaction, atomically blocking all outgoing spends the millisecond a betrayal or SEP-40 oracle slash triggers.

## Quick Verification Commands

### 1. Run all 32 Rust contract & adversarial tests across both workspace crates
```bash
cargo test --workspace
```

### 2. Build both optimized Protocol 30 Soroban WASM contracts
Requires `stellar-cli >= 30.0.0` and `wasm32v1-none` Rust target:
```bash
stellar contract build
```

### 3. Run zero-key independent live Testnet audit
Verifies cartel betrayal slash, SEP-40 oracle equivocation slash, anonymous BN254 G1 stealth claims, `JudasMultisigAccount::__check_auth` atomic freeze, bribe instability dominance, and `0`-stroop solvency drift without private keys:
```bash
cd scripts && npm install && cd ..
node scripts/verify-live.mjs
```

### 4. Build and run the Next.js web application
```bash
cd web
npm install
npm run build
npm run dev
```

## Notes
- `.secrets.local.json` is gitignored; `scripts/deploy-live.mjs` auto-generates and Friendbot-funds fresh Testnet accounts if absent.
- All deployed Protocol 30 contract IDs and verifiable proof TX hashes are recorded in `deployments/testnet.json` and `web/src/lib/deployment.ts`.

- v5.0 `JudasLsagRing` (`contracts/judas_ring`): `CDDVKI354ITMYFQTWUPFP3Y4P6ALOHT6M5SZJ5LQYDG3PLDIEUOA446W` (Live 1-of-5 BN254-G1 LSAG Ring Veto TX `73cc43d1...`).
- **Verified v5.0 Totals**: 33/33 Rust tests PASS (`30` `judas_vault` + `2` `judas_account` + `1` `judas_ring`) | 13/13 Live Attack Lab PASS | 0 stroops solvency drift | Demo Video: https://youtu.be/AB4Xksg4Skg
