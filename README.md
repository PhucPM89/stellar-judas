# JUDAS v3.0 — SEP-40 Oracle Equivocation Defense, Native Anti-Collusion Multisig (`__check_auth`) & BN254 G1 Stealth Whistleblower Protocol on Stellar Protocol 30

**Live Production App:** [https://stellar-judas.vercel.app](https://stellar-judas.vercel.app)  
**Keynote Demo Video:** [https://youtu.be/AB4Xksg4Skg](https://youtu.be/AB4Xksg4Skg)  
**Live Protocol 30 Contracts:**
- **JudasVault v2.0 (`28,856 B`, 17 fns):** [`CDFNGNTPKDOAEE4ME4J3WM5UTJBSVA333FEWOTPVXFRB5ROKHAYI2UEE`](https://stellar.expert/explorer/testnet/contract/CDFNGNTPKDOAEE4ME4J3WM5UTJBSVA333FEWOTPVXFRB5ROKHAYI2UEE)
- **JudasMultisigAccount v2.0 (`6,391 B`, `CustomAccountInterface::__check_auth`, `MAX_SIGNERS=12`):** [`CBRCKKARRU3MAYMW4FEBESSNFTD5J6CG4IGFH5UBGS34PCLJHO2Z2KXL`](https://stellar.expert/explorer/testnet/contract/CBRCKKARRU3MAYMW4FEBESSNFTD5J6CG4IGFH5UBGS34PCLJHO2Z2KXL)

---

## Core Architecture (2 Deployed Protocol 30 Contracts)

1. **SEP-40 Oracle Price Equivocation Fraud Proofs (`betray_oracle_price_equivocation`):** Real SEP-40 oracle signers signing two conflicting prices (`price_a != price_b`) for the same `(asset_code, timestamp)` lose **100%** of their bond immediately, locking **80%** behind a **Protocol 25 BN254 G1 Pedersen Stealth Commitment** (`env.crypto().bn254().g1_msm`).
2. **Native Soroban Anti-Collusion Smart Account (`JudasMultisigAccount::__check_auth`):** Enforces M-of-N Ed25519 quorum authentication (`2 <= M <= N <= 12`) AND executes live cross-contract `is_committee_frozen(committee_id)` checks on every outgoing transaction — blocking all outgoing spends atomically (`JudasAccountError::FrozenByBetrayal`) on betrayal.
3. **Cartel Betrayal + Unlinkable BN254 G1 Stealth Claims + Asymmetric Bribe Instability (`compute_bribe_instability`):** Proves mathematically when `0.80 × M × bond > bribe_per_signer`.

---

## Live Protocol 30 Testnet Proof Receipts

| Proof | Ledger | Stellar Expert TX |
| --- | --- | --- |
| **Committee #1:** Cartel betrayal freezes `30 XLM` treasury & slashes `20 XLM` bonds | `#6432791` | [`ad34266f...4b362a`](https://stellar.expert/explorer/testnet/tx/ad34266f3c578316fe009e9467cfc348c518f384bf3153db6ce8aeedd54b362a) |
| **Committee #1:** Anonymous whistleblower claims `16.00 XLM` via native BN254 G1 MSM | `#6432792` | [`7cc25f77...77fd4c`](https://stellar.expert/explorer/testnet/tx/7cc25f779d9dde8e2b0d073b62452282593b5090c3c153b28047cf5da977fd4c) |
| **v2.0 Committee #2:** Live **SEP-40 Oracle Price Equivocation** (`BLND/USDC $0.14` vs `$14.00`) slashes bond & **atomically freezes `JudasMultisigAccount`**! | `#6432797` | [`f97967bd...696715`](https://stellar.expert/explorer/testnet/tx/f97967bd832adc4d4caf01abd40fcd303a5ac098dfdba41319e68c93ca696715) |
| **v2.0 Committee #2:** Anonymous oracle whistleblower claims `6.40 XLM` via BN254 G1 Pedersen opening | `#6432798` | [`4b9e9ab8...28face`](https://stellar.expert/explorer/testnet/tx/4b9e9ab8aef7dbcf1ac257458d18198ddbb1b073b0111cd39b89f1f28a28face) |

---

## Independent Clone & Verify (Zero Private Keys Required)

```bash
# 1. Run all 32 Rust contract & adversarial tests across both crates (0 warnings)
cargo test --workspace

# 2. Build both optimized Protocol 30 Soroban WASMs
stellar contract build

# 3. Audit live Testnet state, SEP-40 slash, JudasMultisigAccount freeze & 0-stroop solvency drift
cd scripts && npm install && cd ..
node scripts/verify-live.mjs

# 4. Launch the interactive Next.js dashboard
cd web && npm install && npm run build && npm run dev
```

See [`AGENTS.md`](./AGENTS.md) for machine-readable verification instructions.


## v5.0 Native Protocol 25 BN254-G1 LSAG Linkable Ring Signature & Anti-Dark-DAO Quarantine (`contracts/judas_ring`)
- **Contract ID**: `CDDVKI354ITMYFQTWUPFP3Y4P6ALOHT6M5SZJ5LQYDG3PLDIEUOA446W` (31,376 B optimized WASM)
- **First BN254-G1 LSAG Ring Signature on Stellar**: Defeats Ari Juels / Phil Daian Dark DAOs (zero off-chain bribe receipts!) by letting ANY 1 of N committee insiders anonymously veto a quarantined drain via native `bn254.g1_msm` LSAG ring proof + Linkable Key Image anti-double-griefing.
- **Live 1-of-5 Ring Veto & Cartel Slash**: TX `f89e214ae0009c517022314b2f71da31a38cb20b723c0ba0c59c3ce3443c5aae` (Ledger `#6436558`, `0.0071 XLM` fee) ? saved 80 XLM treasury, slashed 50 XLM bond, 0 insider identity leaked.
- **Totals**: 33/33 Rust tests PASS | 13/13 Live Attack Lab PASS | 3 Live Contracts | 0 stroops drift.
