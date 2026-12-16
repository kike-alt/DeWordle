use soroban_sdk::{contracterror, Address, Env};

const MIN_INTERVAL_SECONDS: u64 = 10;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum RateLimitError {
    RateLimitExceeded = 1,
}

/// Enforces a minimum delay between session-creation calls per player.
pub fn check_and_record(env: &Env, player: &Address) -> Result<(), RateLimitError> {
    let now = env.ledger().timestamp();

    if let Some(last) = env.storage().temporary().get::<Address, u64>(player) {
        if now.saturating_sub(last) < MIN_INTERVAL_SECONDS {
            return Err(RateLimitError::RateLimitExceeded);
        }
    }

    env.storage().temporary().set(player, &now);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use soroban_sdk::testutils::{Address as _, Ledger as _};
    use soroban_sdk::{contract, contractimpl};

    #[contract]
    struct Host;

    #[contractimpl]
    impl Host {}

    fn at(env: &Env, contract: &Address, player: &Address, time: u64) -> Result<(), RateLimitError> {
        env.ledger().set_timestamp(time);
        env.as_contract(contract, || check_and_record(env, player))
    }

    fn stored(env: &Env, contract: &Address, player: &Address) -> Option<u64> {
        env.as_contract(contract, || env.storage().temporary().get(player))
    }

    #[test]
    fn enforces_the_ten_second_boundary() {
        let env = Env::default();
        let contract = env.register(Host, ());
        let player = Address::generate(&env);

        assert_eq!(at(&env, &contract, &player, 100), Ok(()));
        assert_eq!(stored(&env, &contract, &player), Some(100));
        assert_eq!(
            at(&env, &contract, &player, 109),
            Err(RateLimitError::RateLimitExceeded)
        );
        assert_eq!(at(&env, &contract, &player, 110), Ok(()));
        assert_eq!(stored(&env, &contract, &player), Some(110));
    }

    #[test]
    fn players_do_not_block_each_other() {
        let env = Env::default();
        let contract = env.register(Host, ());
        let first = Address::generate(&env);
        let second = Address::generate(&env);

        assert_eq!(at(&env, &contract, &first, 100), Ok(()));
        assert_eq!(at(&env, &contract, &second, 100), Ok(()));
    }
}
