use core_game::{CoreGameContract, CoreGameContractClient};
use soroban_sdk::testutils::{Address as _, Events as _, Ledger as _};
use soroban_sdk::{Address, BytesN, Env, Symbol, Val};

fn setup() -> (Env, CoreGameContractClient<'static>, Address) {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let id = env.register(CoreGameContract, ());
    let client = CoreGameContractClient::new(&env, &id);
    client.init(&admin);
    (env, client, admin)
}

#[test]
fn is_day_open_is_false_for_missing_closed_and_unpublished_days() {
    let (env, client, _admin) = setup();

    assert!(!client.is_day_open(&1), "unconfigured day must not be open");

    env.ledger().set_timestamp(100);
    client.set_day_config(&1, &BytesN::from_array(&env, &[1u8; 32]), &6, &200);
    assert!(client.is_day_open(&1));

    env.ledger().set_timestamp(201);
    assert!(!client.is_day_open(&1), "closed day must not be open");

    client.unpublish_day(&1);
    env.ledger().set_timestamp(100);
    assert!(!client.is_day_open(&1), "unpublished day must not be open");
}

#[test]
fn unpublish_day_rejects_new_sessions_and_emits_an_event() {
    let (env, client, _admin) = setup();
    env.ledger().set_timestamp(100);
    client.set_day_config(&1, &BytesN::from_array(&env, &[1u8; 32]), &6, &200);

    let alice = Address::generate(&env);
    client.create_session(&alice, &1, &0);
    client.unpublish_day(&1);

    assert!(
        client.try_create_session(&alice, &1, &1).is_err(),
        "unpublished days must reject new sessions with DayNotActive"
    );

    let events = env.events().all();
    let (_, topics, _) = events.get(events.len() - 1).unwrap();
    assert_eq!(topics.get(0).unwrap(), Symbol::new(&env, "day").into());
    assert_eq!(
        topics.get(1).unwrap(),
        Symbol::new(&env, "unpublished").into()
    );
    let day_id: Val = 1u32.into();
    assert_eq!(topics.get(2).unwrap(), day_id);
}
