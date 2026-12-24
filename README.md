# JUDAS — Cryptographic Anti-Collusion & BN254 Stealth Whistleblowing on Stellar Protocol 30

> **"Bribe any multisig cartel. Watch one betray them all anonymously."**
> Breaking M-of-N multisig, bridge, and oracle bribery using native Protocol 25 `BN254 G1` Pedersen Stealth Commitments on Stellar Soroban Protocol 30.

![JUDAS Keynote](web/public/poster.jpg)

---

## Live Links & Verified On-Chain Proofs

| Artifact | Live Link |
|---|---|
| **Live Web App (Betrayal Arena + Mainnet Multisig X-Ray)** | https://stellar-judas.vercel.app |
| **1080p Demo Video (Unlisted YouTube)** | https://youtu.be/RjVtZexRVtY |
| **DoraHacks BUIDL (`Stellar Hacks: Full Orbit`)** | https://dorahacks.io/build/56320 |
| **JudasVault Contract (`23,049 B` · 13 fns · Protocol 25 BN254)** | [`CCIIMSQKGQJA4HWRGYIFZYMRNK7YM3BUA4YHY44DDN2MSOWB7MDF4ZWE`](https://stellar.expert/explorer/testnet/contract/CCIIMSQKGQJA4HWRGYIFZYMRNK7YM3BUA4YHY44DDN2MSOWB7MDF4ZWE) |
| **Genesis Proof A — Bribe Cartel Betrayal (20 XLM Slashed · 30 XLM Frozen)** | [`b239b1374608...151aa36`](https://stellar.expert/explorer/testnet/tx/b239b13746088122c6749792511e16e23108b473d620e982720401b1a151aa36) |
| **Genesis Proof B — Anonymous BN254 G1 MSM Stealth Claim (+16.00 XLM)** | [`e4e0bbdadf9b...d386cd5`](https://stellar.expert/explorer/testnet/tx/e4e0bbdadf9bc44dee48d83467947e48e7a4e66a567d868dbe7c5bce6d386cd5) |
| **Genesis Proof C — Oracle Double-Sign Equivocation Slash (5 XLM Slashed)** | [`cd724590cb00...cfda035`](https://stellar.expert/explorer/testnet/tx/cd724590cb00dd25e40af4eeb682a7ca3edb008af7656330a09a65185cfda035) |

---

## First-Principles Breakthrough: Unstable Bribe Cartels

Every M-of-N multisig, cross-chain bridge, and price oracle dies silently to covert bribery. Naive slashing fails because a whistleblower must expose their identity to collect a reward, inviting retaliation.

**JUDAS** makes bribery mathematically irrational using **Protocol 25 Native `BN254` Elliptic-Curve Cryptography**:

1. **Bonded M-of-N Committee (`create_committee`)**: Each of the `N` signers locks a slashable XLM bond alongside the protected treasury.
2. **Self-Incriminating Betrayal (`betray_collusion` / `betray_equivocation`)**: Any single conspirator who receives off-chain colluding Ed25519 signatures (or double-signed conflicting epoch votes) submits them together with an **information-theoretically hiding BN254 G1 Pedersen Commitment**:
   `C = secret * G + SHA-256(fresh_recipient) * H`
   (where `H` is a Nothing-Up-My-Sleeve BN254 G1 generator with unknown discrete log, verified on-chain via `env.crypto().bn254().g1_is_on_curve()`).
   - Freezes the multisig treasury immediately (`FrozenByBetrayal`).
   - Slashes **100% of every colluding signer's bond**.
   - Locks **80%** for the anonymous whistleblower and pays **20%** to victim recovery.
3. **Frontrun-Proof Unlinkable Claim (`claim_anonymous_bounty`)**: Later, from a brand-new zero-history Stellar address, the whistleblower reveals `(secret, fresh_recipient)`. Native Protocol 25 `bn254().g1_msm()` verifies the opening on-chain and pays out `80%` — **the briber NEVER learns which signer betrayed them**, and mempool frontrunners cannot substitute their address!

---

## Security & Cryptographic FAQ

- **Why would a briber sign `JUDAS:BRIBE_CONSPIRACY:v1` in Mode 1?**
  Mode 1 models off-chain conditional bribe commitments (where a briber demands cryptographic proof of participation before releasing off-chain payouts). Even more strongly, **Mode 2 (`betray_equivocation` — Oracle Double-Sign)** requires **zero special bribe domain**: any two conflicting Ed25519 signatures over the exact same production `EPOCH_VOTE` domain (`hash_a != hash_b`) atomically slash 100% of the signer's bond and lock 80% into an unlinkable BN254 G1 Pedersen Stealth Commitment.
- **Can a mempool frontrunner steal the anonymous bounty during `claim_anonymous_bounty`?**
  No. Because `C = secret * G + SHA-256(fresh_recipient) * H` binds the exact `fresh_recipient` address inside the BN254 G1 Pedersen commitment using NUMS generator `H`, substituting any attacker address fails native `bn254.g1_msm()` verification (`JudasError::InvalidStealthOpening #19`).

---

## Verification & Quick Reproduction

```bash
# 1. Run all 16 Rust unit & adversarial tests (0 warnings)
cargo test --workspace

# 2. Zero-key independent live audit against Stellar Protocol 30 Testnet
cd scripts && node verify-live.mjs
```
