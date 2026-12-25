#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype,
    crypto::bn254::{Bn254Fr, Bn254G1Affine},
    token, Address, Bytes, BytesN, Env, String, Vec,
};

#[cfg(test)]
mod test;

const INSTANCE_TTL_THRESHOLD: u32 = 50_000;
const INSTANCE_TTL_EXTEND_TO: u32 = 500_000;
const COMMITTEE_TTL_THRESHOLD: u32 = 50_000;
const COMMITTEE_TTL_EXTEND_TO: u32 = 500_000;
const MAX_SIGNERS: u32 = 12;
const MAX_LABEL_LEN: u32 = 64;
const BPS_DENOM: i128 = 10_000;

/// Standard BN254 G1 generator G = (1, 2) in uncompressed 64-byte big-endian format.
const BN254_G1_GEN: [u8; 64] = [
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x02,
];

/// Nothing-Up-My-Sleeve (NUMS) independent BN254 G1 generator H derived from SHA-256("JUDAS:BN254:NUMS:H:v1") + 1.
/// Unknown discrete log relative to G guarantees Pedersen commitments C = secret*G + recipient_scalar*H
/// are simultaneously information-theoretically hiding AND computationally binding!
const BN254_G1_NUMS_H: [u8; 64] = [
    0x2e, 0x7e, 0xcd, 0x93, 0x08, 0x92, 0xfe, 0xed, 0x62, 0x96, 0x49, 0x98, 0xde, 0x9f, 0xe6, 0x39,
    0x12, 0xd5, 0xf0, 0x7a, 0xee, 0x89, 0x72, 0x48, 0x0a, 0x1d, 0x10, 0x0a, 0xc5, 0x03, 0xb9, 0xf1,
    0x04, 0x09, 0xce, 0xc0, 0x86, 0x57, 0xd9, 0x28, 0x68, 0x3b, 0xa7, 0x5a, 0x35, 0x14, 0x66, 0xdb,
    0x26, 0x7e, 0xff, 0x78, 0xb2, 0x23, 0x9c, 0xa7, 0xcc, 0x08, 0x2d, 0x1e, 0xe7, 0x05, 0x12, 0x16,
];

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum JudasError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    CommitteeNotFound = 3,
    InvalidSignerSet = 4,
    DuplicateSigner = 5,
    InvalidThreshold = 6,
    InvalidBondAmount = 7,
    InvalidBpsConfig = 8,
    LabelTooLong = 9,
    CommitteeFrozen = 10,
    SignerNotInCommittee = 11,
    SignerAlreadySlashed = 12,
    EmptyEvidenceSet = 13,
    DuplicateAccusedSigner = 14,
    IdenticalEquivocationHashes = 15,
    InvalidStealthCommitment = 16,
    BetrayalNotFound = 17,
    BountyAlreadyClaimed = 18,
    InvalidStealthOpening = 19,
    InsufficientTreasury = 20,
    QuorumNotMet = 21,
    DuplicateQuorumSigner = 22,
    Overflow = 23,
    SolvencyViolation = 24,
    IdenticalOraclePrices = 25,
    InvalidBribeAmount = 26,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum CommitteeStatus {
    /// Normal M-of-N operation; all active signers have slashable XLM bonds locked.
    Active = 0,
    /// Betrayal proof verified! Vault frozen immediately so bribed quorum CANNOT drain treasury.
    FrozenByBetrayal = 1,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SignerBond {
    pub ed25519_pk: BytesN<32>,
    pub bond_stroops: i128,
    pub slashed: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CommitteeVault {
    pub id: u64,
    pub label: String,
    pub token: Address,
    pub guardian_recovery: Address,
    pub threshold_m: u32,
    pub whistleblower_bps: u32,
    pub treasury_balance: i128,
    pub total_bonded: i128,
    pub status: CommitteeStatus,
    pub nonce: u64,
    pub signers: Vec<SignerBond>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CollusionSig {
    pub signer_index: u32,
    pub signature: BytesN<64>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StealthBounty {
    pub id: u64,
    pub committee_id: u64,
    pub betrayal_kind: u32, // 1 = Bribe Conspiracy Payload, 2 = Double-Sign Equivocation
    pub slashed_signers_count: u32,
    pub total_slashed_stroops: i128,
    pub whistleblower_reward: i128,
    pub victim_compensation: i128,
    /// Protocol 25 BN254 G1 Pedersen Commitment: C = secret * G + sha256(recipient) * H
    pub stealth_commitment: BytesN<64>,
    pub claimed: bool,
    pub created_ledger: u32,
    pub claimed_ledger: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BribeInstabilityReport {
    pub committee_id: u64,
    pub threshold_m: u32,
    pub slashed_pool_stroops: i128,
    pub whistleblower_payoff: i128,
    pub bribe_per_signer: i128,
    pub defection_dominates: bool,
    pub leverage_bps: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GlobalStats {
    pub committee_count: u64,
    pub betrayal_count: u64,
    pub oracle_slashes_count: u64,
    pub claimed_bounty_count: u64,
    pub total_slashed_stroops: i128,
    pub total_bounties_paid: i128,
    pub total_treasury_protected: i128,
    pub ledger_sequence: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SolvencyAudit {
    pub token: Address,
    pub live_balance: i128,
    pub total_accounted: i128,
    pub unattributed_surplus: i128,
    pub is_solvent: bool,
    pub ledger_sequence: u32,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    NextCommitteeId,
    NextBetrayalId,
    Committee(u64),
    Bounty(u64),
    TotalAccounted(Address),
    OracleSlashesCount,
    ClaimedCount,
    TotalSlashed,
    TotalWhistleblowerPaid,
    TotalTreasuryProtected,
}

#[contractevent(topics = ["judas", "betrayal"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BetrayalTriggeredEvent {
    #[topic]
    pub committee_id: u64,
    pub bounty_id: u64,
    pub betrayal_kind: u32,
    pub slashed_count: u32,
    pub total_slashed: i128,
    pub whistleblower_reward: i128,
}

#[contractevent(topics = ["judas", "stealth_claim"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StealthClaimedEvent {
    #[topic]
    pub bounty_id: u64,
    pub recipient: Address,
    pub amount: i128,
}

#[contract]
pub struct JudasVaultContract;

#[contractimpl]
impl JudasVaultContract {
    /// Compute Protocol 25 BN254 G1 Pedersen Stealth Commitment:
    /// `C = secret * G + sha256(recipient_xdr_bytes) * H` using native `bn254().g1_msm(...)`.
    pub fn compute_stealth_commitment(
        env: Env,
        secret: BytesN<32>,
        recipient: Address,
    ) -> BytesN<64> {
        Self::pedersen_commit(&env, &secret, &recipient).to_bytes()
    }

    /// Preview canonical bribe/conspiracy payload message that colluding signers sign off-chain.
    /// Domain separator `"JUDAS:BRIBE_CONSPIRACY:v1"` makes any off-chain bribe agreement cryptographically
    /// self-incriminating if ANY single conspirator defects!
    pub fn preview_bribe_payload(
        env: Env,
        committee_id: u64,
        epoch: u64,
        malicious_dest: Address,
        drain_amount: i128,
    ) -> Bytes {
        let mut msg = Bytes::from_slice(&env, b"JUDAS:BRIBE_CONSPIRACY:v1:");
        msg.append(&Bytes::from_slice(&env, &committee_id.to_be_bytes()));
        msg.append(&Bytes::from_slice(&env, &epoch.to_be_bytes()));
        let dest_hash = env.crypto().sha256(&malicious_dest.to_string().to_bytes());
        msg.append(&Bytes::from_slice(&env, &dest_hash.to_array()));
        msg.append(&Bytes::from_slice(&env, &drain_amount.to_be_bytes()));
        msg
    }

    /// Preview canonical epoch vote message for equivocation (double-signing) checks.
    pub fn preview_epoch_vote(
        env: Env,
        committee_id: u64,
        epoch: u64,
        proposal_hash: BytesN<32>,
    ) -> Bytes {
        let mut msg = Bytes::from_slice(&env, b"JUDAS:EPOCH_VOTE:v1:");
        msg.append(&Bytes::from_slice(&env, &committee_id.to_be_bytes()));
        msg.append(&Bytes::from_slice(&env, &epoch.to_be_bytes()));
        msg.append(&Bytes::from_slice(&env, &proposal_hash.to_array()));
        msg
    }

    /// Preview canonical SEP-40 Oracle Price Report message (e.g. XLM/USDC, BLND/USDC).
    /// Zero synthetic bribe string — real oracle feeds sign `(committee_id, asset_code, timestamp, price)`.
    pub fn preview_sep40_oracle_price(
        env: Env,
        committee_id: u64,
        asset_code: String,
        timestamp: u64,
        price_scaled_1e7: i128,
    ) -> Bytes {
        let mut msg = Bytes::from_slice(&env, b"JUDAS:SEP40_ORACLE_PRICE:v2:");
        msg.append(&Bytes::from_slice(&env, &committee_id.to_be_bytes()));
        let sym_hash = env.crypto().sha256(&asset_code.to_bytes());
        msg.append(&Bytes::from_slice(&env, &sym_hash.to_array()));
        msg.append(&Bytes::from_slice(&env, &timestamp.to_be_bytes()));
        msg.append(&Bytes::from_slice(&env, &price_scaled_1e7.to_be_bytes()));
        msg
    }

    /// Preview canonical legitimate M-of-N spend message.
    pub fn preview_honest_spend(
        env: Env,
        committee_id: u64,
        nonce: u64,
        dest: Address,
        amount: i128,
    ) -> Bytes {
        let mut msg = Bytes::from_slice(&env, b"JUDAS:HONEST_SPEND:v1:");
        msg.append(&Bytes::from_slice(&env, &committee_id.to_be_bytes()));
        msg.append(&Bytes::from_slice(&env, &nonce.to_be_bytes()));
        let dest_hash = env.crypto().sha256(&dest.to_string().to_bytes());
        msg.append(&Bytes::from_slice(&env, &dest_hash.to_array()));
        msg.append(&Bytes::from_slice(&env, &amount.to_be_bytes()));
        msg
    }

    /// Create an anti-collusion M-of-N bonded committee vault.
    /// Each of the `N` signers locks `bond_per_signer` XLM (funded by `funder`), alongside `treasury_deposit` XLM.
    pub fn create_committee(
        env: Env,
        funder: Address,
        token: Address,
        label: String,
        guardian_recovery: Address,
        signer_pks: Vec<BytesN<32>>,
        threshold_m: u32,
        bond_per_signer: i128,
        treasury_deposit: i128,
        whistleblower_bps: u32,
    ) -> Result<u64, JudasError> {
        funder.require_auth();
        Self::bump_instance(&env);

        let n = signer_pks.len();
        if n < 2 || n > MAX_SIGNERS {
            return Err(JudasError::InvalidSignerSet);
        }
        if threshold_m < 2 || threshold_m > n {
            return Err(JudasError::InvalidThreshold);
        }
        if bond_per_signer <= 0 || treasury_deposit < 0 {
            return Err(JudasError::InvalidBondAmount);
        }
        // Whistleblower must earn at least 50% (5000 bps) and at most 95% (9500 bps) so defection dominates collusion!
        if whistleblower_bps < 5_000 || whistleblower_bps > 9_500 {
            return Err(JudasError::InvalidBpsConfig);
        }
        if label.len() > MAX_LABEL_LEN {
            return Err(JudasError::LabelTooLong);
        }

        // Enforce distinct Ed25519 public keys
        for i in 0..n {
            let pk_i = signer_pks.get(i).ok_or(JudasError::InvalidSignerSet)?;
            for j in (i + 1)..n {
                let pk_j = signer_pks.get(j).ok_or(JudasError::InvalidSignerSet)?;
                if pk_i == pk_j {
                    return Err(JudasError::DuplicateSigner);
                }
            }
        }

        let total_bonds = bond_per_signer
            .checked_mul(n as i128)
            .ok_or(JudasError::Overflow)?;
        let total_deposit = total_bonds
            .checked_add(treasury_deposit)
            .ok_or(JudasError::Overflow)?;

        token::Client::new(&env, &token).transfer(
            &funder,
            &env.current_contract_address(),
            &total_deposit,
        );
        Self::add_accounted(&env, &token, total_deposit)?;

        let mut signers = Vec::new(&env);
        for i in 0..n {
            signers.push_back(SignerBond {
                ed25519_pk: signer_pks.get(i).ok_or(JudasError::InvalidSignerSet)?,
                bond_stroops: bond_per_signer,
                slashed: false,
            });
        }

        let id = env
            .storage()
            .instance()
            .get(&DataKey::NextCommitteeId)
            .unwrap_or(0u64)
            .checked_add(1)
            .ok_or(JudasError::Overflow)?;
        env.storage().instance().set(&DataKey::NextCommitteeId, &id);

        let vault = CommitteeVault {
            id,
            label,
            token,
            guardian_recovery,
            threshold_m,
            whistleblower_bps,
            treasury_balance: treasury_deposit,
            total_bonded: total_bonds,
            status: CommitteeStatus::Active,
            nonce: 0,
            signers,
        };
        Self::save_committee(&env, &vault);
        Ok(id)
    }

    /// Legitimate M-of-N treasury spend (only works while CommitteeStatus::Active).
    pub fn execute_honest_spend(
        env: Env,
        committee_id: u64,
        dest: Address,
        amount: i128,
        sigs: Vec<CollusionSig>,
    ) -> Result<(), JudasError> {
        Self::bump_instance(&env);
        let mut vault = Self::load_committee(&env, committee_id)?;
        if vault.status != CommitteeStatus::Active {
            return Err(JudasError::CommitteeFrozen);
        }
        if amount <= 0 || amount > vault.treasury_balance {
            return Err(JudasError::InsufficientTreasury);
        }
        if sigs.len() < vault.threshold_m {
            return Err(JudasError::QuorumNotMet);
        }

        let msg = Self::preview_honest_spend(env.clone(), committee_id, vault.nonce, dest.clone(), amount);
        let mut seen_mask: u32 = 0;
        let mut valid_count: u32 = 0;

        for i in 0..sigs.len() {
            let item = sigs.get(i).ok_or(JudasError::QuorumNotMet)?;
            if item.signer_index >= vault.signers.len() {
                return Err(JudasError::SignerNotInCommittee);
            }
            let bit = 1u32 << item.signer_index;
            if (seen_mask & bit) != 0 {
                return Err(JudasError::DuplicateQuorumSigner);
            }
            seen_mask |= bit;

            let sb = vault
                .signers
                .get(item.signer_index)
                .ok_or(JudasError::SignerNotInCommittee)?;
            if sb.slashed {
                return Err(JudasError::SignerAlreadySlashed);
            }
            env.crypto()
                .ed25519_verify(&sb.ed25519_pk, &msg, &item.signature);
            valid_count += 1;
        }

        if valid_count < vault.threshold_m {
            return Err(JudasError::QuorumNotMet);
        }

        vault.treasury_balance = vault
            .treasury_balance
            .checked_sub(amount)
            .ok_or(JudasError::Overflow)?;
        vault.nonce = vault.nonce.checked_add(1).ok_or(JudasError::Overflow)?;

        Self::sub_accounted(&env, &vault.token, amount)?;
        token::Client::new(&env, &vault.token).transfer(
            &env.current_contract_address(),
            &dest,
            &amount,
        );
        Self::save_committee(&env, &vault);
        Ok(())
    }

    /// THE JUDAS BETRAYAL (MODE 1 — BRIBE CONSPIRACY DEFECTOR):
    /// Any single bribed signer (or whistleblower) submits 1+ Ed25519 signatures over an unauthorized
    /// `JUDAS:BRIBE_CONSPIRACY:v1` payload PLUS an anonymous Protocol 25 BN254 G1 Pedersen Stealth Commitment!
    ///
    /// Instant atomic effects:
    /// 1. Freezes the multisig vault (`FrozenByBetrayal`) -> bribed quorum CANNOT drain treasury!
    /// 2. Slashes 100% of every proven colluding signer's XLM bond!
    /// 3. Credits `whistleblower_bps` (e.g. 80%) to the unlinkable BN254 Stealth Commitment (zero identity leak!),
    ///    and sends the remaining 20% to `guardian_recovery`!
    pub fn betray_collusion(
        env: Env,
        committee_id: u64,
        epoch: u64,
        malicious_dest: Address,
        drain_amount: i128,
        colluding_sigs: Vec<CollusionSig>,
        stealth_commitment: BytesN<64>,
    ) -> Result<StealthBounty, JudasError> {
        Self::bump_instance(&env);
        Self::verify_commitment_on_curve(&env, &stealth_commitment)?;

        let mut vault = Self::load_committee(&env, committee_id)?;
        if colluding_sigs.is_empty() {
            return Err(JudasError::EmptyEvidenceSet);
        }

        let msg = Self::preview_bribe_payload(
            env.clone(),
            committee_id,
            epoch,
            malicious_dest,
            drain_amount,
        );

        let mut seen_mask: u32 = 0;
        let mut total_slashed: i128 = 0;
        let mut slashed_count: u32 = 0;

        for i in 0..colluding_sigs.len() {
            let item = colluding_sigs.get(i).ok_or(JudasError::EmptyEvidenceSet)?;
            if item.signer_index >= vault.signers.len() {
                return Err(JudasError::SignerNotInCommittee);
            }
            let bit = 1u32 << item.signer_index;
            if (seen_mask & bit) != 0 {
                return Err(JudasError::DuplicateAccusedSigner);
            }
            seen_mask |= bit;

            let mut sb = vault
                .signers
                .get(item.signer_index)
                .ok_or(JudasError::SignerNotInCommittee)?;
            if sb.slashed || sb.bond_stroops <= 0 {
                return Err(JudasError::SignerAlreadySlashed);
            }

            // Host Ed25519 cryptographic proof that this signer signed the malicious bribe payload!
            env.crypto()
                .ed25519_verify(&sb.ed25519_pk, &msg, &item.signature);

            total_slashed = total_slashed
                .checked_add(sb.bond_stroops)
                .ok_or(JudasError::Overflow)?;
            sb.bond_stroops = 0;
            sb.slashed = true;
            vault.signers.set(item.signer_index, sb);
            slashed_count += 1;
        }

        Self::finalize_betrayal(&env, &mut vault, 1, slashed_count, total_slashed, stealth_commitment)
    }

    /// THE JUDAS BETRAYAL (MODE 2 — DOUBLE-SIGN / EQUIVOCATION SLASHER):
    /// Proves a single signer signed TWO conflicting proposals (`hash_a != hash_b`) for the same `epoch`.
    /// Freezes the vault, slashes 100% of the equivocating signer's bond, and credits 80% to the
    /// anonymous BN254 G1 Pedersen Stealth Commitment!
    pub fn betray_equivocation(
        env: Env,
        committee_id: u64,
        epoch: u64,
        signer_index: u32,
        proposal_hash_a: BytesN<32>,
        sig_a: BytesN<64>,
        proposal_hash_b: BytesN<32>,
        sig_b: BytesN<64>,
        stealth_commitment: BytesN<64>,
    ) -> Result<StealthBounty, JudasError> {
        Self::bump_instance(&env);
        Self::verify_commitment_on_curve(&env, &stealth_commitment)?;

        if proposal_hash_a == proposal_hash_b {
            return Err(JudasError::IdenticalEquivocationHashes);
        }

        let mut vault = Self::load_committee(&env, committee_id)?;
        if signer_index >= vault.signers.len() {
            return Err(JudasError::SignerNotInCommittee);
        }
        let mut sb = vault
            .signers
            .get(signer_index)
            .ok_or(JudasError::SignerNotInCommittee)?;
        if sb.slashed || sb.bond_stroops <= 0 {
            return Err(JudasError::SignerAlreadySlashed);
        }

        let msg_a = Self::preview_epoch_vote(env.clone(), committee_id, epoch, proposal_hash_a);
        let msg_b = Self::preview_epoch_vote(env.clone(), committee_id, epoch, proposal_hash_b);
        env.crypto().ed25519_verify(&sb.ed25519_pk, &msg_a, &sig_a);
        env.crypto().ed25519_verify(&sb.ed25519_pk, &msg_b, &sig_b);

        let slashed = sb.bond_stroops;
        sb.bond_stroops = 0;
        sb.slashed = true;
        vault.signers.set(signer_index, sb);

        Self::finalize_betrayal(&env, &mut vault, 2, 1, slashed, stealth_commitment)
    }

    /// ANONYMOUS UNLINKABLE BOUNTY CLAIM (PROTOCOL 25 NATIVE BN254 MSM VERIFICATION):
    /// Called later from ANY fresh zero-history account (or relayer): reveals `(secret, recipient)`.
    /// Contract runs native `env.crypto().bn254().g1_msm` to check `secret * G + sha256(recipient) * H == C`.
    /// Because `C` was information-theoretically hiding during `betray_*`, the briber NEVER learns
    /// which committee signer betrayed the cartel!
    pub fn claim_anonymous_bounty(
        env: Env,
        bounty_id: u64,
        secret: BytesN<32>,
        recipient: Address,
    ) -> Result<i128, JudasError> {
        Self::bump_instance(&env);
        let mut bounty = Self::load_bounty(&env, bounty_id)?;
        if bounty.claimed {
            return Err(JudasError::BountyAlreadyClaimed);
        }

        let computed = Self::pedersen_commit(&env, &secret, &recipient).to_bytes();
        if computed != bounty.stealth_commitment {
            return Err(JudasError::InvalidStealthOpening);
        }

        let vault = Self::load_committee(&env, bounty.committee_id)?;
        let payout = bounty.whistleblower_reward;

        bounty.claimed = true;
        bounty.claimed_ledger = env.ledger().sequence();
        Self::save_bounty(&env, &bounty);

        Self::sub_accounted(&env, &vault.token, payout)?;
        token::Client::new(&env, &vault.token).transfer(
            &env.current_contract_address(),
            &recipient,
            &payout,
        );

        let claimed_n = env
            .storage()
            .instance()
            .get(&DataKey::ClaimedCount)
            .unwrap_or(0u64)
            .checked_add(1)
            .ok_or(JudasError::Overflow)?;
        env.storage().instance().set(&DataKey::ClaimedCount, &claimed_n);

        let paid_sum = env
            .storage()
            .instance()
            .get(&DataKey::TotalWhistleblowerPaid)
            .unwrap_or(0i128)
            .checked_add(payout)
            .ok_or(JudasError::Overflow)?;
        env.storage()
            .instance()
            .set(&DataKey::TotalWhistleblowerPaid, &paid_sum);

        StealthClaimedEvent {
            bounty_id,
            recipient,
            amount: payout,
        }
        .publish(&env);

        Ok(payout)
    }

    /// JUDAS v2.0 — SEP-40 Oracle Price Equivocation Fraud Proof (Zero Synthetic Bribe Domain!).
    /// Directly addresses oracle manipulation exploits (e.g., Stellar's $10.8M YieldBlox/Blend attack):
    /// if a bonded oracle signer signs TWO conflicting SEP-40 prices (`price_a != price_b`) for the
    /// same `(asset_code, timestamp)`, ANY anonymous whistleblower submits both Ed25519 signatures +
    /// a Protocol 25 BN254 G1 Pedersen Stealth Commitment -> immediately slashes 100% of that signer's
    /// bond, locks 80% in the anonymous stealth bounty, pays 20% to guardian recovery, and freezes
    /// all linked `JudasMultisigAccount::__check_auth` smart accounts atomically!
    #[allow(clippy::too_many_arguments)]
    pub fn betray_oracle_price_equivocation(
        env: Env,
        committee_id: u64,
        signer_index: u32,
        asset_code: String,
        timestamp: u64,
        price_a: i128,
        sig_a: BytesN<64>,
        price_b: i128,
        sig_b: BytesN<64>,
        stealth_commitment: BytesN<64>,
    ) -> Result<StealthBounty, JudasError> {
        Self::bump_instance(&env);
        if price_a == price_b {
            return Err(JudasError::IdenticalOraclePrices);
        }
        Self::verify_commitment_on_curve(&env, &stealth_commitment)?;

        let mut vault = Self::load_committee(&env, committee_id)?;
        let mut signer = vault
            .signers
            .get(signer_index)
            .ok_or(JudasError::SignerNotInCommittee)?;
        if signer.slashed {
            return Err(JudasError::SignerAlreadySlashed);
        }

        let msg_a =
            Self::preview_sep40_oracle_price(env.clone(), committee_id, asset_code.clone(), timestamp, price_a);
        let msg_b =
            Self::preview_sep40_oracle_price(env.clone(), committee_id, asset_code, timestamp, price_b);
        env.crypto().ed25519_verify(&signer.ed25519_pk, &msg_a, &sig_a);
        env.crypto().ed25519_verify(&signer.ed25519_pk, &msg_b, &sig_b);

        let slashed = signer.bond_stroops;
        signer.bond_stroops = 0;
        signer.slashed = true;
        vault.signers.set(signer_index, signer);

        let oracle_slashes: u64 = env
            .storage()
            .instance()
            .get(&DataKey::OracleSlashesCount)
            .unwrap_or(0u64)
            .checked_add(1)
            .ok_or(JudasError::Overflow)?;
        env.storage()
            .instance()
            .set(&DataKey::OracleSlashesCount, &oracle_slashes);

        // betrayal_kind = 3 (SEP-40 Oracle Price Equivocation)
        Self::finalize_betrayal(&env, &mut vault, 3, 1, slashed, stealth_commitment)
    }

    /// Fast cross-contract check invoked by `JudasMultisigAccount::__check_auth` on every outgoing TX.
    pub fn is_committee_frozen(env: Env, committee_id: u64) -> bool {
        match Self::load_committee(&env, committee_id) {
            Ok(v) => v.status == CommitteeStatus::FrozenByBetrayal,
            Err(_) => true, // Fail-closed if committee not found
        }
    }

    /// On-chain Asymmetric Economic Security Ratio Calculator:
    /// Proves mathematically whether `whistleblower_payoff = (whistleblower_bps / 10000) * M * bond`
    /// strictly exceeds `bribe_per_signer` so defection is the unique dominant strategy (Nash instability).
    pub fn compute_bribe_instability(
        env: Env,
        committee_id: u64,
        bribe_per_signer: i128,
    ) -> Result<BribeInstabilityReport, JudasError> {
        if bribe_per_signer <= 0 {
            return Err(JudasError::InvalidBribeAmount);
        }
        let vault = Self::load_committee(&env, committee_id)?;
        // Sum top M active signer bonds (uniform in standard committees)
        let mut active_bonds: i128 = 0;
        let mut counted: u32 = 0;
        for i in 0..vault.signers.len() {
            let s = vault.signers.get(i).unwrap();
            if !s.slashed && counted < vault.threshold_m {
                active_bonds = active_bonds
                    .checked_add(s.bond_stroops)
                    .ok_or(JudasError::Overflow)?;
                counted += 1;
            }
        }
        let whistleblower_payoff = active_bonds
            .checked_mul(vault.whistleblower_bps as i128)
            .ok_or(JudasError::Overflow)?
            / BPS_DENOM;
        let defection_dominates = whistleblower_payoff > bribe_per_signer;
        let leverage_bps = if active_bonds > 0 {
            let total_bribe_destabilized = whistleblower_payoff
                .checked_mul(vault.threshold_m as i128)
                .ok_or(JudasError::Overflow)?;
            ((total_bribe_destabilized
                .checked_mul(BPS_DENOM)
                .ok_or(JudasError::Overflow)?)
                / active_bonds) as u64
        } else {
            0
        };
        Ok(BribeInstabilityReport {
            committee_id,
            threshold_m: vault.threshold_m,
            slashed_pool_stroops: active_bonds,
            whistleblower_payoff,
            bribe_per_signer,
            defection_dominates,
            leverage_bps,
        })
    }

    pub fn get_committee(env: Env, committee_id: u64) -> Result<CommitteeVault, JudasError> {
        Self::load_committee(&env, committee_id)
    }

    pub fn get_bounty(env: Env, bounty_id: u64) -> Result<StealthBounty, JudasError> {
        Self::load_bounty(&env, bounty_id)
    }

    pub fn get_stats(env: Env) -> GlobalStats {
        GlobalStats {
            committee_count: env.storage().instance().get(&DataKey::NextCommitteeId).unwrap_or(0),
            betrayal_count: env.storage().instance().get(&DataKey::NextBetrayalId).unwrap_or(0),
            oracle_slashes_count: env
                .storage()
                .instance()
                .get(&DataKey::OracleSlashesCount)
                .unwrap_or(0),
            claimed_bounty_count: env.storage().instance().get(&DataKey::ClaimedCount).unwrap_or(0),
            total_slashed_stroops: env.storage().instance().get(&DataKey::TotalSlashed).unwrap_or(0),
            total_bounties_paid: env
                .storage()
                .instance()
                .get(&DataKey::TotalWhistleblowerPaid)
                .unwrap_or(0),
            total_treasury_protected: env
                .storage()
                .instance()
                .get(&DataKey::TotalTreasuryProtected)
                .unwrap_or(0),
            ledger_sequence: env.ledger().sequence(),
        }
    }

    pub fn audit_solvency(env: Env, token: Address) -> SolvencyAudit {
        let live_balance =
            token::Client::new(&env, &token).balance(&env.current_contract_address());
        let total_accounted: i128 = env
            .storage()
            .instance()
            .get(&DataKey::TotalAccounted(token.clone()))
            .unwrap_or(0);
        let unattributed_surplus = live_balance.saturating_sub(total_accounted);
        SolvencyAudit {
            token,
            live_balance,
            total_accounted,
            unattributed_surplus,
            is_solvent: live_balance >= total_accounted,
            ledger_sequence: env.ledger().sequence(),
        }
    }

    // ---- Internal Helpers ----

    fn finalize_betrayal(
        env: &Env,
        vault: &mut CommitteeVault,
        betrayal_kind: u32,
        slashed_count: u32,
        total_slashed: i128,
        stealth_commitment: BytesN<64>,
    ) -> Result<StealthBounty, JudasError> {
        let was_active = vault.status == CommitteeStatus::Active;
        vault.status = CommitteeStatus::FrozenByBetrayal;
        vault.total_bonded = vault
            .total_bonded
            .checked_sub(total_slashed)
            .ok_or(JudasError::Overflow)?;

        let whistleblower_reward = total_slashed
            .checked_mul(vault.whistleblower_bps as i128)
            .ok_or(JudasError::Overflow)?
            / BPS_DENOM;
        let victim_compensation = total_slashed
            .checked_sub(whistleblower_reward)
            .ok_or(JudasError::Overflow)?;

        // Pay victim compensation immediately to guardian_recovery; hold whistleblower_reward locked for anonymous stealth claim!
        if victim_compensation > 0 {
            Self::sub_accounted(env, &vault.token, victim_compensation)?;
            token::Client::new(env, &vault.token).transfer(
                &env.current_contract_address(),
                &vault.guardian_recovery,
                &victim_compensation,
            );
        }

        Self::save_committee(env, vault);

        let bounty_id = env
            .storage()
            .instance()
            .get(&DataKey::NextBetrayalId)
            .unwrap_or(0u64)
            .checked_add(1)
            .ok_or(JudasError::Overflow)?;
        env.storage()
            .instance()
            .set(&DataKey::NextBetrayalId, &bounty_id);

        let bounty = StealthBounty {
            id: bounty_id,
            committee_id: vault.id,
            betrayal_kind,
            slashed_signers_count: slashed_count,
            total_slashed_stroops: total_slashed,
            whistleblower_reward,
            victim_compensation,
            stealth_commitment,
            claimed: false,
            created_ledger: env.ledger().sequence(),
            claimed_ledger: 0,
        };
        Self::save_bounty(env, &bounty);

        let prev_slashed = env
            .storage()
            .instance()
            .get(&DataKey::TotalSlashed)
            .unwrap_or(0i128);
        env.storage().instance().set(
            &DataKey::TotalSlashed,
            &(prev_slashed.checked_add(total_slashed).ok_or(JudasError::Overflow)?),
        );

        if was_active && vault.treasury_balance > 0 {
            let prev_prot = env
                .storage()
                .instance()
                .get(&DataKey::TotalTreasuryProtected)
                .unwrap_or(0i128);
            env.storage().instance().set(
                &DataKey::TotalTreasuryProtected,
                &(prev_prot
                    .checked_add(vault.treasury_balance)
                    .ok_or(JudasError::Overflow)?),
            );
        }

        BetrayalTriggeredEvent {
            committee_id: vault.id,
            bounty_id,
            betrayal_kind,
            slashed_count,
            total_slashed,
            whistleblower_reward,
        }
        .publish(env);

        Ok(bounty)
    }

    fn pedersen_commit(env: &Env, secret: &BytesN<32>, recipient: &Address) -> Bn254G1Affine {
        let bn = env.crypto().bn254();
        let g = Bn254G1Affine::from_bytes(BytesN::from_array(env, &BN254_G1_GEN));
        let h = Bn254G1Affine::from_bytes(BytesN::from_array(env, &BN254_G1_NUMS_H));

        let s_fr = Bn254Fr::from_bytes(secret.clone());
        let recip_hash = env.crypto().sha256(&recipient.to_string().to_bytes());
        let r_fr = Bn254Fr::from_bytes(recip_hash.to_bytes());

        let mut pts = Vec::new(env);
        pts.push_back(g);
        pts.push_back(h);
        let mut scalars = Vec::new(env);
        scalars.push_back(s_fr);
        scalars.push_back(r_fr);
        bn.g1_msm(pts, scalars)
    }

    fn verify_commitment_on_curve(env: &Env, commitment: &BytesN<64>) -> Result<(), JudasError> {
        let arr = commitment.to_array();
        // Reject point at infinity (64 zero bytes) and flag bits
        let mut all_zero = true;
        for b in arr.iter() {
            if *b != 0 {
                all_zero = false;
                break;
            }
        }
        if all_zero || (arr[0] & 0xC0) != 0 {
            return Err(JudasError::InvalidStealthCommitment);
        }
        let pt = Bn254G1Affine::from_bytes(commitment.clone());
        if !env.crypto().bn254().g1_is_on_curve(&pt) {
            return Err(JudasError::InvalidStealthCommitment);
        }
        Ok(())
    }

    fn bump_instance(env: &Env) {
        env.storage()
            .instance()
            .extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_TTL_EXTEND_TO);
    }

    fn load_committee(env: &Env, id: u64) -> Result<CommitteeVault, JudasError> {
        let key = DataKey::Committee(id);
        let v: CommitteeVault = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(JudasError::CommitteeNotFound)?;
        env.storage()
            .persistent()
            .extend_ttl(&key, COMMITTEE_TTL_THRESHOLD, COMMITTEE_TTL_EXTEND_TO);
        Ok(v)
    }

    fn save_committee(env: &Env, v: &CommitteeVault) {
        let key = DataKey::Committee(v.id);
        env.storage().persistent().set(&key, v);
        env.storage()
            .persistent()
            .extend_ttl(&key, COMMITTEE_TTL_THRESHOLD, COMMITTEE_TTL_EXTEND_TO);
    }

    fn load_bounty(env: &Env, id: u64) -> Result<StealthBounty, JudasError> {
        let key = DataKey::Bounty(id);
        let b: StealthBounty = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(JudasError::BetrayalNotFound)?;
        env.storage()
            .persistent()
            .extend_ttl(&key, COMMITTEE_TTL_THRESHOLD, COMMITTEE_TTL_EXTEND_TO);
        Ok(b)
    }

    fn save_bounty(env: &Env, b: &StealthBounty) {
        let key = DataKey::Bounty(b.id);
        env.storage().persistent().set(&key, b);
        env.storage()
            .persistent()
            .extend_ttl(&key, COMMITTEE_TTL_THRESHOLD, COMMITTEE_TTL_EXTEND_TO);
    }

    fn add_accounted(env: &Env, token: &Address, delta: i128) -> Result<(), JudasError> {
        let key = DataKey::TotalAccounted(token.clone());
        let cur: i128 = env.storage().instance().get(&key).unwrap_or(0);
        let next = cur.checked_add(delta).ok_or(JudasError::Overflow)?;
        env.storage().instance().set(&key, &next);
        Ok(())
    }

    fn sub_accounted(env: &Env, token: &Address, delta: i128) -> Result<(), JudasError> {
        let key = DataKey::TotalAccounted(token.clone());
        let cur: i128 = env.storage().instance().get(&key).unwrap_or(0);
        let next = cur
            .checked_sub(delta)
            .ok_or(JudasError::SolvencyViolation)?;
        env.storage().instance().set(&key, &next);
        Ok(())
    }
}
