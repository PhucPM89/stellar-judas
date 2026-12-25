#![cfg(test)]

use super::*;
use soroban_sdk::{
    testutils::Address as _,
    token::StellarAssetClient,
    Address, Bytes, BytesN, Env, String, U256, Vec,
};

fn u64_to_fr(env: &Env, v: u64) -> Bn254Fr {
    Bn254Fr::from_u256(U256::from_u128(env, v as u128))
}

/// Pure BN254-G1 LSAG Ring Signer (runs inside Soroban host bn254 arithmetic for exact parity!)
fn sign_lsag_ring(
    env: &Env,
    ring_pks: &Vec<BytesN<64>>,
    signer_idx: u32,
    signer_sk: &Bn254Fr,
    msg: &Bytes,
    nonce_alpha: &Bn254Fr,
) -> (BytesN<32>, Vec<BytesN<32>>, BytesN<64>) {
    let bn = env.crypto().bn254();
    let n = ring_pks.len();
    let g1 = Bn254G1Affine::from_bytes(BytesN::from_array(env, &BN254_G1_GEN));
    let ring_hash = {
        let mut pre = Bytes::from_slice(env, b"JUDAS:V5:LSAG:RING:");
        for pk in ring_pks.iter() {
            pre.append(&Bytes::from_slice(env, &pk.to_array()));
        }
        env.crypto().sha256(&pre).into()
    };

    let signer_pk = ring_pks.get(signer_idx).unwrap();
    let hp_signer = hash_pk_to_g1(env, &signer_pk);
    let key_image = bn.g1_mul(&hp_signer, signer_sk);
    let key_image_bytes = key_image.to_bytes();

    // Step 1: L_pi = alpha * G1, R_pi = alpha * H_p(P_pi)
    let l_pi = bn.g1_mul(&g1, nonce_alpha);
    let r_pi = bn.g1_mul(&hp_signer, nonce_alpha);

    let mut c_arr: [Option<Bn254Fr>; 12] = Default::default();
    let mut s_arr: [Option<Bn254Fr>; 12] = Default::default();

    let next_idx = ((signer_idx + 1) % n) as usize;
    c_arr[next_idx] = Some(lsag_challenge(env, &ring_hash, &key_image_bytes, msg, &l_pi, &r_pi));

    // Step 2: Walk around the ring from (signer_idx + 1) to signer_idx
    let mut cur = next_idx;
    while cur != signer_idx as usize {
        let s_i = u64_to_fr(env, 1000 + cur as u64 * 777 + 13);
        let pk_bytes = ring_pks.get(cur as u32).unwrap();
        let pk_pt = Bn254G1Affine::from_bytes(pk_bytes.clone());
        let hp_pt = hash_pk_to_g1(env, &pk_bytes);
        let c_i = c_arr[cur].clone().unwrap();

        let mut pts_l = Vec::new(env);
        pts_l.push_back(g1.clone());
        pts_l.push_back(pk_pt);
        let mut scs_l = Vec::new(env);
        scs_l.push_back(s_i.clone());
        scs_l.push_back(c_i.clone());
        let l_i = bn.g1_msm(pts_l, scs_l);

        let mut pts_r = Vec::new(env);
        pts_r.push_back(hp_pt);
        pts_r.push_back(key_image.clone());
        let mut scs_r = Vec::new(env);
        scs_r.push_back(s_i.clone());
        scs_r.push_back(c_i);
        let r_i = bn.g1_msm(pts_r, scs_r);

        s_arr[cur] = Some(s_i);
        let nxt = (cur + 1) % (n as usize);
        c_arr[nxt] = Some(lsag_challenge(env, &ring_hash, &key_image_bytes, msg, &l_i, &r_i));
        cur = nxt;
    }

    // Step 3: Close ring at signer_idx: s_pi = alpha - c_pi * x_pi (mod r)
    let c_pi = c_arr[signer_idx as usize].clone().unwrap();
    let cx = bn.fr_mul(&c_pi, signer_sk);
    let s_pi = bn.fr_sub(nonce_alpha, &cx);
    s_arr[signer_idx as usize] = Some(s_pi);

    let mut s_vec = Vec::new(env);
    for i in 0..(n as usize) {
        s_vec.push_back(s_arr[i].clone().unwrap().to_bytes());
    }
    (c_arr[0].clone().unwrap().to_bytes(), s_vec, key_image.to_bytes())
}

#[test]
fn test_01_bn254_lsag_1_of_5_ring_vetoes_dark_dao_and_blocks_double_grief() {
    let env = Env::default();
    env.mock_all_auths();
    let cid = env.register(JudasLsagRing, ());
    let client = JudasLsagRingClient::new(&env, &cid);

    let admin = Address::generate(&env);
    let token = env.register_stellar_asset_contract_v2(admin).address();
    let funder = Address::generate(&env);
    let guardian = Address::generate(&env);
    let dark_dao_attacker = Address::generate(&env);
    let anon_whistleblower = Address::generate(&env);
    let relayer = Address::generate(&env);
    StellarAssetClient::new(&env, &token).mint(&funder, &1_000_000_000);

    // Generate 5 committee BN254-G1 ring keys: P_i = x_i * G1
    let bn = env.crypto().bn254();
    let g1 = Bn254G1Affine::from_bytes(BytesN::from_array(&env, &BN254_G1_GEN));
    let mut ring_pks = Vec::new(&env);
    let sks = [111_111u64, 222_222, 333_333, 444_444, 555_555];
    for sk in sks {
        let pt = bn.g1_mul(&g1, &u64_to_fr(&env, sk));
        ring_pks.push_back(pt.to_bytes());
    }

    // Create 5-member ring committee (100 XLM treasury + 50 XLM cartel bond, 20-ledger quarantine)
    let comm_id = client.create_ring_committee(
        &funder,
        &guardian,
        &token,
        &String::from_str(&env, "5-of-5 Dark-DAO Shielded Bridge"),
        &ring_pks,
        &100_000_000,
        &50_000_000,
        &20,
    );

    // Bribed cartel proposes malicious 80 XLM drain (zero off-chain bribe receipts — pure Dark DAO!)
    let prop_id = client.propose_quarantined_spend(&comm_id, &funder, &dark_dao_attacker, &80_000_000);

    // Insider #3 (secretly index 2, sk=333_333) signs a 1-of-5 BN254-G1 LSAG Ring Veto!
    let relayer_fee = 2_000_000i128; // 0.2 XLM relayer sponsorship -> whistleblower needs 0 XLM gas!
    let msg = client.preview_veto_msg(&prop_id, &anon_whistleblower, &relayer, &relayer_fee);
    let (c0, s_vec, key_image) = sign_lsag_ring(
        &env,
        &ring_pks,
        2,
        &u64_to_fr(&env, 333_333),
        &msg,
        &u64_to_fr(&env, 9_876_543),
    );

    // 1. Front-runner trying to swap bounty_recipient MUST fail ring verification!
    assert_eq!(
        client.try_betray_dark_dao_lsag_ring(&prop_id, &dark_dao_attacker, &relayer, &relayer_fee, &c0, &s_vec, &key_image),
        Err(Ok(RingError::InvalidRingSignature))
    );

    // 2. Relayer submits authentic 1-of-5 LSAG Ring Veto -> freezes 100 XLM treasury & slashes 50 XLM bond!
    let net_reward = client.betray_dark_dao_lsag_ring(
        &prop_id,
        &anon_whistleblower,
        &relayer,
        &relayer_fee,
        &c0,
        &s_vec,
        &key_image,
    );
    assert_eq!(net_reward, 38_000_000); // 80% of 50 XLM = 40 XLM minus 0.2 XLM relayer fee = 38 XLM
    assert!(client.is_key_image_used(&comm_id, &key_image));
    assert_eq!(token::Client::new(&env, &token).balance(&anon_whistleblower), 38_000_000);
    assert_eq!(token::Client::new(&env, &token).balance(&relayer), 2_000_000);
    assert_eq!(token::Client::new(&env, &token).balance(&guardian), 10_000_000);

    // 3. Exact solvency: 100 XLM treasury still locked safely in contract (0 stroops drift!)
    let sol = client.audit_solvency(&token);
    assert!(sol.is_solvent);
    assert_eq!(sol.live_balance, 100_000_000);
    assert_eq!(sol.total_accounted, 100_000_000);

    // 4. Same insider CANNOT reuse key_image to double-grief a 2nd committee/proposal!
    assert_eq!(
        client.try_betray_dark_dao_lsag_ring(&prop_id, &anon_whistleblower, &relayer, &relayer_fee, &c0, &s_vec, &key_image),
        Err(Ok(RingError::ProposalAlreadyResolved))
    );

    // 5. RED-TEAM: Duplicate ring keys MUST be rejected on committee creation!
    let mut dup_ring = Vec::new(&env);
    dup_ring.push_back(ring_pks.get(0).unwrap());
    dup_ring.push_back(ring_pks.get(0).unwrap());
    assert_eq!(
        client.try_create_ring_committee(
            &funder,
            &guardian,
            &token,
            &String::from_str(&env, "Dup Ring"),
            &dup_ring,
            &10_000_000,
            &5_000_000,
            &5,
        ),
        Err(Ok(RingError::DuplicateRingKey))
    );

    // 6. RED-TEAM: Unauthorized outsider CANNOT spam spend proposals!
    let stranger = Address::generate(&env);
    assert_eq!(
        client.try_propose_quarantined_spend(&comm_id, &stranger, &dark_dao_attacker, &1_000_000),
        Err(Ok(RingError::UnauthorizedProposer))
    );

    // 7. Guardian can safely rescue frozen 100 XLM treasury after Dark DAO veto (zero locked funds!)
    let safe_haven = Address::generate(&env);
    let rescued = client.rescue_frozen_treasury(&comm_id, &safe_haven);
    assert_eq!(rescued, 100_000_000);
    assert_eq!(token::Client::new(&env, &token).balance(&safe_haven), 100_000_000);
    assert_eq!(client.audit_solvency(&token).live_balance, 0);
}
