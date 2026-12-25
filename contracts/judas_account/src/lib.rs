#![no_std]

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contractclient, contracterror, contractimpl, contracttype,
    crypto::Hash,
    Address, Bytes, BytesN, Env, Vec,
};

#[cfg(test)]
mod test;

const INSTANCE_TTL_THRESHOLD: u32 = 50_000;
const INSTANCE_TTL_EXTEND_TO: u32 = 500_000;
const MAX_SIGNERS: u32 = 12;

#[allow(dead_code)]
#[contractclient(name = "JudasVaultFreezeClient")]
pub trait JudasVaultFreezeReader {
    fn is_committee_frozen(env: Env, committee_id: u64) -> bool;
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum JudasAccountError {
    NotInitialized = 1,
    FrozenByBetrayal = 2,
    QuorumNotMet = 3,
    InvalidSignerIndex = 4,
    DuplicateSigner = 5,
    InvalidConfig = 6,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MultisigSig {
    pub signer_index: u32,
    pub signature: BytesN<64>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct JudasAccountState {
    pub judas_vault: Address,
    pub committee_id: u64,
    pub threshold_m: u32,
    pub signer_pks: Vec<BytesN<32>>,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    State,
}

fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_TTL_EXTEND_TO);
}

#[contract]
pub struct JudasMultisigAccount;

#[contractimpl]
impl JudasMultisigAccount {
    /// Initializes a native Soroban CustomAccountInterface M-of-N multisig smart account
    /// cryptographically bound to a `JudasVault` committee. The instant a whistleblower triggers
    /// betrayal or SEP-40 oracle equivocation on `judas_vault`, `__check_auth` atomically rejects
    /// ALL outgoing M-of-N transactions!
    pub fn __constructor(
        env: Env,
        judas_vault: Address,
        committee_id: u64,
        threshold_m: u32,
        signer_pks: Vec<BytesN<32>>,
    ) {
        let n = signer_pks.len();
        if n < 2 || n > MAX_SIGNERS || threshold_m < 2 || threshold_m > n {
            panic!("invalid M-of-N threshold config");
        }
        let state = JudasAccountState {
            judas_vault,
            committee_id,
            threshold_m,
            signer_pks,
        };
        env.storage().instance().set(&DataKey::State, &state);
        bump_instance(&env);
    }

    pub fn get_state(env: Env) -> Result<JudasAccountState, JudasAccountError> {
        env.storage()
            .instance()
            .get(&DataKey::State)
            .ok_or(JudasAccountError::NotInitialized)
    }

    /// Live cross-contract query checking whether the linked JUDAS committee has been frozen by betrayal.
    pub fn check_live_freeze(env: Env) -> Result<bool, JudasAccountError> {
        let st = Self::get_state(env.clone())?;
        let client = JudasVaultFreezeClient::new(&env, &st.judas_vault);
        Ok(client.is_committee_frozen(&st.committee_id))
    }
}

#[contractimpl]
impl CustomAccountInterface for JudasMultisigAccount {
    type Signature = Vec<MultisigSig>;
    type Error = JudasAccountError;

    #[allow(non_snake_case)]
    fn __check_auth(
        env: Env,
        signature_payload: Hash<32>,
        signatures: Self::Signature,
        _auth_contexts: Vec<Context>,
    ) -> Result<(), Self::Error> {
        bump_instance(&env);
        let st: JudasAccountState = env
            .storage()
            .instance()
            .get(&DataKey::State)
            .ok_or(JudasAccountError::NotInitialized)?;

        // ATOMIC ANTI-COLLUSION KILL-SWITCH: cross-contract check against JudasVault!
        let vault_client = JudasVaultFreezeClient::new(&env, &st.judas_vault);
        if vault_client.is_committee_frozen(&st.committee_id) {
            return Err(JudasAccountError::FrozenByBetrayal);
        }

        let sig_count = signatures.len();
        if sig_count < st.threshold_m {
            return Err(JudasAccountError::QuorumNotMet);
        }

        let payload_bytes = Bytes::from_slice(&env, &signature_payload.to_array());
        let n = st.signer_pks.len();
        let mut seen_mask: u32 = 0;

        for i in 0..sig_count {
            let entry = signatures.get(i).ok_or(JudasAccountError::QuorumNotMet)?;
            if entry.signer_index >= n {
                return Err(JudasAccountError::InvalidSignerIndex);
            }
            let bit = 1u32 << entry.signer_index;
            if (seen_mask & bit) != 0 {
                return Err(JudasAccountError::DuplicateSigner);
            }
            seen_mask |= bit;
            let pk = st
                .signer_pks
                .get(entry.signer_index)
                .ok_or(JudasAccountError::InvalidSignerIndex)?;
            env.crypto()
                .ed25519_verify(&pk, &payload_bytes, &entry.signature);
        }

        Ok(())
    }
}
