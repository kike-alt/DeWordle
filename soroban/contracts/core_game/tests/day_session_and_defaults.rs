use core_game::{CoreGameContract, CoreGameContractClient};
use soroban_sdk::testutils::{Address as _, Ledger as _};
use soroban_sdk::{Address, BytesN, Env};

fn setup() -> (Env, CoreGameContractClient<'static>, Address) {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let id = env.register(CoreGameContract, ());
    let client = CoreGameContractClient::new(&env, &id);
    client.init(&admin);
    env.ledger().set_timestamp(100);
    client.set_day_config(&1, &BytesN::from_array(&env, &[1u8; 32]), &6, &200);
    (env, client, admin)
}

#[test]
fn has_session_for_day_tracks_started_sessions_without_auth() {
    let (env, client, _admin) = setup();
    let alice = Address::generate(&env);
    let bob = Address::generate(&env);

    assert!(!client.has_session_for_day(&alice, &1));
    client.create_session(&alice, &1, &0);
    assert!(client.has_session_for_day(&alice, &1));
    assert!(!client.has_session_for_day(&bob, &1), "other player is untouched");
    assert!(!client.has_session_for_day(&alice, &2), "other day is untouched");

    // The view itself must never require a signature.
    env.set_auths(&[]);
    assert!(client.has_session_for_day(&alice, &1));
}

#[test]
fn default_max_attempts_is_bounded_and_persisted() {
    let (env, client, _admin) = setup();

    assert_eq!(client.get_default_max_attempts(), 6);
    client.set_default_max_attempts(&9);
    assert_eq!(client.get_default_max_attempts(), 9);

    assert!(client.try_set_default_max_attempts(&0).is_err());
    assert!(client.try_set_default_max_attempts(&21).is_err());
    assert_eq!(client.get_default_max_attempts(), 9, "invalid values do not persist");
}

#[test]
fn setting_default_max_attempts_requires_admin_auth() {
    let (env, client, _admin) = setup();
    env.set_auths(&[]);

    assert!(client.try_set_default_max_attempts(&8).is_err());
}
