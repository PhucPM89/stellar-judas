#![cfg(test)]

use super::*;
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::{
    testutils::Address as _,
    token::{Client as TokenClient, StellarAssetClient},
    Address, BytesN, Env, String, Vec,
};

fn keypair(seed_byte: u8) -> (SigningKey, [u8; 32]) {
    let sk = SigningKey::from_bytes(&[seed_byte; 32]);
    let pk = sk.verifying_key().to_bytes();
    (sk, pk)
}

fn sign_bytes(env: &Env, sk: &SigningKey, msg: &Bytes) -> BytesN<64> {
    let mut buf = [0u8; 512];
    let len = msg.len() as usize;
    msg.copy_into_slice(&mut buf[..len]);
    let sig = sk.sign(&buf[..len]);
    BytesN::from_array(env, &sig.to_bytes())
}

struct Harness<'a> {
    env: Env,
    client: JudasVaultContractClient<'a>,
    token_id: Address,
    token: TokenClient<'a>,
    funder: Address,
    guardian: Address,
    signers: [(SigningKey, [u8; 32]); 3],
}

fn setup() -> Harness<'static> {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register(JudasVaultContract, ());
    let client = JudasVaultContractClient::new(&env, &contract_id);
    let token_admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(token_admin);
    let token_id = sac.address();
    let token_sac = StellarAssetClient::new(&env, &token_id);
    let token = TokenClient::new(&env, &token_id);

    let funder = Address::generate(&env);
    let guardian = Address::generate(&env);
    token_sac.mint(&funder, &10_000_000_000); // 1,000 XLM

    let signers = [keypair(0x11), keypair(0x22), keypair(0x33)];

    // SAFETY: test harness lifetime
    let client: JudasVaultContractClient<'static> = unsafe { core::mem::transmute(client) };
    let token: TokenClient<'static> = unsafe { core::mem::transmute(token) };

    Harness {
        env,
        client,
        token_id,
        token,
        funder,
        guardian,
        signers,
    }
}

fn default_committee(h: &Harness) -> u64 {
    let mut pks = Vec::new(&h.env);
    for (_, pk) in &h.signers {
        pks.push_back(BytesN::from_array(&h.env, pk));
    }
    h.client.create_committee(
        &h.funder,
        &h.token_id,
        &String::from_str(&h.env, "2-of-3 Bridge Signers"),
        &h.guardian,
        &pks,
        &2,           // 2-of-3
        &100_000_000, // 10 XLM bond per signer (30 XLM total)
        &500_000_000, // 50 XLM treasury
        &8000,        // 80% anonymous whistleblower bounty
    )
}

#[test]
fn test_01_create_committee_and_exact_solvency() {
    let h = setup();
    let cid = default_committee(&h);
    assert_eq!(cid, 1);

    let v = h.client.get_committee(&cid);
    assert_eq!(v.treasury_balance, 500_000_000);
    assert_eq!(v.total_bonded, 300_000_000);
    assert_eq!(v.status, CommitteeStatus::Active);

    let sol = h.client.audit_solvency(&h.token_id);
    assert!(sol.is_solvent);
    assert_eq!(sol.live_balance, 800_000_000);
    assert_eq!(sol.total_accounted, 800_000_000);
    assert_eq!(sol.unattributed_surplus, 0);
}

#[test]
fn test_02_honest_2_of_3_spend_succeeds() {
    let h = setup();
    let cid = default_committee(&h);
    let vendor = Address::generate(&h.env);

    let msg = h.client.preview_honest_spend(&cid, &0, &vendor, &120_000_000);
    let mut sigs = Vec::new(&h.env);
    sigs.push_back(CollusionSig {
        signer_index: 0,
        signature: sign_bytes(&h.env, &h.signers[0].0, &msg),
    });
    sigs.push_back(CollusionSig {
        signer_index: 2,
        signature: sign_bytes(&h.env, &h.signers[2].0, &msg),
    });

    h.client.execute_honest_spend(&cid, &vendor, &120_000_000, &sigs);
    assert_eq!(h.token.balance(&vendor), 120_000_000);
    let v = h.client.get_committee(&cid);
    assert_eq!(v.treasury_balance, 380_000_000);
    assert_eq!(v.nonce, 1);
    assert!(h.client.audit_solvency(&h.token_id).is_solvent);
}

#[test]
fn test_03_judas_betrayal_slashes_cartel_and_pays_anonymous_bn254_stealth_claim() {
    let h = setup();
    let cid = default_committee(&h);
    let attacker_dest = Address::generate(&h.env);
    let fresh_anon_wallet = Address::generate(&h.env);

    // Signers 0 and 1 secretly accept a bribe and sign the malicious drain payload
    let bribe_msg = h.client.preview_bribe_payload(&cid, &7, &attacker_dest, &500_000_000);
    let mut evidence = Vec::new(&h.env);
    evidence.push_back(CollusionSig {
        signer_index: 0,
        signature: sign_bytes(&h.env, &h.signers[0].0, &bribe_msg),
    });
    evidence.push_back(CollusionSig {
        signer_index: 1,
        signature: sign_bytes(&h.env, &h.signers[1].0, &bribe_msg),
    });

    // Signer 1 secretly betrays the cartel using a Protocol 25 BN254 G1 Pedersen Commitment!
    let secret = BytesN::from_array(&h.env, &[0xAB; 32]);
    let commitment = h.client.compute_stealth_commitment(&secret, &fresh_anon_wallet);

    let bounty = h.client.betray_collusion(
        &cid,
        &7,
        &attacker_dest,
        &500_000_000,
        &evidence,
        &commitment,
    );

    // 2 signers x 10 XLM = 20 XLM slashed -> 16 XLM (80%) anonymous whistleblower, 4 XLM (20%) guardian!
    assert_eq!(bounty.slashed_signers_count, 2);
    assert_eq!(bounty.total_slashed_stroops, 200_000_000);
    assert_eq!(bounty.whistleblower_reward, 160_000_000);
    assert_eq!(bounty.victim_compensation, 40_000_000);
    assert_eq!(h.token.balance(&h.guardian), 40_000_000);
    assert_eq!(h.token.balance(&fresh_anon_wallet), 0); // Still unlinkable!

    let v = h.client.get_committee(&cid);
    assert_eq!(v.status, CommitteeStatus::FrozenByBetrayal);
    assert_eq!(v.total_bonded, 100_000_000); // Only honest signer #2 remains bonded!

    // Later, from a zero-history fresh Stellar address, whistleblower claims 16 XLM via BN254 MSM!
    let paid = h.client.claim_anonymous_bounty(&bounty.id, &secret, &fresh_anon_wallet);
    assert_eq!(paid, 160_000_000);
    assert_eq!(h.token.balance(&fresh_anon_wallet), 160_000_000);

    let sol = h.client.audit_solvency(&h.token_id);
    assert!(sol.is_solvent);
    assert_eq!(sol.live_balance, 600_000_000); // 50 XLM protected treasury + 10 XLM honest bond
    assert_eq!(sol.total_accounted, 600_000_000);
}

#[test]
fn test_04_equivocation_double_sign_slashes_signer_and_freezes_vault() {
    let h = setup();
    let cid = default_committee(&h);
    let anon = Address::generate(&h.env);

    let hash_a = BytesN::from_array(&h.env, &[0xAA; 32]);
    let hash_b = BytesN::from_array(&h.env, &[0xBB; 32]);
    let msg_a = h.client.preview_epoch_vote(&cid, &42, &hash_a);
    let msg_b = h.client.preview_epoch_vote(&cid, &42, &hash_b);
    let sig_a = sign_bytes(&h.env, &h.signers[2].0, &msg_a);
    let sig_b = sign_bytes(&h.env, &h.signers[2].0, &msg_b);

    let secret = BytesN::from_array(&h.env, &[0x55; 32]);
    let commitment = h.client.compute_stealth_commitment(&secret, &anon);

    let bounty = h.client.betray_equivocation(
        &cid, &42, &2, &hash_a, &sig_a, &hash_b, &sig_b, &commitment,
    );
    assert_eq!(bounty.betrayal_kind, 2);
    assert_eq!(bounty.total_slashed_stroops, 100_000_000);
    assert_eq!(bounty.whistleblower_reward, 80_000_000);

    let paid = h.client.claim_anonymous_bounty(&bounty.id, &secret, &anon);
    assert_eq!(paid, 80_000_000);
    assert_eq!(h.token.balance(&anon), 80_000_000);
}

#[test]
fn test_05_attack_frozen_vault_blocks_all_spends() {
    let h = setup();
    let cid = default_committee(&h);
    let dest = Address::generate(&h.env);
    let anon = Address::generate(&h.env);

    let bribe = h.client.preview_bribe_payload(&cid, &1, &dest, &100_000_000);
    let mut ev = Vec::new(&h.env);
    ev.push_back(CollusionSig {
        signer_index: 0,
        signature: sign_bytes(&h.env, &h.signers[0].0, &bribe),
    });
    let commitment = h.client.compute_stealth_commitment(&BytesN::from_array(&h.env, &[7; 32]), &anon);
    h.client.betray_collusion(&cid, &1, &dest, &100_000_000, &ev, &commitment);

    // Bribed quorum tries to drain treasury anyway -> BLOCKED!
    let msg = h.client.preview_honest_spend(&cid, &0, &dest, &100_000_000);
    let mut sigs = Vec::new(&h.env);
    sigs.push_back(CollusionSig { signer_index: 1, signature: sign_bytes(&h.env, &h.signers[1].0, &msg) });
    sigs.push_back(CollusionSig { signer_index: 2, signature: sign_bytes(&h.env, &h.signers[2].0, &msg) });
    assert_eq!(
        h.client.try_execute_honest_spend(&cid, &dest, &100_000_000, &sigs),
        Err(Ok(JudasError::CommitteeFrozen))
    );
}

#[test]
fn test_06_attack_frontrun_stealth_claim_with_wrong_recipient_rejected() {
    let h = setup();
    let cid = default_committee(&h);
    let dest = Address::generate(&h.env);
    let real_anon = Address::generate(&h.env);
    let thief_frontrunner = Address::generate(&h.env);

    let bribe = h.client.preview_bribe_payload(&cid, &1, &dest, &10_000_000);
    let mut ev = Vec::new(&h.env);
    ev.push_back(CollusionSig { signer_index: 0, signature: sign_bytes(&h.env, &h.signers[0].0, &bribe) });

    let secret = BytesN::from_array(&h.env, &[0x99; 32]);
    let commitment = h.client.compute_stealth_commitment(&secret, &real_anon);
    let bounty = h.client.betray_collusion(&cid, &1, &dest, &10_000_000, &ev, &commitment);

    // Frontrunner steals `secret` from mempool and substitutes their own address -> BN254 Pedersen binding REJECTS!
    assert_eq!(
        h.client.try_claim_anonymous_bounty(&bounty.id, &secret, &thief_frontrunner),
        Err(Ok(JudasError::InvalidStealthOpening))
    );
}

#[test]
fn test_07_attack_wrong_secret_stealth_claim_rejected() {
    let h = setup();
    let cid = default_committee(&h);
    let dest = Address::generate(&h.env);
    let anon = Address::generate(&h.env);

    let bribe = h.client.preview_bribe_payload(&cid, &2, &dest, &10_000_000);
    let mut ev = Vec::new(&h.env);
    ev.push_back(CollusionSig { signer_index: 0, signature: sign_bytes(&h.env, &h.signers[0].0, &bribe) });

    let commitment = h.client.compute_stealth_commitment(&BytesN::from_array(&h.env, &[0x11; 32]), &anon);
    let bounty = h.client.betray_collusion(&cid, &2, &dest, &10_000_000, &ev, &commitment);

    assert_eq!(
        h.client.try_claim_anonymous_bounty(&bounty.id, &BytesN::from_array(&h.env, &[0x22; 32]), &anon),
        Err(Ok(JudasError::InvalidStealthOpening))
    );
}

#[test]
fn test_08_attack_double_claim_stealth_bounty_rejected() {
    let h = setup();
    let cid = default_committee(&h);
    let dest = Address::generate(&h.env);
    let anon = Address::generate(&h.env);

    let bribe = h.client.preview_bribe_payload(&cid, &3, &dest, &10_000_000);
    let mut ev = Vec::new(&h.env);
    ev.push_back(CollusionSig { signer_index: 0, signature: sign_bytes(&h.env, &h.signers[0].0, &bribe) });

    let secret = BytesN::from_array(&h.env, &[0x33; 32]);
    let commitment = h.client.compute_stealth_commitment(&secret, &anon);
    let bounty = h.client.betray_collusion(&cid, &3, &dest, &10_000_000, &ev, &commitment);

    h.client.claim_anonymous_bounty(&bounty.id, &secret, &anon);
    assert_eq!(
        h.client.try_claim_anonymous_bounty(&bounty.id, &secret, &anon),
        Err(Ok(JudasError::BountyAlreadyClaimed))
    );
}

#[test]
fn test_09_attack_identical_equivocation_hashes_rejected() {
    let h = setup();
    let cid = default_committee(&h);
    let anon = Address::generate(&h.env);
    let hash_a = BytesN::from_array(&h.env, &[0xCC; 32]);
    let msg = h.client.preview_epoch_vote(&cid, &5, &hash_a);
    let sig = sign_bytes(&h.env, &h.signers[0].0, &msg);
    let commitment = h.client.compute_stealth_commitment(&BytesN::from_array(&h.env, &[9; 32]), &anon);

    assert_eq!(
        h.client.try_betray_equivocation(&cid, &5, &0, &hash_a, &sig, &hash_a, &sig, &commitment),
        Err(Ok(JudasError::IdenticalEquivocationHashes))
    );
}

#[test]
fn test_10_attack_invalid_bn254_point_infinity_rejected() {
    let h = setup();
    let cid = default_committee(&h);
    let dest = Address::generate(&h.env);
    let bribe = h.client.preview_bribe_payload(&cid, &1, &dest, &10_000_000);
    let mut ev = Vec::new(&h.env);
    ev.push_back(CollusionSig { signer_index: 0, signature: sign_bytes(&h.env, &h.signers[0].0, &bribe) });

    // 64 zero bytes = point at infinity -> rejected!
    assert_eq!(
        h.client.try_betray_collusion(&cid, &1, &dest, &10_000_000, &ev, &BytesN::from_array(&h.env, &[0u8; 64])),
        Err(Ok(JudasError::InvalidStealthCommitment))
    );
    // Random garbage not on BN254 curve -> rejected!
    assert_eq!(
        h.client.try_betray_collusion(&cid, &1, &dest, &10_000_000, &ev, &BytesN::from_array(&h.env, &[1u8; 64])),
        Err(Ok(JudasError::InvalidStealthCommitment))
    );
}

#[test]
fn test_11_attack_duplicate_accused_signer_in_betrayal_rejected() {
    let h = setup();
    let cid = default_committee(&h);
    let dest = Address::generate(&h.env);
    let anon = Address::generate(&h.env);
    let bribe = h.client.preview_bribe_payload(&cid, &1, &dest, &10_000_000);
    let sig = sign_bytes(&h.env, &h.signers[0].0, &bribe);
    let mut ev = Vec::new(&h.env);
    ev.push_back(CollusionSig { signer_index: 0, signature: sig.clone() });
    ev.push_back(CollusionSig { signer_index: 0, signature: sig });
    let commitment = h.client.compute_stealth_commitment(&BytesN::from_array(&h.env, &[4; 32]), &anon);

    assert_eq!(
        h.client.try_betray_collusion(&cid, &1, &dest, &10_000_000, &ev, &commitment),
        Err(Ok(JudasError::DuplicateAccusedSigner))
    );
}

#[test]
fn test_12_attack_slash_same_signer_twice_rejected() {
    let h = setup();
    let cid = default_committee(&h);
    let dest = Address::generate(&h.env);
    let anon = Address::generate(&h.env);
    let bribe = h.client.preview_bribe_payload(&cid, &1, &dest, &10_000_000);
    let mut ev = Vec::new(&h.env);
    ev.push_back(CollusionSig { signer_index: 0, signature: sign_bytes(&h.env, &h.signers[0].0, &bribe) });
    let commitment = h.client.compute_stealth_commitment(&BytesN::from_array(&h.env, &[5; 32]), &anon);

    h.client.betray_collusion(&cid, &1, &dest, &10_000_000, &ev, &commitment);
    assert_eq!(
        h.client.try_betray_collusion(&cid, &1, &dest, &10_000_000, &ev, &commitment),
        Err(Ok(JudasError::SignerAlreadySlashed))
    );
}

#[test]
#[should_panic]
fn test_13_attack_forged_ed25519_collusion_sig_traps_host() {
    let h = setup();
    let cid = default_committee(&h);
    let dest = Address::generate(&h.env);
    let anon = Address::generate(&h.env);
    let (fake_sk, _) = keypair(0xFE);
    let bribe = h.client.preview_bribe_payload(&cid, &1, &dest, &10_000_000);
    let mut ev = Vec::new(&h.env);
    ev.push_back(CollusionSig { signer_index: 0, signature: sign_bytes(&h.env, &fake_sk, &bribe) });
    let commitment = h.client.compute_stealth_commitment(&BytesN::from_array(&h.env, &[6; 32]), &anon);
    h.client.betray_collusion(&cid, &1, &dest, &10_000_000, &ev, &commitment);
}

#[test]
fn test_14_attack_duplicate_quorum_signer_on_honest_spend_rejected() {
    let h = setup();
    let cid = default_committee(&h);
    let dest = Address::generate(&h.env);
    let msg = h.client.preview_honest_spend(&cid, &0, &dest, &50_000_000);
    let sig = sign_bytes(&h.env, &h.signers[0].0, &msg);
    let mut sigs = Vec::new(&h.env);
    sigs.push_back(CollusionSig { signer_index: 0, signature: sig.clone() });
    sigs.push_back(CollusionSig { signer_index: 0, signature: sig });

    assert_eq!(
        h.client.try_execute_honest_spend(&cid, &dest, &50_000_000, &sigs),
        Err(Ok(JudasError::DuplicateQuorumSigner))
    );
}

#[test]
fn test_15_attack_weak_whistleblower_bps_or_duplicate_signers_rejected() {
    let h = setup();
    let mut pks = Vec::new(&h.env);
    pks.push_back(BytesN::from_array(&h.env, &h.signers[0].1));
    pks.push_back(BytesN::from_array(&h.env, &h.signers[1].1));

    // Whistleblower bps < 50% breaks Nash defection dominance -> rejected!
    assert_eq!(
        h.client.try_create_committee(
            &h.funder, &h.token_id, &String::from_str(&h.env, "Weak"), &h.guardian,
            &pks, &2, &10_000_000, &10_000_000, &2000
        ),
        Err(Ok(JudasError::InvalidBpsConfig))
    );

    // Duplicate signer PKs -> rejected!
    let mut dup = Vec::new(&h.env);
    dup.push_back(BytesN::from_array(&h.env, &h.signers[0].1));
    dup.push_back(BytesN::from_array(&h.env, &h.signers[0].1));
    assert_eq!(
        h.client.try_create_committee(
            &h.funder, &h.token_id, &String::from_str(&h.env, "Dup"), &h.guardian,
            &dup, &2, &10_000_000, &10_000_000, &8000
        ),
        Err(Ok(JudasError::DuplicateSigner))
    );
}

#[test]
fn test_16_global_stats_track_protected_treasury_and_paid_bounties() {
    let h = setup();
    let cid = default_committee(&h);
    let dest = Address::generate(&h.env);
    let anon = Address::generate(&h.env);

    let bribe = h.client.preview_bribe_payload(&cid, &9, &dest, &500_000_000);
    let mut ev = Vec::new(&h.env);
    ev.push_back(CollusionSig { signer_index: 0, signature: sign_bytes(&h.env, &h.signers[0].0, &bribe) });
    ev.push_back(CollusionSig { signer_index: 1, signature: sign_bytes(&h.env, &h.signers[1].0, &bribe) });
    ev.push_back(CollusionSig { signer_index: 2, signature: sign_bytes(&h.env, &h.signers[2].0, &bribe) });

    let secret = BytesN::from_array(&h.env, &[0x77; 32]);
    let commitment = h.client.compute_stealth_commitment(&secret, &anon);
    let b = h.client.betray_collusion(&cid, &9, &dest, &500_000_000, &ev, &commitment);
    h.client.claim_anonymous_bounty(&b.id, &secret, &anon);

    let st = h.client.get_stats();
    assert_eq!(st.committee_count, 1);
    assert_eq!(st.betrayal_count, 1);
    assert_eq!(st.claimed_bounty_count, 1);
    assert_eq!(st.total_slashed_stroops, 300_000_000);
    assert_eq!(st.total_bounties_paid, 240_000_000);
    assert_eq!(st.total_treasury_protected, 500_000_000);
}

// =========================================================================
// JUDAS v2.0 TESTS (SEP-40 Oracle Price Equivocation + Bribe Instability + Freeze)
// =========================================================================

#[test]
fn test_17_v2_sep40_oracle_price_equivocation_slashes_bond_and_locks_stealth_bounty() {
    let h = setup();
    let cid = default_committee(&h);
    let anon = Address::generate(&h.env);
    let asset = String::from_str(&h.env, "BLND/USDC");
    let ts: u64 = 1_766_600_123;

    // Oracle signer #2 signs two conflicting SEP-40 prices ($0.14 vs $14.00) at the same timestamp!
    let msg_a = h.client.preview_sep40_oracle_price(&cid, &asset, &ts, &1_400_000);
    let msg_b = h.client.preview_sep40_oracle_price(&cid, &asset, &ts, &140_000_000);
    let secret = BytesN::from_array(&h.env, &[0x91; 32]);
    let commitment = h.client.compute_stealth_commitment(&secret, &anon);

    assert!(!h.client.is_committee_frozen(&cid));
    let bounty = h.client.betray_oracle_price_equivocation(
        &cid,
        &2,
        &asset,
        &ts,
        &1_400_000,
        &sign_bytes(&h.env, &h.signers[2].0, &msg_a),
        &140_000_000,
        &sign_bytes(&h.env, &h.signers[2].0, &msg_b),
        &commitment,
    );

    assert_eq!(bounty.betrayal_kind, 3);
    assert_eq!(bounty.total_slashed_stroops, 100_000_000);
    assert_eq!(bounty.whistleblower_reward, 80_000_000);
    assert_eq!(bounty.victim_compensation, 20_000_000);
    assert!(h.client.is_committee_frozen(&cid));
    assert_eq!(h.client.get_stats().oracle_slashes_count, 1);

    // Anonymous whistleblower claims 80% via BN254 G1 Pedersen opening
    let paid = h.client.claim_anonymous_bounty(&bounty.id, &secret, &anon);
    assert_eq!(paid, 80_000_000);
    assert_eq!(h.token.balance(&anon), 80_000_000);
    assert!(h.client.audit_solvency(&h.token_id).is_solvent);
}

#[test]
fn test_18_v2_attack_identical_sep40_oracle_prices_rejected() {
    let h = setup();
    let cid = default_committee(&h);
    let anon = Address::generate(&h.env);
    let asset = String::from_str(&h.env, "XLM/USDC");
    let ts: u64 = 1_766_600_200;
    let msg = h.client.preview_sep40_oracle_price(&cid, &asset, &ts, &2_500_000);
    let sig = sign_bytes(&h.env, &h.signers[0].0, &msg);
    let commit = h
        .client
        .compute_stealth_commitment(&BytesN::from_array(&h.env, &[0x12; 32]), &anon);

    let res = h.client.try_betray_oracle_price_equivocation(
        &cid, &0, &asset, &ts, &2_500_000, &sig, &2_500_000, &sig, &commit,
    );
    assert_eq!(res, Err(Ok(JudasError::IdenticalOraclePrices)));
}

#[test]
fn test_19_v2_attack_double_slash_oracle_signer_rejected() {
    let h = setup();
    let cid = default_committee(&h);
    let anon = Address::generate(&h.env);
    let asset = String::from_str(&h.env, "XLM/USDC");
    let ts: u64 = 1_766_600_300;
    let msg_a = h.client.preview_sep40_oracle_price(&cid, &asset, &ts, &2_500_000);
    let msg_b = h.client.preview_sep40_oracle_price(&cid, &asset, &ts, &9_900_000);
    let sig_a = sign_bytes(&h.env, &h.signers[1].0, &msg_a);
    let sig_b = sign_bytes(&h.env, &h.signers[1].0, &msg_b);
    let commit = h
        .client
        .compute_stealth_commitment(&BytesN::from_array(&h.env, &[0x34; 32]), &anon);

    h.client.betray_oracle_price_equivocation(
        &cid, &1, &asset, &ts, &2_500_000, &sig_a, &9_900_000, &sig_b, &commit,
    );
    // Second slash on same signer MUST fail!
    let res = h.client.try_betray_oracle_price_equivocation(
        &cid, &1, &asset, &ts, &2_500_000, &sig_a, &9_900_000, &sig_b, &commit,
    );
    assert_eq!(res, Err(Ok(JudasError::SignerAlreadySlashed)));
}

#[test]
fn test_20_v2_asymmetric_bribe_instability_proves_defection_dominance() {
    let h = setup();
    let cid = default_committee(&h); // 2-of-3, 10 XLM bond each, 80% whistleblower share -> 0.80 * 20 = 16 XLM payoff!

    // Bribe of 12 XLM per signer (< 16 XLM whistleblower payoff) -> Defection DOMINATES!
    let rep_unstable = h.client.compute_bribe_instability(&cid, &120_000_000);
    assert_eq!(rep_unstable.threshold_m, 2);
    assert_eq!(rep_unstable.slashed_pool_stroops, 200_000_000);
    assert_eq!(rep_unstable.whistleblower_payoff, 160_000_000);
    assert!(rep_unstable.defection_dominates);
    assert_eq!(rep_unstable.leverage_bps, 16_000); // 1.60x total bribe destabilized per unit of quorum bond

    // Bribe of 20 XLM per signer (> 16 XLM) -> Cartel could survive without raising bond
    let rep_safe = h.client.compute_bribe_instability(&cid, &200_000_000);
    assert!(!rep_safe.defection_dominates);
}

#[test]
fn test_21_v2_attack_zero_bribe_rejected_and_missing_committee_fails_closed() {
    let h = setup();
    let cid = default_committee(&h);
    assert_eq!(
        h.client.try_compute_bribe_instability(&cid, &0),
        Err(Ok(JudasError::InvalidBribeAmount))
    );
    // Non-existent committee fails closed (frozen = true) for JudusMultisigAccount safety!
    assert!(h.client.is_committee_frozen(&999));
}

#[test]
#[should_panic]
fn test_22_v2_attack_forged_sep40_oracle_sig_traps_host() {
    let h = setup();
    let cid = default_committee(&h);
    let anon = Address::generate(&h.env);
    let asset = String::from_str(&h.env, "USDC/XLM");
    let ts: u64 = 1_766_600_400;
    let msg_a = h.client.preview_sep40_oracle_price(&cid, &asset, &ts, &10_000_000);
    let msg_b = h.client.preview_sep40_oracle_price(&cid, &asset, &ts, &12_000_000);
    // Sign msg_b with WRONG signer key (signer 0 instead of signer 1)
    let sig_a = sign_bytes(&h.env, &h.signers[1].0, &msg_a);
    let bad_sig_b = sign_bytes(&h.env, &h.signers[0].0, &msg_b);
    let commit = h
        .client
        .compute_stealth_commitment(&BytesN::from_array(&h.env, &[0x56; 32]), &anon);
    h.client.betray_oracle_price_equivocation(
        &cid, &1, &asset, &ts, &10_000_000, &sig_a, &12_000_000, &bad_sig_b, &commit,
    );
}
