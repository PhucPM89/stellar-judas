# JUDAS v2.0 — SEP-40 Oracle Equivocation Defense, Native Anti-Collusion Multisig (`__check_auth`) & BN254 G1 Stealth Whistleblower Protocol on Stellar Protocol 30

**Live Production App:** [https://stellar-judas.vercel.app](https://stellar-judas.vercel.app)  
**Keynote Demo Video:** [https://youtu.be/RjVtZexRVtY](https://youtu.be/RjVtZexRVtY)  
**Live Protocol 30 Contracts:**
- **JudasVault v2.0 (`28,856 B`, 17 fns):** [`CDMWE2ASKZMBTF4UF643SO3S6MQ2FXKQ4GG6NXJU5FXHHTZ24I4K67XM`](https://stellar.expert/explorer/testnet/contract/CDMWE2ASKZMBTF4UF643SO3S6MQ2FXKQ4GG6NXJU5FXHHTZ24I4K67XM)
- **JudasMultisigAccount v2.0 (`6,391 B`, `CustomAccountInterface::__check_auth`):** [`CCV6PJF2GTKY7ZA64PBUH7Z2NAIGTGRG3A4F4OD2IBEF2HV24LHMLIAM`](https://stellar.expert/explorer/testnet/contract/CCV6PJF2GTKY7ZA64PBUH7Z2NAIGTGRG3A4F4OD2IBEF2HV24LHMLIAM)

> **What is new in v2.0?** JUDAS v2.0 eliminates the "synthetic bribe string" critique by adding **SEP-40 Oracle Price Equivocation Fraud Proofs** (`betray_oracle_price_equivocation` — directly targeting Stellar's `$10.8M` YieldBlox/Blend oracle attack class), a native Soroban **`JudasMultisigAccount` (`CustomAccountInterface::__check_auth`)** that atomically freezes ALL outgoing M-of-N transfers on betrayal, and an on-chain **Asymmetric Bribe Instability Calculator** (`compute_bribe_instability`).

---

## Core Architecture (2 Deployed Protocol 30 Contracts)

1. **SEP-40 Oracle Price Equivocation Fraud Proofs (`betray_oracle_price_equivocation`):**
   - Real SEP-40 oracle signers sign `(committee_id, asset_code, timestamp, price_scaled_1e7)`.
   - If a rogue oracle signs two conflicting prices (e.g. `BLND/USDC = $0.14` vs `$14.00`) at the same timestamp, ANY anonymous whistleblower submits both real Ed25519 signatures + a **Protocol 25 BN254 G1 Pedersen Stealth Commitment** (`C = s·G + H(recipient)·H` via native `bn254.g1_msm`).
   - Atomically slashes **100%** of that signer's bond, locks **80%** in the unlinkable stealth bounty, compensates the guardian **20%**, and freezes the committee.
2. **Native Soroban Anti-Collusion Smart Account (`JudasMultisigAccount::__check_auth`):**
   - Enforces M-of-N Ed25519 quorum authentication AND performs a live cross-contract `is_committee_frozen(committee_id)` check against `JudasVault` on every outgoing transaction — blocking all outgoing spends atomically (`JudasAccountError::FrozenByBetrayal`) the instant betrayal triggers!
3. **Cartel Betrayal + Unlinkable BN254 G1 Pedersen Stealth Claims + Asymmetric Bribe Instability:**
   - Any single defector breaks an M-of-N bribery cartel when `0.80 × M × bond > bribe_per_signer` (`compute_bribe_instability`).
   - Mempool frontrunners cannot hijack stealth claims because `C` binds `(secret, recipient)` under NUMS generator `H`.

---

## Live Protocol 30 Testnet Proof Receipts

| Proof | Ledger | Stellar Expert TX |
| --- | --- | --- |
| **Committee #1:** Cartel betrayal freezes `30 XLM` treasury & slashes `20 XLM` bonds | `#6432483` | [`74ddeaa9...dfebea8`](https://stellar.expert/explorer/testnet/tx/74ddeaa9290f5b7f7e22cf492e69f3fe51f557a0da01f7768e809f412dfebea8) |
| **Committee #1:** Anonymous whistleblower claims `16.00 XLM` via native BN254 G1 MSM | `#6432484` | [`afb6279e...9b2958c`](https://stellar.expert/explorer/testnet/tx/afb6279ebe24d73c24f792a382b90213387d1a5f4900d73c91260442c9b2958c) |
| **v2.0 Committee #2:** Live **SEP-40 Oracle Price Equivocation** (`BLND/USDC $0.14` vs `$14.00`) slashes bond & **atomically freezes `JudasMultisigAccount`**! | `#6432489` | [`48ad589e...8906f6`](https://stellar.expert/explorer/testnet/tx/48ad589ef69fe8fd91c61fa7a90e4f9b71b85f795e142551eef86b938d8906f6) |
| **v2.0 Committee #2:** Anonymous oracle whistleblower claims `6.40 XLM` via BN254 G1 Pedersen opening | `#6432490` | [`68082bdd...ff58ce3`](https://stellar.expert/explorer/testnet/tx/68082bdd4c7f5203da44ad58f01903756308f051b5178612cc75a3453ff58ce3) |

---

## Independent Clone & Verify (Zero Private Keys Required)

```bash
# 1. Run all 23 Rust contract & adversarial tests across both crates (0 warnings)
cargo test --workspace

# 2. Build both optimized Protocol 30 Soroban WASMs
stellar contract build

# 3. Audit live Testnet state, SEP-40 slash, JudasMultisigAccount freeze & 0-stroop solvency drift
node scripts/verify-live.mjs

# 4. Launch the interactive Next.js dashboard
cd web && npm install && npm run build && npm run dev
```

See [`AGENTS.md`](./AGENTS.md) for machine-readable verification instructions.
