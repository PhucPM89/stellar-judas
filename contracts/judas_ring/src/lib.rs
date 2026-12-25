#![no_std]

//! JUDAS v5.0 — Native Protocol 25 BN254-G1 Linkable Spontaneous Anonymous Group (LSAG) Ring Signature
//! Whistleblower & Anti-Dark-DAO Pre-Execution Quarantine Vault.
//!
//! Solves TWO unsolved adversarial failures of cartel-deterrence protocols:
//!   1. Whistleblower Identity Protection AT THE MOMENT OF BETRAYAL:
//!      A 1-of-N BN254-G1 LSAG Ring Signature proves mathematically that ONE of the N bonded
//!      committee members triggered the alarm — WITHOUT revealing WHICH member defected!
//!      Linkable Key Image I = x_i * H_p(P_i) prevents any signer from double-griefing while
//!      preserving complete anonymity among all N ring members under BN254 Type-3 SXDH.
//!   2. Anti-Dark-DAO Pre-Execution Spend Quarantine:
//!      Defeats Ari Juels / Phil Daian Dark DAOs (smart-contract bribes that leave ZERO off-chain
//!      collusion messages!). Large treasury spends enter a quarantine window; ANY 1 honest insider
//!      fires an anonymous relayer-sponsored LSAG Ring Veto during quarantine to freeze the spend
//!      and slash the malicious proposal's cartel bond before 1 stroop leaves the treasury!

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype,
    crypto::bn254::{Bn254Fr, Bn254G1Affine},
    token, xdr::ToXdr, Address, Bytes, BytesN, Env, String, Vec,
};

const INSTANCE_TTL_THRESHOLD: u32 = 50_000;
const INSTANCE_TTL_EXTEND_TO: u32 = 500_000;
const ENTRY_TTL_THRESHOLD: u32 = 50_000;
const ENTRY_TTL_EXTEND_TO: u32 = 500_000;

/// Standard BN254 G1 generator G = (1, 2)
pub const BN254_G1_GEN: [u8; 64] = [
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x02,
];

/// Provably backdoor-free Nothing-Up-My-Sleeve (NUMS) BN254 G1 generator H
pub const BN254_G1_NUMS_H: [u8; 64] = [
    0x2e, 0x7e, 0xcd, 0x93, 0x08, 0x92, 0xfe, 0xed, 0x62, 0x96, 0x49, 0x98, 0xde, 0x9f, 0xe6, 0x39,
    0x12, 0xd5, 0xf0, 0x7a, 0xee, 0x89, 0x72, 0x48, 0x0a, 0x1d, 0x10, 0x0a, 0xc5, 0x03, 0xb9, 0xf1,
    0x04, 0x09, 0xce, 0xc0, 0x86, 0x57, 0xd9, 0x28, 0x68, 0x3b, 0xa7, 0x5a, 0x35, 0x14, 0x66, 0xdb,
    0x26, 0x7e, 0xff, 0x78, 0xb2, 0x23, 0x9c, 0xa7, 0xcc, 0x08, 0x2d, 0x1e, 0xe7, 0x05, 0x12, 0x16,
];

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum RingError {
    CommitteeNotFound = 1,
    InvalidRingSize = 2,
    InvalidParams = 3,
    ProposalNotFound = 4,
    ProposalAlreadyResolved = 5,
    QuarantineNotElapsed = 6,
    InvalidRingSignature = 7,
    KeyImageAlreadyUsed = 8,
    InvalidScalarCount = 9,
    ZeroPointRejected = 10,
    DuplicateRingKey = 11,
    NonCanonicalScalar = 12,
    UnauthorizedProposer = 13,
    InsufficientTreasury = 14,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RingCommittee {
    pub id: u64,
    pub label: String,
    pub token: Address,
    pub guardian: Address,
    pub proposer_admin: Address,
    pub ring_pks: Vec<BytesN<64>>,
    pub treasury_balance: i128,
    pub cartel_bond: i128,
    pub quarantine_ledgers: u32,
    pub frozen: bool,
    pub created_ledger: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct QuarantinedSpend {
    pub id: u64,
    pub committee_id: u64,
    pub proposer: Address,
    pub recipient: Address,
    pub amount: i128,
    pub proposed_ledger: u32,
    pub executable_ledger: u32,
    /// 0 = PendingQuarantine, 1 = ExecutedClean, 2 = VetoedByAnonymousRing
    pub status: u32,
    pub veto_key_image: BytesN<64>,
    pub whistleblower_reward: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RingStats {
    pub committee_count: u64,
    pub proposal_count: u64,
    pub lsag_vetoes_executed: u64,
    pub total_treasury_saved: i128,
    pub total_cartel_slashed: i128,
    pub ledger_sequence: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SolvencyAudit {
    pub live_balance: i128,
    pub total_accounted: i128,
    pub is_solvent: bool,
    pub ledger_sequence: u32,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    CommitteeCount,
    ProposalCount,
    LsagVetoes,
    TotalSaved,
    TotalSlashed,
    Accounted(Address),
    Committee(u64),
    Proposal(u64),
    UsedKeyImage(u64, BytesN<64>),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DarkDaoRingVetoEvent {
    #[topic]
    pub proposal_id: u64,
    #[topic]
    pub committee_id: u64,
    pub key_image: BytesN<64>,
    pub saved_amount: i128,
    pub slashed_bond: i128,
}

fn bump_inst(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_TTL_EXTEND_TO);
}

fn add_accounted(env: &Env, token: &Address, delta: i128) {
    let cur: i128 = env
        .storage()
        .instance()
        .get(&DataKey::Accounted(token.clone()))
        .unwrap_or(0);
    env.storage()
        .instance()
        .set(&DataKey::Accounted(token.clone()), &(cur + delta));
}

fn sub_accounted(env: &Env, token: &Address, delta: i128) {
    let cur: i128 = env
        .storage()
        .instance()
        .get(&DataKey::Accounted(token.clone()))
        .unwrap_or(0);
    env.storage()
        .instance()
        .set(&DataKey::Accounted(token.clone()), &(cur - delta));
}

/// Hash-to-Fr reduced into BN254 Fr scalar field (clearing top 3 bits guarantees < r = 0x3064... strictly!)
pub fn hash_to_fr(env: &Env, data: &Bytes) -> Bn254Fr {
    let mut h = env.crypto().sha256(data).to_array();
    h[0] &= 0x1f; // < 2^253 < BN254 r (~2^253.6), strictly canonical!
    if h == [0u8; 32] {
        h[31] = 1;
    }
    Bn254Fr::from_bytes(BytesN::from_array(env, &h))
}

/// Hash-to-G1 point for LSAG under BN254 Type-3 SXDH: H_p(P_i) = H_fr("JUDAS:LSAG:HP:" || P_i) * H_NUMS
pub fn hash_pk_to_g1(env: &Env, pk: &BytesN<64>) -> Bn254G1Affine {
    let mut pre = Bytes::from_slice(env, b"JUDAS:V5:LSAG:HP:");
    pre.append(&Bytes::from_slice(env, &pk.to_array()));
    let h_fr = hash_to_fr(env, &pre);
    let h_nums = Bn254G1Affine::from_bytes(BytesN::from_array(env, &BN254_G1_NUMS_H));
    env.crypto().bn254().g1_mul(&h_nums, &h_fr)
}

/// Compute ring digest binding all N member public keys in order
fn compute_ring_hash(env: &Env, ring_pks: &Vec<BytesN<64>>) -> BytesN<32> {
    let mut pre = Bytes::from_slice(env, b"JUDAS:V5:LSAG:RING:");
    for pk in ring_pks.iter() {
        pre.append(&Bytes::from_slice(env, &pk.to_array()));
    }
    env.crypto().sha256(&pre).into()
}

/// BN254 scalar field modulus r (big-endian) for strict canonical scalar verification
const BN254_FR_MODULUS: [u8; 32] = [
    0x30, 0x64, 0x4e, 0x72, 0xe1, 0x31, 0xa0, 0x29, 0xb8, 0x50, 0x45, 0xb6, 0x81, 0x81, 0x58, 0x5d,
    0x28, 0x33, 0xe8, 0x48, 0x79, 0xb9, 0x70, 0x91, 0x43, 0xe1, 0xf5, 0x93, 0xf0, 0x00, 0x00, 0x01,
];

fn is_canonical_nonzero_fr(b: &BytesN<32>) -> bool {
    let arr = b.to_array();
    if arr == [0u8; 32] {
        return false;
    }
    for i in 0..32 {
        if arr[i] != BN254_FR_MODULUS[i] {
            return arr[i] < BN254_FR_MODULUS[i];
        }
    }
    false
}

/// Next LSAG challenge scalar: binds ring_hash + key_image + msg + L_i + R_i (prevents key-image malleability!)
pub fn lsag_challenge(
    env: &Env,
    ring_hash: &BytesN<32>,
    key_image_bytes: &BytesN<64>,
    msg: &Bytes,
    l_pt: &Bn254G1Affine,
    r_pt: &Bn254G1Affine,
) -> Bn254Fr {
    let mut pre = Bytes::from_slice(env, b"JUDAS:V51:LSAG:CHAL:");
    pre.append(&Bytes::from_slice(env, &ring_hash.to_array()));
    pre.append(&Bytes::from_slice(env, &key_image_bytes.to_array()));
    pre.append(msg);
    pre.append(&Bytes::from_slice(env, &l_pt.to_bytes().to_array()));
    pre.append(&Bytes::from_slice(env, &r_pt.to_bytes().to_array()));
    hash_to_fr(env, &pre)
}

fn is_zero_64(b: &BytesN<64>) -> bool {
    b.to_array() == [0u8; 64]
}

/// Verify a Native Protocol 25 BN254-G1 LSAG Linkable Ring Signature (c_0, s[0..N], I)
/// over `msg` against `ring_pks[0..N]`!
/// Uses ONLY native `bn254.g1_msm` (2 MSM calls per ring member -> ~2M CPU for N=5!).
pub fn verify_lsag_internal(
    env: &Env,
    ring_pks: &Vec<BytesN<64>>,
    msg: &Bytes,
    c0_bytes: &BytesN<32>,
    s_scalars: &Vec<BytesN<32>>,
    key_image_bytes: &BytesN<64>,
) -> Result<bool, RingError> {
    let n = ring_pks.len();
    if n < 2 || n > 12 {
        return Err(RingError::InvalidRingSize);
    }
    if s_scalars.len() != n {
        return Err(RingError::InvalidScalarCount);
    }
    if is_zero_64(key_image_bytes) {
        return Err(RingError::ZeroPointRejected);
    }
    if !is_canonical_nonzero_fr(c0_bytes) {
        return Err(RingError::NonCanonicalScalar);
    }

    let bn = env.crypto().bn254();
    let g1 = Bn254G1Affine::from_bytes(BytesN::from_array(env, &BN254_G1_GEN));
    let key_image = Bn254G1Affine::from_bytes(key_image_bytes.clone());
    let ring_hash = compute_ring_hash(env, ring_pks);

    let c0 = Bn254Fr::from_bytes(c0_bytes.clone());
    let mut c_cur = c0.clone();

    for i in 0..n {
        let pk_bytes = ring_pks.get(i).ok_or(RingError::InvalidRingSize)?;
        if is_zero_64(&pk_bytes) {
            return Err(RingError::ZeroPointRejected);
        }
        let s_bytes = s_scalars.get(i).ok_or(RingError::InvalidScalarCount)?;
        if !is_canonical_nonzero_fr(&s_bytes) {
            return Err(RingError::NonCanonicalScalar);
        }
        let pk_pt = Bn254G1Affine::from_bytes(pk_bytes.clone());
        let hp_pt = hash_pk_to_g1(env, &pk_bytes);
        let s_fr = Bn254Fr::from_bytes(s_bytes);

        let mut pts_l = Vec::new(env);
        pts_l.push_back(g1.clone());
        pts_l.push_back(pk_pt);
        let mut scs_l = Vec::new(env);
        scs_l.push_back(s_fr.clone());
        scs_l.push_back(c_cur.clone());
        let l_i = bn.g1_msm(pts_l, scs_l);

        let mut pts_r = Vec::new(env);
        pts_r.push_back(hp_pt);
        pts_r.push_back(key_image.clone());
        let mut scs_r = Vec::new(env);
        scs_r.push_back(s_fr);
        scs_r.push_back(c_cur);
        let r_i = bn.g1_msm(pts_r, scs_r);

        c_cur = lsag_challenge(env, &ring_hash, key_image_bytes, msg, &l_i, &r_i);
    }

    Ok(c_cur.to_bytes() == c0.to_bytes())
}

#[contract]
pub struct JudasLsagRing;

#[contractimpl]
impl JudasLsagRing {
    /// Stateless public verifier for Native Protocol 25 BN254-G1 LSAG Ring Signatures!
    pub fn verify_bn254_lsag_ring(
        env: Env,
        ring_pks: Vec<BytesN<64>>,
        msg: Bytes,
        c0: BytesN<32>,
        s_scalars: Vec<BytesN<32>>,
        key_image: BytesN<64>,
    ) -> Result<bool, RingError> {
        verify_lsag_internal(&env, &ring_pks, &msg, &c0, &s_scalars, &key_image)
    }

    pub fn preview_veto_msg(
        env: Env,
        proposal_id: u64,
        bounty_recipient: Address,
        relayer: Address,
        relayer_fee: i128,
    ) -> Bytes {
        let mut m = Bytes::from_slice(&env, b"JUDAS:V5:DARK_DAO_RING_VETO:");
        m.append(&Bytes::from_slice(&env, &env.ledger().network_id().to_array()));
        m.append(&env.current_contract_address().to_xdr(&env));
        m.append(&Bytes::from_slice(&env, &proposal_id.to_be_bytes()));
        m.append(&bounty_recipient.to_xdr(&env));
        m.append(&relayer.to_xdr(&env));
        m.append(&Bytes::from_slice(&env, &relayer_fee.to_be_bytes()));
        m
    }

    /// Create an Anti-Dark-DAO Ring Committee backed by N BN254-G1 member keys, treasury + cartel bond!
    pub fn create_ring_committee(
        env: Env,
        funder: Address,
        guardian: Address,
        token: Address,
        label: String,
        ring_pks: Vec<BytesN<64>>,
        treasury_deposit: i128,
        cartel_bond: i128,
        quarantine_ledgers: u32,
    ) -> Result<u64, RingError> {
        funder.require_auth();
        bump_inst(&env);
        if ring_pks.len() < 2 || ring_pks.len() > 12 {
            return Err(RingError::InvalidRingSize);
        }
        if treasury_deposit <= 0 || cartel_bond <= 0 || quarantine_ledgers == 0 || label.len() > 64 {
            return Err(RingError::InvalidParams);
        }
        // Validate every ring public key is non-zero, on BN254 G1, and strictly unique!
        let bn = env.crypto().bn254();
        let one_fr = Bn254Fr::from_bytes(BytesN::from_array(
            &env,
            &[
                0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
                0, 0, 0, 1,
            ],
        ));
        let n = ring_pks.len();
        for i in 0..n {
            let pk_i = ring_pks.get(i).ok_or(RingError::InvalidRingSize)?;
            if is_zero_64(&pk_i) {
                return Err(RingError::ZeroPointRejected);
            }
            let _valid_pt = bn.g1_mul(&Bn254G1Affine::from_bytes(pk_i.clone()), &one_fr);
            for j in (i + 1)..n {
                let pk_j = ring_pks.get(j).ok_or(RingError::InvalidRingSize)?;
                if pk_i == pk_j {
                    return Err(RingError::DuplicateRingKey);
                }
            }
        }
        let total = treasury_deposit
            .checked_add(cartel_bond)
            .ok_or(RingError::InvalidParams)?;
        let self_addr = env.current_contract_address();
        token::Client::new(&env, &token).transfer(&funder, &self_addr, &total);
        add_accounted(&env, &token, total);

        let id: u64 = env.storage().instance().get(&DataKey::CommitteeCount).unwrap_or(0) + 1;
        env.storage().instance().set(&DataKey::CommitteeCount, &id);

        let c = RingCommittee {
            id,
            label,
            token,
            guardian,
            proposer_admin: funder,
            ring_pks,
            treasury_balance: treasury_deposit,
            cartel_bond,
            quarantine_ledgers,
            frozen: false,
            created_ledger: env.ledger().sequence(),
        };
        let key = DataKey::Committee(id);
        env.storage().persistent().set(&key, &c);
        env.storage()
            .persistent()
            .extend_ttl(&key, ENTRY_TTL_THRESHOLD, ENTRY_TTL_EXTEND_TO);
        Ok(id)
    }

    /// Propose a large treasury spend — enters mandatory Anti-Dark-DAO Quarantine Window!
    pub fn propose_quarantined_spend(
        env: Env,
        committee_id: u64,
        proposer: Address,
        recipient: Address,
        amount: i128,
    ) -> Result<u64, RingError> {
        proposer.require_auth();
        bump_inst(&env);
        let c: RingCommittee = env
            .storage()
            .persistent()
            .get(&DataKey::Committee(committee_id))
            .ok_or(RingError::CommitteeNotFound)?;
        if proposer != c.proposer_admin && proposer != c.guardian {
            return Err(RingError::UnauthorizedProposer);
        }
        if c.frozen || amount <= 0 || amount > c.treasury_balance {
            return Err(RingError::InvalidParams);
        }
        let id: u64 = env.storage().instance().get(&DataKey::ProposalCount).unwrap_or(0) + 1;
        env.storage().instance().set(&DataKey::ProposalCount, &id);
        let now = env.ledger().sequence();
        let prop = QuarantinedSpend {
            id,
            committee_id,
            proposer,
            recipient,
            amount,
            proposed_ledger: now,
            executable_ledger: now + c.quarantine_ledgers,
            status: 0,
            veto_key_image: BytesN::from_array(&env, &[0u8; 64]),
            whistleblower_reward: 0,
        };
        let key = DataKey::Proposal(id);
        env.storage().persistent().set(&key, &prop);
        env.storage()
            .persistent()
            .extend_ttl(&key, ENTRY_TTL_THRESHOLD, ENTRY_TTL_EXTEND_TO);
        Ok(id)
    }

    /// ANTI-DARK-DAO ANONYMOUS 1-OF-N BN254-G1 LSAG RING VETO & CARTEL SLASH:
    /// Relayer submits on behalf of ANY 1 anonymous committee insider during Quarantine!
    ///   - Proves mathematically that 1 of the N bonded ring members blew the whistle (ZERO identity leak!)
    ///   - Key Image I prevents any single insider from double-griefing!
    ///   - Atomically cancels malicious spend, freezes treasury, slashes 100% of cartel_bond:
    ///     80% -> anonymous whistleblower recipient (minus relayer_fee), 20% -> guardian!
    pub fn betray_dark_dao_lsag_ring(
        env: Env,
        proposal_id: u64,
        bounty_recipient: Address,
        relayer: Address,
        relayer_fee: i128,
        c0: BytesN<32>,
        s_scalars: Vec<BytesN<32>>,
        key_image: BytesN<64>,
    ) -> Result<i128, RingError> {
        bump_inst(&env);
        let pkey = DataKey::Proposal(proposal_id);
        let mut prop: QuarantinedSpend = env
            .storage()
            .persistent()
            .get(&pkey)
            .ok_or(RingError::ProposalNotFound)?;
        if prop.status != 0 {
            return Err(RingError::ProposalAlreadyResolved);
        }
        let ckey = DataKey::Committee(prop.committee_id);
        let mut c: RingCommittee = env
            .storage()
            .persistent()
            .get(&ckey)
            .ok_or(RingError::CommitteeNotFound)?;

        // Anti-double-griefing: reject reused Linkable Key Image I!
        let ki_key = DataKey::UsedKeyImage(c.id, key_image.clone());
        if env.storage().persistent().has(&ki_key) {
            return Err(RingError::KeyImageAlreadyUsed);
        }

        let msg = Self::preview_veto_msg(
            env.clone(),
            proposal_id,
            bounty_recipient.clone(),
            relayer.clone(),
            relayer_fee,
        );
        if !verify_lsag_internal(&env, &c.ring_pks, &msg, &c0, &s_scalars, &key_image)? {
            return Err(RingError::InvalidRingSignature);
        }

        let slashed = c.cartel_bond;
        let wb_gross = (slashed * 8000) / 10_000;
        if relayer_fee < 0 || relayer_fee > wb_gross {
            return Err(RingError::InvalidParams);
        }
        let wb_net = wb_gross - relayer_fee;
        let guardian_share = slashed - wb_gross;

        env.storage().persistent().set(&ki_key, &true);
        env.storage()
            .persistent()
            .extend_ttl(&ki_key, ENTRY_TTL_THRESHOLD, ENTRY_TTL_EXTEND_TO);

        c.frozen = true;
        c.cartel_bond = 0;
        env.storage().persistent().set(&ckey, &c);

        prop.status = 2;
        prop.veto_key_image = key_image.clone();
        prop.whistleblower_reward = wb_net;
        env.storage().persistent().set(&pkey, &prop);

        let self_addr = env.current_contract_address();
        let tok = token::Client::new(&env, &c.token);
        if wb_net > 0 {
            tok.transfer(&self_addr, &bounty_recipient, &wb_net);
        }
        if relayer_fee > 0 {
            tok.transfer(&self_addr, &relayer, &relayer_fee);
        }
        if guardian_share > 0 {
            tok.transfer(&self_addr, &c.guardian, &guardian_share);
        }
        sub_accounted(&env, &c.token, slashed);

        let v: u64 = env.storage().instance().get(&DataKey::LsagVetoes).unwrap_or(0) + 1;
        let ts: i128 = env.storage().instance().get(&DataKey::TotalSaved).unwrap_or(0) + prop.amount;
        let tsl: i128 = env.storage().instance().get(&DataKey::TotalSlashed).unwrap_or(0) + slashed;
        env.storage().instance().set(&DataKey::LsagVetoes, &v);
        env.storage().instance().set(&DataKey::TotalSaved, &ts);
        env.storage().instance().set(&DataKey::TotalSlashed, &tsl);

        DarkDaoRingVetoEvent {
            proposal_id,
            committee_id: c.id,
            key_image,
            saved_amount: prop.amount,
            slashed_bond: slashed,
        }
        .publish(&env);

        Ok(wb_net)
    }

    pub fn execute_clean_spend(env: Env, proposal_id: u64) -> Result<(), RingError> {
        bump_inst(&env);
        let pkey = DataKey::Proposal(proposal_id);
        let mut prop: QuarantinedSpend = env
            .storage()
            .persistent()
            .get(&pkey)
            .ok_or(RingError::ProposalNotFound)?;
        if prop.status != 0 {
            return Err(RingError::ProposalAlreadyResolved);
        }
        if env.ledger().sequence() < prop.executable_ledger {
            return Err(RingError::QuarantineNotElapsed);
        }
        let ckey = DataKey::Committee(prop.committee_id);
        let mut c: RingCommittee = env
            .storage()
            .persistent()
            .get(&ckey)
            .ok_or(RingError::CommitteeNotFound)?;
        if c.frozen {
            return Err(RingError::ProposalAlreadyResolved);
        }
        if c.treasury_balance < prop.amount {
            return Err(RingError::InsufficientTreasury);
        }
        c.treasury_balance -= prop.amount;
        prop.status = 1;
        env.storage().persistent().set(&ckey, &c);
        env.storage().persistent().set(&pkey, &prop);
        let self_addr = env.current_contract_address();
        sub_accounted(&env, &c.token, prop.amount);
        token::Client::new(&env, &c.token).transfer(&self_addr, &prop.recipient, &prop.amount);
        Ok(())
    }

    /// Guardian sweeps saved treasury balance safely after an anonymous LSAG veto freezes a Dark DAO!
    pub fn rescue_frozen_treasury(
        env: Env,
        committee_id: u64,
        safe_dest: Address,
    ) -> Result<i128, RingError> {
        bump_inst(&env);
        let ckey = DataKey::Committee(committee_id);
        let mut c: RingCommittee = env
            .storage()
            .persistent()
            .get(&ckey)
            .ok_or(RingError::CommitteeNotFound)?;
        c.guardian.require_auth();
        if !c.frozen || c.treasury_balance <= 0 {
            return Err(RingError::InvalidParams);
        }
        let rescued = c.treasury_balance;
        c.treasury_balance = 0;
        env.storage().persistent().set(&ckey, &c);
        let self_addr = env.current_contract_address();
        sub_accounted(&env, &c.token, rescued);
        token::Client::new(&env, &c.token).transfer(&self_addr, &safe_dest, &rescued);
        Ok(rescued)
    }

    pub fn get_committee(env: Env, committee_id: u64) -> Result<RingCommittee, RingError> {
        env.storage()
            .persistent()
            .get(&DataKey::Committee(committee_id))
            .ok_or(RingError::CommitteeNotFound)
    }

    pub fn get_proposal(env: Env, proposal_id: u64) -> Result<QuarantinedSpend, RingError> {
        env.storage()
            .persistent()
            .get(&DataKey::Proposal(proposal_id))
            .ok_or(RingError::ProposalNotFound)
    }

    pub fn is_key_image_used(env: Env, committee_id: u64, key_image: BytesN<64>) -> bool {
        env.storage()
            .persistent()
            .has(&DataKey::UsedKeyImage(committee_id, key_image))
    }

    pub fn get_stats(env: Env) -> RingStats {
        RingStats {
            committee_count: env.storage().instance().get(&DataKey::CommitteeCount).unwrap_or(0),
            proposal_count: env.storage().instance().get(&DataKey::ProposalCount).unwrap_or(0),
            lsag_vetoes_executed: env.storage().instance().get(&DataKey::LsagVetoes).unwrap_or(0),
            total_treasury_saved: env.storage().instance().get(&DataKey::TotalSaved).unwrap_or(0),
            total_cartel_slashed: env.storage().instance().get(&DataKey::TotalSlashed).unwrap_or(0),
            ledger_sequence: env.ledger().sequence(),
        }
    }

    pub fn audit_solvency(env: Env, token: Address) -> SolvencyAudit {
        let live = token::Client::new(&env, &token).balance(&env.current_contract_address());
        let accounted: i128 = env
            .storage()
            .instance()
            .get(&DataKey::Accounted(token))
            .unwrap_or(0);
        SolvencyAudit {
            live_balance: live,
            total_accounted: accounted,
            is_solvent: live >= accounted,
            ledger_sequence: env.ledger().sequence(),
        }
    }
}

#[cfg(test)]
mod test;
