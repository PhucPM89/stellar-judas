#![cfg(test)]

use super::*;
use ed25519_dalek::{Signer, SigningKey};
use judas_vault::{JudasVaultContract, JudasVaultContractClient};
use soroban_sdk::{
    auth::{ContractContext, Context},
    testutils::Address as _,
    token::StellarAssetClient,
    vec, Address, Bytes, BytesN, Env, IntoVal, String, Symbol, Vec,
};

fn sign_bytes(env: &Env, sk: &SigningKey, msg: &Bytes) -> BytesN<64> {
    let mut raw = [0u8; 512];
    let len = msg.len() as usize;
    msg.copy_into_slice(&mut raw[..len]);
    BytesN::from_array(env, &sk.sign(&raw[..len]).to_bytes())
}

#[test]
fn test_judas_multisig_account_passes_honest_quorum_and_freezes_atomically_on_oracle_betrayal() {
    let env = Env::default();
    env.mock_all_auths();

    let token_admin = Address::generate(&env);
    let token_id = env.register_stellar_asset_contract_v2(token_admin).address();
    let funder = Address::generate(&env);
    let guardian = Address::generate(&env);
    let stealth_recip = Address::generate(&env);
    StellarAssetClient::new(&env, &token_id).mint(&funder, &2_000_000_000);

    let sk0 = SigningKey::from_bytes(&[1u8; 32]);
    let sk1 = SigningKey::from_bytes(&[2u8; 32]);
    let sk2 = SigningKey::from_bytes(&[3u8; 32]);
    let mut pks = Vec::new(&env);
    pks.push_back(BytesN::from_array(&env, &sk0.verifying_key().to_bytes()));
    pks.push_back(BytesN::from_array(&env, &sk1.verifying_key().to_bytes()));
    pks.push_back(BytesN::from_array(&env, &sk2.verifying_key().to_bytes()));

    let vault_id = env.register(JudasVaultContract, ());
    let vault = JudasVaultContractClient::new(&env, &vault_id);
    let cid = vault.create_committee(
        &funder,
        &token_id,
        &String::from_str(&env, "Reflector 2-of-3 Oracle Committee"),
        &guardian,
        &pks,
        &2,
        &100_000_000,
        &500_000_000,
        &8000,
    );

    let acct_id = env.register(
        JudasMultisigAccount,
        (vault_id.clone(), cid, 2u32, pks.clone()),
    );
    let acct = JudasMultisigAccountClient::new(&env, &acct_id);
    assert!(!acct.check_live_freeze());

    let payload = BytesN::from_array(&env, &[0x42u8; 32]);
    let ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: token_id.clone(),
            fn_name: Symbol::new(&env, "transfer"),
            args: vec![&env, 100_i128.into_val(&env)],
        }),
    ];

    // 1. Valid 2-of-3 Ed25519 quorum passes __check_auth while Active!
    let mut sigs = Vec::new(&env);
    sigs.push_back(MultisigSig {
        signer_index: 0,
        signature: BytesN::from_array(&env, &sk0.sign(&payload.to_array()).to_bytes()),
    });
    sigs.push_back(MultisigSig {
        signer_index: 1,
        signature: BytesN::from_array(&env, &sk1.sign(&payload.to_array()).to_bytes()),
    });
    assert_eq!(
        env.try_invoke_contract_check_auth::<JudasAccountError>(
            &acct_id,
            &payload,
            sigs.clone().into_val(&env),
            &ctx,
        ),
        Ok(())
    );

    // 2. Duplicate signer rejected
    let mut dup_sigs = Vec::new(&env);
    dup_sigs.push_back(MultisigSig {
        signer_index: 0,
        signature: BytesN::from_array(&env, &sk0.sign(&payload.to_array()).to_bytes()),
    });
    dup_sigs.push_back(MultisigSig {
        signer_index: 0,
        signature: BytesN::from_array(&env, &sk0.sign(&payload.to_array()).to_bytes()),
    });
    assert_eq!(
        env.try_invoke_contract_check_auth::<JudasAccountError>(
            &acct_id,
            &payload,
            dup_sigs.into_val(&env),
            &ctx,
        ),
        Err(Ok(JudasAccountError::DuplicateSigner))
    );

    // 3. Signer #1 commits SEP-40 Oracle Price Equivocation (XLM/USDC = $0.25 vs $0.05 at same timestamp)!
    let asset = String::from_str(&env, "XLM/USDC");
    let ts: u64 = 1_766_600_000;
    let msg_a = vault.preview_sep40_oracle_price(&cid, &asset, &ts, &2_500_000);
    let msg_b = vault.preview_sep40_oracle_price(&cid, &asset, &ts, &500_000);
    let secret = BytesN::from_array(&env, &[0x77u8; 32]);
    let commit = vault.compute_stealth_commitment(&secret, &stealth_recip);

    let bounty = vault.betray_oracle_price_equivocation(
        &cid,
        &1,
        &asset,
        &ts,
        &2_500_000,
        &sign_bytes(&env, &sk1, &msg_a),
        &500_000,
        &sign_bytes(&env, &sk1, &msg_b),
        &commit,
    );
    assert_eq!(bounty.betrayal_kind, 3);
    assert_eq!(bounty.whistleblower_reward, 80_000_000);
    assert!(acct.check_live_freeze());

    // 4. ATOMIC FREEZE: Previously valid 2-of-3 quorum is NOW REJECTED inside __check_auth!
    assert_eq!(
        env.try_invoke_contract_check_auth::<JudasAccountError>(
            &acct_id,
            &payload,
            sigs.into_val(&env),
            &ctx,
        ),
        Err(Ok(JudasAccountError::FrozenByBetrayal))
    );
}

#[test]
#[should_panic(expected = "invalid M-of-N threshold config")]
fn test_judas_account_rejects_over_max_signers_bitmask_bound() {
    let env = Env::default();
    let vault_id = Address::generate(&env);
    let mut pks = Vec::new(&env);
    for i in 0..13u8 {
        pks.push_back(BytesN::from_array(&env, &[i + 1; 32]));
    }
    let _ = env.register(JudasMultisigAccount, (vault_id, 1u64, 2u32, pks));
}
