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

// ============================================================================
// JUDAS v3.0 TESTS — BN254-G1 SCHNORR RELAYED CLAIMS & YIELDBLOX OUTLIER KILLER
// ============================================================================

fn build_schnorr_claim_proof(
    h: &Harness,
    bounty_id: u64,
    secret_raw: [u8; 32],
    nonce_raw: [u8; 32],
    recipient: &Address,
    relayer: &Address,
    relayer_fee: i128,
) -> (BytesN<64>, BytesN<64>, BytesN<32>) {
    let mut s_arr = secret_raw;
    s_arr[0] &= 0x1F;
    let mut k_arr = nonce_raw;
    k_arr[0] &= 0x1F;

    let s_bytes = BytesN::from_array(&h.env, &s_arr);
    let k_bytes = BytesN::from_array(&h.env, &k_arr);

    let stealth_pk = h.client.compute_schnorr_stealth_pk(&s_bytes);
    let nonce_r = h.client.compute_schnorr_stealth_pk(&k_bytes);
    let e_bytes = h.client.preview_schnorr_challenge(
        &bounty_id,
        recipient,
        relayer,
        &relayer_fee,
        &stealth_pk,
        &nonce_r,
    );

    let bn = h.env.crypto().bn254();
    let s_fr = soroban_sdk::crypto::bn254::Bn254Fr::from_bytes(s_bytes);
    let k_fr = soroban_sdk::crypto::bn254::Bn254Fr::from_bytes(k_bytes);
    let e_fr = soroban_sdk::crypto::bn254::Bn254Fr::from_bytes(e_bytes);
    let z_fr = bn.fr_add(&k_fr, &bn.fr_mul(&e_fr, &s_fr));
    (stealth_pk, nonce_r, z_fr.to_bytes())
}

#[test]
fn test_23_v3_bn254_schnorr_relayed_zero_trace_claim_succeeds() {
    let h = setup();
    let cid = default_committee(&h);
    let fresh_recipient = Address::generate(&h.env);
    let public_relayer = Address::generate(&h.env);

    // 1. Whistleblower locks ONLY stealth public key P = s * G1 (recipient NOT even chosen yet!)
    let secret = [0x17u8; 32];
    let mut s_masked = secret;
    s_masked[0] &= 0x1F;
    let stealth_pk = h
        .client
        .compute_schnorr_stealth_pk(&BytesN::from_array(&h.env, &s_masked));

    let asset = String::from_str(&h.env, "XLM/USDC");
    let ts: u64 = 1_766_610_000;
    let msg_a = h.client.preview_sep40_oracle_price(&cid, &asset, &ts, &1_200_000);
    let msg_b = h.client.preview_sep40_oracle_price(&cid, &asset, &ts, &5_800_000);
    let sig_a = sign_bytes(&h.env, &h.signers[0].0, &msg_a);
    let sig_b = sign_bytes(&h.env, &h.signers[0].0, &msg_b);

    let bounty = h.client.betray_oracle_price_equivocation(
        &cid, &0, &asset, &ts, &1_200_000, &sig_a, &5_800_000, &sig_b, &stealth_pk,
    );
    assert_eq!(bounty.whistleblower_reward, 80_000_000); // 8.0 XLM

    // 2. Later, whistleblower signs Schnorr PoK off-chain binding fresh_recipient + public_relayer + 0.2 XLM fee
    let relayer_fee: i128 = 2_000_000;
    let (_, nonce_r, response_z) = build_schnorr_claim_proof(
        &h,
        bounty.id,
        secret,
        [0x42u8; 32],
        &fresh_recipient,
        &public_relayer,
        relayer_fee,
    );

    let receipt = h.client.claim_bounty_schnorr_relayed(
        &bounty.id,
        &fresh_recipient,
        &public_relayer,
        &relayer_fee,
        &nonce_r,
        &response_z,
    );
    assert_eq!(receipt.recipient_payout, 78_000_000);
    assert_eq!(receipt.relayer_fee, 2_000_000);
    assert_eq!(h.token.balance(&fresh_recipient), 78_000_000);
    assert_eq!(h.token.balance(&public_relayer), 2_000_000);

    let stats = h.client.get_stats();
    assert_eq!(stats.schnorr_claims_count, 1);
    assert!(h.client.audit_solvency(&h.token_id).is_solvent);
}

#[test]
fn test_24_v3_attack_mempool_frontrun_swap_recipient_or_relayer_rejected() {
    let h = setup();
    let cid = default_committee(&h);
    let honest_recipient = Address::generate(&h.env);
    let honest_relayer = Address::generate(&h.env);
    let mev_attacker = Address::generate(&h.env);

    let secret = [0x19u8; 32];
    let mut s_masked = secret;
    s_masked[0] &= 0x1F;
    let stealth_pk = h
        .client
        .compute_schnorr_stealth_pk(&BytesN::from_array(&h.env, &s_masked));

    let asset = String::from_str(&h.env, "BLND/USDC");
    let ts: u64 = 1_766_610_100;
    let msg_a = h.client.preview_sep40_oracle_price(&cid, &asset, &ts, &2_000_000);
    let msg_b = h.client.preview_sep40_oracle_price(&cid, &asset, &ts, &9_000_000);
    let sig_a = sign_bytes(&h.env, &h.signers[1].0, &msg_a);
    let sig_b = sign_bytes(&h.env, &h.signers[1].0, &msg_b);

    let bounty = h.client.betray_oracle_price_equivocation(
        &cid, &1, &asset, &ts, &2_000_000, &sig_a, &9_000_000, &sig_b, &stealth_pk,
    );

    let relayer_fee: i128 = 1_000_000;
    let (_, nonce_r, response_z) = build_schnorr_claim_proof(
        &h,
        bounty.id,
        secret,
        [0x55u8; 32],
        &honest_recipient,
        &honest_relayer,
        relayer_fee,
    );

    // Attack A: MEV bot intercepts (nonce_r, response_z) in mempool and substitutes recipient!
    let res_swap_rec = h.client.try_claim_bounty_schnorr_relayed(
        &bounty.id,
        &mev_attacker,
        &honest_relayer,
        &relayer_fee,
        &nonce_r,
        &response_z,
    );
    assert_eq!(res_swap_rec, Err(Ok(JudasError::InvalidSchnorrProof)));

    // Attack B: MEV bot substitutes relayer to steal relayer_fee!
    let res_swap_rel = h.client.try_claim_bounty_schnorr_relayed(
        &bounty.id,
        &honest_recipient,
        &mev_attacker,
        &relayer_fee,
        &nonce_r,
        &response_z,
    );
    assert_eq!(res_swap_rel, Err(Ok(JudasError::InvalidSchnorrProof)));

    // Attack C: Relayer inflates its own fee!
    let res_bump_fee = h.client.try_claim_bounty_schnorr_relayed(
        &bounty.id,
        &honest_recipient,
        &honest_relayer,
        &(relayer_fee + 1),
        &nonce_r,
        &response_z,
    );
    assert_eq!(res_bump_fee, Err(Ok(JudasError::InvalidSchnorrProof)));

    // Honest claim still succeeds cleanly afterward
    let ok_rec = h.client.claim_bounty_schnorr_relayed(
        &bounty.id,
        &honest_recipient,
        &honest_relayer,
        &relayer_fee,
        &nonce_r,
        &response_z,
    );
    assert_eq!(ok_rec.recipient_payout, 79_000_000);
}

#[test]
fn test_25_v3_attack_schnorr_replay_invalid_fee_and_non_canonical_z_rejected() {
    let h = setup();
    let cid = default_committee(&h);
    let recipient = Address::generate(&h.env);
    let relayer = Address::generate(&h.env);

    let secret = [0x11u8; 32];
    let mut s_masked = secret;
    s_masked[0] &= 0x1F;
    let stealth_pk = h
        .client
        .compute_schnorr_stealth_pk(&BytesN::from_array(&h.env, &s_masked));

    let asset = String::from_str(&h.env, "XLM/USDC");
    let ts: u64 = 1_766_610_200;
    let msg_a = h.client.preview_sep40_oracle_price(&cid, &asset, &ts, &1_000_000);
    let msg_b = h.client.preview_sep40_oracle_price(&cid, &asset, &ts, &2_000_000);
    let sig_a = sign_bytes(&h.env, &h.signers[0].0, &msg_a);
    let sig_b = sign_bytes(&h.env, &h.signers[0].0, &msg_b);
    let bounty = h.client.betray_oracle_price_equivocation(
        &cid, &0, &asset, &ts, &1_000_000, &sig_a, &2_000_000, &sig_b, &stealth_pk,
    );

    let (_, nonce_r, response_z) = build_schnorr_claim_proof(
        &h,
        bounty.id,
        secret,
        [0x33u8; 32],
        &recipient,
        &relayer,
        1_000_000,
    );

    // Invalid relayer fee (>= payout or negative)
    assert_eq!(
        h.client.try_claim_bounty_schnorr_relayed(
            &bounty.id,
            &recipient,
            &relayer,
            &bounty.whistleblower_reward,
            &nonce_r,
            &response_z,
        ),
        Err(Ok(JudasError::InvalidRelayerFee))
    );
    assert_eq!(
        h.client.try_claim_bounty_schnorr_relayed(
            &bounty.id,
            &recipient,
            &relayer,
            &-1,
            &nonce_r,
            &response_z,
        ),
        Err(Ok(JudasError::InvalidRelayerFee))
    );
    // Non-canonical response_z (>= BN254 r)
    assert_eq!(
        h.client.try_claim_bounty_schnorr_relayed(
            &bounty.id,
            &recipient,
            &relayer,
            &1_000_000,
            &nonce_r,
            &BytesN::from_array(&h.env, &[0xFFu8; 32]),
        ),
        Err(Ok(JudasError::InvalidSchnorrProof))
    );

    // Valid claim once, then replay MUST fail
    h.client.claim_bounty_schnorr_relayed(
        &bounty.id, &recipient, &relayer, &1_000_000, &nonce_r, &response_z,
    );
    assert_eq!(
        h.client.try_claim_bounty_schnorr_relayed(
            &bounty.id, &recipient, &relayer, &1_000_000, &nonce_r, &response_z,
        ),
        Err(Ok(JudasError::BountyAlreadyClaimed))
    );
}

#[test]
fn test_26_v3_honest_sep40_ewma_oracle_updates_and_safe_price_getter() {
    let h = setup();
    let cid = default_committee(&h);
    let asset = String::from_str(&h.env, "BLND/USDC");

    // Guardian configures guard: anchor = $0.10 (1_000_000), max deviation = 15% (1500 bps)
    let g0 = h
        .client
        .configure_oracle_guard(&h.guardian, &cid, &asset, &1_000_000, &1_500);
    assert_eq!(g0.anchor_price, 1_000_000);
    assert!(!g0.circuit_breaker_tripped);
    assert_eq!(h.client.get_safe_oracle_price(&cid, &asset), 1_000_000);

    // Legitimate 2-of-3 quorum submits +10% move ($0.11 = 1_100_000) -> within 15% bound
    let ts: u64 = 1_766_610_500;
    let msg = h
        .client
        .preview_sep40_oracle_price(&cid, &asset, &ts, &1_100_000);
    let mut sigs = Vec::new(&h.env);
    sigs.push_back(CollusionSig {
        signer_index: 0,
        signature: sign_bytes(&h.env, &h.signers[0].0, &msg),
    });
    sigs.push_back(CollusionSig {
        signer_index: 2,
        signature: sign_bytes(&h.env, &h.signers[2].0, &msg),
    });
    let g1 = h
        .client
        .submit_honest_oracle_price(&cid, &asset, &ts, &1_100_000, &sigs);
    // EWMA: (3 * 1_000_000 + 1_100_000) / 4 = 1_025_000
    assert_eq!(g1.anchor_price, 1_025_000);
    assert_eq!(g1.last_price, 1_100_000);
    assert_eq!(g1.updates_count, 1);
    assert_eq!(h.client.get_safe_oracle_price(&cid, &asset), 1_100_000);
}

#[test]
fn test_27_v3_yieldblox_single_price_outlier_slashes_trips_cb_and_pays_schnorr() {
    let h = setup();
    let cid = default_committee(&h);
    let asset = String::from_str(&h.env, "BLND/USDC");
    let fresh_recipient = Address::generate(&h.env);
    let relayer = Address::generate(&h.env);

    // Anchor = $0.10 (1_000_000), max_deviation = 15% (1500 bps)
    h.client
        .configure_oracle_guard(&h.guardian, &cid, &asset, &1_000_000, &1_500);

    // YieldBlox-style exploit: compromised oracle signer 2 signs ONE SINGLE 100x fake price ($10.00 = 100_000_000)
    // ZERO equivocation needed!
    let ts: u64 = 1_766_610_600;
    let fake_price: i128 = 100_000_000;
    let msg = h
        .client
        .preview_sep40_oracle_price(&cid, &asset, &ts, &fake_price);
    let bad_sig = sign_bytes(&h.env, &h.signers[2].0, &msg);

    let secret = [0x1bu8; 32];
    let mut s_masked = secret;
    s_masked[0] &= 0x1F;
    let stealth_pk = h
        .client
        .compute_schnorr_stealth_pk(&BytesN::from_array(&h.env, &s_masked));

    let bounty = h.client.betray_oracle_outlier(
        &cid,
        &2,
        &asset,
        &ts,
        &fake_price,
        &bad_sig,
        &stealth_pk,
    );
    assert_eq!(bounty.betrayal_kind, 4);
    assert_eq!(bounty.total_slashed_stroops, 100_000_000);
    assert_eq!(bounty.whistleblower_reward, 80_000_000);
    // Committee immediately frozen AND circuit breaker tripped -> DeFi consumer fails closed!
    assert!(h.client.is_committee_frozen(&cid));
    assert!(h.client.get_oracle_guard(&cid, &asset).circuit_breaker_tripped);
    assert_eq!(
        h.client.try_get_safe_oracle_price(&cid, &asset),
        Err(Ok(JudasError::CommitteeFrozen))
    );

    // Anonymous whistleblower claims via Relayer-Sponsored BN254-G1 Schnorr proof
    let (_, nonce_r, response_z) = build_schnorr_claim_proof(
        &h,
        bounty.id,
        secret,
        [0x77u8; 32],
        &fresh_recipient,
        &relayer,
        1_500_000,
    );
    let rec = h.client.claim_bounty_schnorr_relayed(
        &bounty.id, &fresh_recipient, &relayer, &1_500_000, &nonce_r, &response_z,
    );
    assert_eq!(rec.recipient_payout, 78_500_000);
    assert_eq!(h.client.get_stats().outlier_slashes_count, 1);
    assert!(h.client.audit_solvency(&h.token_id).is_solvent);
}

#[test]
fn test_28_v3_attack_honest_in_bounds_price_cannot_be_falsely_slashed() {
    let h = setup();
    let cid = default_committee(&h);
    let asset = String::from_str(&h.env, "XLM/USDC");
    h.client
        .configure_oracle_guard(&h.guardian, &cid, &asset, &1_000_000, &1_500);

    // Honest +5% price (1_050_000) MUST NOT be slashable!
    let ts: u64 = 1_766_610_700;
    let msg = h
        .client
        .preview_sep40_oracle_price(&cid, &asset, &ts, &1_050_000);
    let sig = sign_bytes(&h.env, &h.signers[0].0, &msg);
    let pk = h
        .client
        .compute_schnorr_stealth_pk(&BytesN::from_array(&h.env, &[0x12u8; 32]));
    let res = h
        .client
        .try_betray_oracle_outlier(&cid, &0, &asset, &ts, &1_050_000, &sig, &pk);
    assert_eq!(res, Err(Ok(JudasError::PriceWithinSafeBounds)));
    assert!(!h.client.is_committee_frozen(&cid));
}

#[test]
fn test_29_v3_attack_quorum_cannot_push_manipulated_price_past_circuit_breaker() {
    let h = setup();
    let cid = default_committee(&h);
    let asset = String::from_str(&h.env, "BLND/USDC");
    h.client
        .configure_oracle_guard(&h.guardian, &cid, &asset, &1_000_000, &1_000); // 10% max

    // Even a bribed 2-of-3 quorum trying to push +50% (1_500_000) is blocked by circuit breaker!
    let ts: u64 = 1_766_610_800;
    let msg = h
        .client
        .preview_sep40_oracle_price(&cid, &asset, &ts, &1_500_000);
    let mut sigs = Vec::new(&h.env);
    sigs.push_back(CollusionSig {
        signer_index: 0,
        signature: sign_bytes(&h.env, &h.signers[0].0, &msg),
    });
    sigs.push_back(CollusionSig {
        signer_index: 1,
        signature: sign_bytes(&h.env, &h.signers[1].0, &msg),
    });
    let res = h
        .client
        .try_submit_honest_oracle_price(&cid, &asset, &ts, &1_500_000, &sigs);
    assert_eq!(res, Err(Ok(JudasError::OracleCircuitBreakerTripped)));
}

#[test]
fn test_30_v3_attack_non_guardian_guard_config_and_stale_timestamp_rejected() {
    let h = setup();
    let cid = default_committee(&h);
    let attacker = Address::generate(&h.env);
    let asset = String::from_str(&h.env, "XLM/USDC");

    // Non-guardian rejected
    assert_eq!(
        h.client
            .try_configure_oracle_guard(&attacker, &cid, &asset, &1_000_000, &1_500),
        Err(Ok(JudasError::InvalidOracleGuardConfig))
    );
    // Out-of-range deviation bps rejected
    assert_eq!(
        h.client
            .try_configure_oracle_guard(&h.guardian, &cid, &asset, &1_000_000, &50),
        Err(Ok(JudasError::InvalidOracleGuardConfig))
    );
    // Valid config, then stale timestamp update rejected
    h.client
        .configure_oracle_guard(&h.guardian, &cid, &asset, &1_000_000, &1_500);
    let ts1: u64 = 1_766_620_000;
    let msg1 = h
        .client
        .preview_sep40_oracle_price(&cid, &asset, &ts1, &1_050_000);
    let mut sigs1 = Vec::new(&h.env);
    sigs1.push_back(CollusionSig {
        signer_index: 0,
        signature: sign_bytes(&h.env, &h.signers[0].0, &msg1),
    });
    sigs1.push_back(CollusionSig {
        signer_index: 1,
        signature: sign_bytes(&h.env, &h.signers[1].0, &msg1),
    });
    h.client
        .submit_honest_oracle_price(&cid, &asset, &ts1, &1_050_000, &sigs1);

    // Replay older timestamp ts1 - 10 MUST fail
    let msg_stale = h
        .client
        .preview_sep40_oracle_price(&cid, &asset, &(ts1 - 10), &1_050_000);
    let mut sigs_stale = Vec::new(&h.env);
    sigs_stale.push_back(CollusionSig {
        signer_index: 0,
        signature: sign_bytes(&h.env, &h.signers[0].0, &msg_stale),
    });
    sigs_stale.push_back(CollusionSig {
        signer_index: 1,
        signature: sign_bytes(&h.env, &h.signers[1].0, &msg_stale),
    });
    assert_eq!(
        h.client
            .try_submit_honest_oracle_price(&cid, &asset, &(ts1 - 10), &1_050_000, &sigs_stale),
        Err(Ok(JudasError::StaleOracleTimestamp))
    );
}
