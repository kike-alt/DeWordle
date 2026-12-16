#![no_std]

pub mod fixtures;
pub mod word_dictionary;
// Not yet called by the contract entry points.
#[allow(dead_code)]
mod session_rate_limit;

use dewordle_auth::{require_admin, set_admin};
use dewordle_types::{DayConfig, GuessResult, PlayerStreak, Session, SessionStatus};
use dewordle_utils::metadata::{self, ContractMetadata, MetadataDefaults};
use dewordle_utils::{current_day_id, ReentrancyGuard};
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, Address, Bytes, BytesN,
    Env, Symbol,
};
use soroban_sdk::xdr::ToXdr;

const MAX_ATTEMPTS_LIMIT: u32 = 20;
/// Contract-wide fallback used until an admin sets a different default.
pub const DEFAULT_MAX_ATTEMPTS: u32 = 6;
/// A new session nonce must be within this distance of the highest nonce the
/// player has used, so nonces cannot be pre-generated arbitrarily far ahead
/// and old nonce records can be pruned once they fall behind the window.
pub const NONCE_WINDOW: u32 = 1_000;

/// Window after a day's `closes_at` during which its puzzle may be revealed
/// (24 hours). Reveals later than this fail with `CoreGameError::RevealExpired`.
pub const REVEAL_WINDOW_SECS: u64 = 86_400;

/// Persistent-storage TTL policy applied when a session is finalized: when a
/// touched entry has fewer than `TTL_THRESHOLD` ledgers left, extend it to
/// `TTL_EXTEND_TO` (at least 100,000 ledgers).
pub const TTL_THRESHOLD: u32 = 50_000;
pub const TTL_EXTEND_TO: u32 = 100_000;

#[derive(Clone)]
#[contracttype]
enum DataKey {
    DayConfig(u32),
    Session(BytesN<32>),
    SessionNonce(Address, u32),
    /// Highest session nonce the player has used.
    HighestNonce(Address),
    Streak(Address),
    Paused,
    /// Granular flags: pausing guesses leaves reads (and sessions) available.
    PauseGuesses,
    PauseSessions,
    /// Set when a player starts a session for a given day.
    PlayerDayPlayed(Address, u32),
    /// Admin-configured fallback max attempts, stored in instance storage.
    DefaultMaxAttempts,
}

#[derive(Clone)]
#[contracterror]
#[repr(u32)]
pub enum CoreGameError {
    AlreadyInitialized = 1,
    InvalidMaxAttempts = 2,
    DayNotFound = 3,
    DayNotActive = 4,
    DayClosed = 5,
    NonceAlreadyUsed = 6,
    SessionNotFound = 7,
    UnauthorizedSessionOwner = 8,
    SessionAlreadyFinalized = 9,
    AttemptLimitReached = 10,
    SessionStillInProgress = 11,
    InvalidCommitment = 13,
    ContractPaused = 14,
    /// `pause_subsystem` was called with a name other than `guesses` or `sessions`.
    InvalidSubsystem = 15,
}

#[derive(Clone)]
#[contracttype]
pub struct GameConfig {
    pub word_length: u32,
    pub max_attempts: u32,
    pub status: bool,
}

/// Names of the public entrypoints; hashed into `get_metadata().abi_hash`.
/// Update this list (and bump the version) whenever the public ABI changes.
const METADATA_DEFAULTS: MetadataDefaults = MetadataDefaults {
    version: 4,
    abi_descriptor: "create_session\nfinalize_session\nget_day_config\nget_default_max_attempts\nget_game_config\nget_metadata\nget_rotate_schedule\nget_session\nget_streak\nhas_session_for_day\ninit\nis_nonce_used\nis_paused\nis_subsystem_paused\npause\npause_subsystem\nset_day_config\nset_default_max_attempts\nset_rotate_schedule\nsubmit_guess\nupdate_metadata\nversion",
    min_sdk_version: "0.1.0",
};

#[contract]
pub struct CoreGameContract;

#[contractimpl]
impl CoreGameContract {
    pub fn init(env: Env, admin: Address) {
        if env.storage().instance().has(&Symbol::new(&env, "initialized")) {
            panic_with_error!(&env, CoreGameError::AlreadyInitialized);
        }

        set_admin(&env, &admin);
        env.storage()
            .instance()
            .set(&Symbol::new(&env, "initialized"), &true);
        env.storage().instance().set(&DataKey::Paused, &false);
        metadata::store_defaults(&env, &METADATA_DEFAULTS);
        env.events()
            .publish((Symbol::new(&env, "core_game"), Symbol::new(&env, "initialized")), admin);
    }

    /// Pauses or resumes the contract. `reason_code` is stored and emitted
    /// (for example 1 = Maintenance, 2 = Emergency, 3 = Migration); unpausing
    /// clears it back to 0.
    pub fn pause(env: Env, paused: bool, reason_code: u32) {
        require_admin(&env);
        let stored_reason = if paused { reason_code } else { 0 };
        env.storage().instance().set(&DataKey::Paused, &paused);
        env.storage().instance().set(&DataKey::PauseReason, &stored_reason);
        env.events().publish(
            (Symbol::new(&env, "core_game"), Symbol::new(&env, "paused")),
            (paused, stored_reason),
        );
    }

    /// Reason code of the active pause, or 0 when not paused / none given.
    pub fn get_pause_reason(env: Env) -> u32 {
        env.storage().instance().get(&DataKey::PauseReason).unwrap_or(0)
    }

    /// Merkle root registered for `word_len` (4..=8), if any.
    pub fn get_word_dictionary_root(env: Env, word_len: u32) -> Option<BytesN<32>> {
        word_dictionary::get_word_dictionary_root(&env, word_len)
    }

    pub fn is_paused(env: Env) -> bool {
        env.storage().instance().get(&DataKey::Paused).unwrap_or(false)
    }

    /// Pauses or resumes one subsystem (`guesses` or `sessions`) without
    /// touching the global flag, so read queries keep working.
    pub fn pause_subsystem(env: Env, subsystem: Symbol, paused: bool) {
        require_admin(&env);
        let key = Self::subsystem_key(&env, &subsystem);
        env.storage().instance().set(&key, &paused);
        env.events().publish(
            (Symbol::new(&env, "core_game"), Symbol::new(&env, "subsystem_paused"), subsystem),
            paused,
        );
    }

    pub fn is_subsystem_paused(env: Env, subsystem: Symbol) -> bool {
        let key = Self::subsystem_key(&env, &subsystem);
        env.storage().instance().get(&key).unwrap_or(false)
    }

    pub fn set_rotate_schedule(env: Env, schedule_secs: u64) {
        require_admin(&env);
        env.storage().instance().set(&Symbol::new(&env, "rotate_schedule"), &schedule_secs);
    }

    pub fn get_rotate_schedule(env: Env) -> u64 {
        env.storage().instance().get(&Symbol::new(&env, "rotate_schedule")).unwrap_or(86400)
    }

    pub fn get_game_config(env: Env) -> GameConfig {
        let day_id = current_day_id(&env);
        let config = Self::get_day_config_internal(&env, day_id);
        GameConfig {
            word_length: 5,
            max_attempts: config.max_attempts,
            status: config.published,
        }
    }

    pub fn set_day_config(
        env: Env,
        day_id: u32,
        puzzle_commitment: BytesN<32>,
        max_attempts: u32,
        closes_at: u64,
    ) {
        require_admin(&env);

        if max_attempts == 0 || max_attempts > MAX_ATTEMPTS_LIMIT {
            panic_with_error!(&env, CoreGameError::InvalidMaxAttempts);
        }

        // A day that is already closed would lock every player out at once.
        if closes_at <= env.ledger().timestamp() {
            panic_with_error!(&env, CoreGameError::InvalidClosesAt);
        }

        let config = DayConfig {
            day_id,
            puzzle_commitment,
            max_attempts,
            closes_at,
            published: true,
        };

        env.storage()
            .persistent()
            .set(&DataKey::DayConfig(day_id), &config);

        env.events()
            .publish((Symbol::new(&env, "day"), Symbol::new(&env, "published"), day_id), config);
    }

    /// Admin-only: reveals the word behind a day's commitment. The word and
    /// salt must hash (sha256 of salt then word) to the stored commitment, and
    /// the reveal must arrive no later than `REVEAL_WINDOW_SECS` after the
    /// day's `closes_at`.
    pub fn reveal_puzzle(env: Env, day_id: u32, word: Bytes, salt: Bytes) {
        require_admin(&env);
        let config = Self::get_day_config_internal(&env, day_id);

        if env.ledger().timestamp() > config.closes_at.saturating_add(REVEAL_WINDOW_SECS) {
            panic_with_error!(&env, CoreGameError::RevealExpired);
        }

        let mut preimage = salt;
        preimage.append(&word);
        let digest: BytesN<32> = env.crypto().sha256(&preimage).into();
        if digest != config.puzzle_commitment {
            panic_with_error!(&env, CoreGameError::InvalidCommitment);
        }

        env.storage().persistent().set(&DataKey::Revealed(day_id), &word);
        env.events()
            .publish((Symbol::new(&env, "day"), Symbol::new(&env, "revealed"), day_id), word);
    }

    pub fn create_session(env: Env, player: Address, day_id: u32, nonce: u32) -> BytesN<32> {
        Self::require_not_paused(&env);
        Self::require_subsystem_active(&env, DataKey::PauseSessions);
        player.require_auth();
        let config = Self::get_day_config_internal(&env, day_id);

        if !config.published {
            panic_with_error!(&env, CoreGameError::DayNotActive);
        }

        if env.ledger().timestamp() > config.closes_at {
            panic_with_error!(&env, CoreGameError::DayClosed);
        }

        let nonce_key = DataKey::SessionNonce(player.clone(), nonce);
        if env.storage().persistent().has(&nonce_key) {
            panic_with_error!(&env, CoreGameError::NonceAlreadyUsed);
        }

        let highest: u32 = env
            .storage()
            .persistent()
            .get(&DataKey::HighestNonce(player.clone()))
            .unwrap_or(0);
        if nonce > highest.saturating_add(NONCE_WINDOW)
            || nonce.saturating_add(NONCE_WINDOW) < highest
        {
            panic_with_error!(&env, CoreGameError::StaleNonce);
        }
        if nonce > highest {
            env.storage()
                .persistent()
                .set(&DataKey::HighestNonce(player.clone()), &nonce);
        }

        let session_id = Self::derive_session_id(&env, &player, day_id, nonce);

        let session = Session {
            id: session_id.clone(),
            player: player.clone(),
            day_id,
            attempts_used: 0,
            max_attempts: config.max_attempts,
            status: SessionStatus::InProgress,
            finalized: false,
            started_at: env.ledger().timestamp(),
            updated_at: env.ledger().timestamp(),
        };

        env.storage()
            .persistent()
            .set(&DataKey::Session(session_id.clone()), &session);
        env.storage().persistent().set(&nonce_key, &true);
        env.storage().persistent().set(
            &DataKey::PlayerDayPlayed(player.clone(), day_id),
            &true,
        );

        env.events().publish(
            (Symbol::new(&env, "session"), Symbol::new(&env, "started"), player, day_id),
            session_id.clone(),
        );

        session_id
    }

    pub fn submit_guess(
        env: Env,
        player: Address,
        session_id: BytesN<32>,
        guess_commitment: BytesN<32>,
        outcome_code: u32,
        is_correct: bool,
    ) -> GuessResult {
        Self::require_not_paused(&env);
        Self::require_subsystem_active(&env, DataKey::PauseGuesses);
        player.require_auth();
        if guess_commitment == BytesN::from_array(&env, &[0; 32]) {
            panic_with_error!(&env, CoreGameError::InvalidCommitment);
        }

        let mut session = Self::get_session_internal(&env, &session_id);

        if session.player != player {
            panic_with_error!(&env, CoreGameError::UnauthorizedSessionOwner);
        }

        if session.finalized {
            panic_with_error!(&env, CoreGameError::SessionAlreadyFinalized);
        }

        if session.attempts_used >= session.max_attempts {
            panic_with_error!(&env, CoreGameError::AttemptLimitReached);
        }

        session.attempts_used += 1;
        session.updated_at = env.ledger().timestamp();

        if is_correct {
            session.status = SessionStatus::Won;
        } else if session.attempts_used >= session.max_attempts {
            session.status = SessionStatus::Lost;
        }

        let result = GuessResult {
            attempt_no: session.attempts_used,
            outcome_code,
            is_correct,
        };

        env.storage()
            .persistent()
            .set(&DataKey::Session(session_id.clone()), &session);

        env.events().publish(
            (Symbol::new(&env, "guess"), Symbol::new(&env, "submitted"), session_id),
            (guess_commitment, result.clone()),
        );

        result
    }

    pub fn finalize_session(env: Env, player: Address, session_id: BytesN<32>) -> Session {
        Self::require_not_paused(&env);
        player.require_auth();
        // Settlement path (where rewards/achievements get triggered): no nested entry.
        let _guard = ReentrancyGuard::enter(&env);
        let mut session = Self::get_session_internal(&env, &session_id);

        if session.player != player {
            panic_with_error!(&env, CoreGameError::UnauthorizedSessionOwner);
        }

        if session.finalized {
            panic_with_error!(&env, CoreGameError::SessionAlreadyFinalized);
        }

        if matches!(session.status, SessionStatus::InProgress) {
            panic_with_error!(&env, CoreGameError::SessionStillInProgress);
        }

        let won = matches!(session.status, SessionStatus::Won);
        session.finalized = true;
        session.status = SessionStatus::Finalized;
        session.updated_at = env.ledger().timestamp();
        env.storage()
            .persistent()
            .set(&DataKey::Session(session_id.clone()), &session);

        Self::update_streak(&env, &player, won);

        // Keep the finalized session and the player's streak from archiving.
        env.storage().persistent().extend_ttl(
            &DataKey::Session(session_id.clone()),
            TTL_THRESHOLD,
            TTL_EXTEND_TO,
        );
        let streak_key = DataKey::Streak(player.clone());
        if env.storage().persistent().has(&streak_key) {
            env.storage()
                .persistent()
                .extend_ttl(&streak_key, TTL_THRESHOLD, TTL_EXTEND_TO);
        }

        env.events()
            .publish((Symbol::new(&env, "session"), Symbol::new(&env, "finalized"), session_id), player);

        session
    }

    pub fn get_session(env: Env, session_id: BytesN<32>) -> Session {
        Self::get_session_internal(&env, &session_id)
    }

    pub fn get_day_config(env: Env, day_id: u32) -> DayConfig {
        Self::get_day_config_internal(&env, day_id)
    }

    /// Read-only helper: whether `player` has already started a session for
    /// `day_id`. No auth and no state mutation.
    pub fn has_session_for_day(env: Env, player: Address, day_id: u32) -> bool {
        env.storage()
            .persistent()
            .get(&DataKey::PlayerDayPlayed(player, day_id))
            .unwrap_or(false)
    }

    /// Contract-wide fallback for max attempts, defaulting to six.
    pub fn get_default_max_attempts(env: Env) -> u32 {
        env.storage()
            .instance()
            .get(&DataKey::DefaultMaxAttempts)
            .unwrap_or(DEFAULT_MAX_ATTEMPTS)
    }

    /// Admin-only override of the contract-wide max-attempts default.
    pub fn set_default_max_attempts(env: Env, max_attempts: u32) {
        require_admin(&env);
        if max_attempts == 0 || max_attempts > MAX_ATTEMPTS_LIMIT {
            panic_with_error!(&env, CoreGameError::InvalidMaxAttempts);
        }
        env.storage()
            .instance()
            .set(&DataKey::DefaultMaxAttempts, &max_attempts);
    }

    pub fn get_streak(env: Env, player: Address) -> PlayerStreak {
        env.storage()
            .persistent()
            .get(&DataKey::Streak(player))
            .unwrap_or(PlayerStreak {
                current: 0,
                max: 0,
                last_day_played: 0,
            })
    }

    pub fn is_nonce_used(env: Env, player: Address, nonce: u32) -> bool {
        env.storage()
            .persistent()
            .has(&DataKey::SessionNonce(player, nonce))
    }

    /// Version, ABI hash and minimum SDK version, for compatibility checks.
    pub fn get_metadata(env: Env) -> ContractMetadata {
        metadata::read_or_default(&env, &METADATA_DEFAULTS)
    }

    /// Admin-only: record the new metadata after an upgrade.
    pub fn update_metadata(
        env: Env,
        version: u32,
        abi_hash: BytesN<32>,
        min_sdk_version: soroban_sdk::String,
    ) {
        require_admin(&env);
        metadata::update(
            &env,
            &ContractMetadata {
                version,
                abi_hash,
                min_sdk_version,
            },
        );
    }

    pub fn version(env: Env) -> u32 {
        env.events().publish(
            (Symbol::new(&env, "module"), Symbol::new(&env, "core_game")),
            3u32,
        );
        3
    }
}

impl CoreGameContract {
    fn get_day_config_internal(env: &Env, day_id: u32) -> DayConfig {
        env.storage()
            .persistent()
            .get(&DataKey::DayConfig(day_id))
            .unwrap_or_else(|| panic_with_error!(env, CoreGameError::DayNotFound))
    }

    fn get_session_internal(env: &Env, session_id: &BytesN<32>) -> Session {
        env.storage()
            .persistent()
            .get(&DataKey::Session(session_id.clone()))
            .unwrap_or_else(|| panic_with_error!(env, CoreGameError::SessionNotFound))
    }

    fn derive_session_id(env: &Env, player: &Address, day_id: u32, nonce: u32) -> BytesN<32> {
        let preimage = (
            player.clone(),
            day_id,
            nonce,
            env.ledger().sequence(),
            env.ledger().timestamp(),
        );

        let preimage_bytes = preimage.to_xdr(env);
        env.crypto().sha256(&preimage_bytes).into()
    }

    fn update_streak(env: &Env, player: &Address, won: bool) {
        let before = env
            .storage()
            .persistent()
            .get(&DataKey::Streak(player.clone()))
            .unwrap_or(PlayerStreak {
                current: 0,
                max: 0,
                last_day_played: 0,
            });
        let mut streak = before.clone();

        let day = current_day_id(env);

        if won {
            if streak.last_day_played + 1 == day {
                streak.current = streak.current.checked_add(1).unwrap_or(streak.current);
            } else if streak.last_day_played != day {
                streak.current = 1;
            }
            if streak.current > streak.max {
                streak.max = streak.current;
            }
            streak.last_day_played = day;
        } else {
            // A loss resets the streak. If it is already zero there is nothing
            // to change, so skip the storage write and the event entirely.
            if streak.current == 0 {
                return;
            }
            streak.current = 0;
            streak.last_day_played = day;
        }

        // Skip the write and event when nothing actually changed.
        if streak.current == before.current
            && streak.max == before.max
            && streak.last_day_played == before.last_day_played
        {
            return;
        }

        env.storage()
            .persistent()
            .set(&DataKey::Streak(player.clone()), &streak);

        env.events()
            .publish((Symbol::new(env, "streak"), Symbol::new(env, "updated"), player.clone()), streak);
    }

    fn subsystem_key(env: &Env, subsystem: &Symbol) -> DataKey {
        if *subsystem == Symbol::new(env, "guesses") {
            DataKey::PauseGuesses
        } else if *subsystem == Symbol::new(env, "sessions") {
            DataKey::PauseSessions
        } else {
            panic_with_error!(env, CoreGameError::InvalidSubsystem)
        }
    }

    fn require_subsystem_active(env: &Env, key: DataKey) {
        if env.storage().instance().get(&key).unwrap_or(false) {
            panic_with_error!(env, CoreGameError::ContractPaused);
        }
    }

    fn require_not_paused(env: &Env) {
        if env.storage().instance().get(&DataKey::Paused).unwrap_or(false) {
            panic_with_error!(env, CoreGameError::ContractPaused);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use soroban_sdk::testutils::Address as _;

    fn setup() -> (Env, Address, Address) {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let contract_id = env.register(CoreGameContract, ());
        let client = CoreGameContractClient::new(&env, &contract_id);
        client.init(&admin);
        (env, admin, contract_id)
    }

    fn publish_day(env: &Env, client: &CoreGameContractClient<'_>, day_id: u32) {
        let commitment = BytesN::from_array(env, &[1u8; 32]);
        client.set_day_config(&day_id, &commitment, &6, &u64::MAX);
    }

    #[test]
    fn init_sets_unpaused_state() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        assert!(!client.is_paused());
    }

    #[test]
    #[should_panic]
    fn init_twice_panics() {
        let (env, admin, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        client.init(&admin);
    }

    #[test]
    fn pause_and_unpause() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        client.pause(&true, &1);
        assert!(client.is_paused());
        client.pause(&false, &0);
        assert!(!client.is_paused());
    }

    #[test]
    #[should_panic(expected = "Error(Contract, #2)")]
    fn set_day_config_above_max_attempts_limit_panics() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        let commitment = BytesN::from_array(&env, &[1u8; 32]);
        client.set_day_config(&1, &commitment, &(MAX_ATTEMPTS_LIMIT + 1), &u64::MAX);
    }

    #[test]
    #[should_panic]
    fn create_session_when_paused_panics() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        client.pause(&true, &1);
        let player = Address::generate(&env);
        client.create_session(&player, &1, &0);
    }

    #[test]
    fn create_session_success() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        let player = Address::generate(&env);
        let session_id = client.create_session(&player, &1, &0);
        let session = client.get_session(&session_id);
        assert_eq!(session.player, player);
        assert_eq!(session.day_id, 1);
        assert!(!session.finalized);
    }

    #[test]
    #[should_panic]
    fn nonce_reuse_panics() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        let player = Address::generate(&env);
        client.create_session(&player, &1, &0);
        client.create_session(&player, &1, &0);
    }

    #[test]
    fn is_nonce_used_returns_true_after_session() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        let player = Address::generate(&env);
        assert!(!client.is_nonce_used(&player, &0));
        client.create_session(&player, &1, &0);
        assert!(client.is_nonce_used(&player, &0));
    }

    #[test]
    fn submit_guess_increments_attempts() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        let player = Address::generate(&env);
        let session_id = client.create_session(&player, &1, &0);
        let commitment = BytesN::from_array(&env, &[2u8; 32]);
        let result = client.submit_guess(&player, &session_id, &commitment, &1, &false);
        assert_eq!(result.attempt_no, 1);
        assert!(!result.is_correct);
    }

    #[test]
    #[should_panic]
    fn submit_guess_zero_commitment_panics() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        let player = Address::generate(&env);
        let session_id = client.create_session(&player, &1, &0);
        let zero = BytesN::from_array(&env, &[0u8; 32]);
        client.submit_guess(&player, &session_id, &zero, &0, &false);
    }

    #[test]
    #[should_panic]
    fn submit_guess_wrong_player_panics() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        let player = Address::generate(&env);
        let other = Address::generate(&env);
        let session_id = client.create_session(&player, &1, &0);
        let commitment = BytesN::from_array(&env, &[2u8; 32]);
        client.submit_guess(&other, &session_id, &commitment, &1, &false);
    }

    #[test]
    fn finalize_session_after_win() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        let player = Address::generate(&env);
        let session_id = client.create_session(&player, &1, &0);
        let commitment = BytesN::from_array(&env, &[2u8; 32]);
        client.submit_guess(&player, &session_id, &commitment, &1, &true);
        let session = client.finalize_session(&player, &session_id);
        assert!(session.finalized);
    }

    #[test]
    #[should_panic]
    fn finalize_in_progress_session_panics() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        let player = Address::generate(&env);
        let session_id = client.create_session(&player, &1, &0);
        client.finalize_session(&player, &session_id);
    }

    #[test]
    #[should_panic]
    fn finalize_twice_panics() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        let player = Address::generate(&env);
        let session_id = client.create_session(&player, &1, &0);
        let commitment = BytesN::from_array(&env, &[2u8; 32]);
        client.submit_guess(&player, &session_id, &commitment, &1, &true);
        client.finalize_session(&player, &session_id);
        client.finalize_session(&player, &session_id);
    }

    #[test]
    fn attempt_limit_reached_sets_lost() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        let player = Address::generate(&env);
        let session_id = client.create_session(&player, &1, &0);
        for i in 0..6u8 {
            let commitment = BytesN::from_array(&env, &[i + 2; 32]);
            client.submit_guess(&player, &session_id, &commitment, &0, &false);
        }
        let session = client.get_session(&session_id);
        assert!(matches!(session.status, SessionStatus::Lost));
    }

    #[test]
    fn event_topics_match_fixtures() {
        assert_eq!(fixtures::TOPIC_SESSION_STARTED, ("session", "started"));
        assert_eq!(fixtures::TOPIC_GUESS_SUBMITTED, ("guess", "submitted"));
        assert_eq!(fixtures::TOPIC_SESSION_FINALIZED, ("session", "finalized"));
        assert_eq!(fixtures::TOPIC_DAY_PUBLISHED, ("day", "published"));
        assert_eq!(fixtures::TOPIC_STREAK_UPDATED, ("streak", "updated"));
        assert_eq!(fixtures::TOPIC_CORE_GAME_PAUSED, ("core_game", "paused"));
    }

    #[test]
    fn test_game_loss_on_sixth_incorrect_guess() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        let player = Address::generate(&env);
        let session_id = client.create_session(&player, &1, &0);
        for i in 0..5u8 {
            let commitment = BytesN::from_array(&env, &[i + 2; 32]);
            let res = client.submit_guess(&player, &session_id, &commitment, &0, &false);
            assert_eq!(res.attempt_no, (i + 1) as u32);
            assert!(!res.is_correct);
            let s = client.get_session(&session_id);
            assert!(matches!(s.status, SessionStatus::InProgress));
        }
        let final_commitment = BytesN::from_array(&env, &[7u8; 32]);
        let res = client.submit_guess(&player, &session_id, &final_commitment, &0, &false);
        assert_eq!(res.attempt_no, 6);
        assert!(!res.is_correct);
        let session = client.get_session(&session_id);
        assert!(matches!(session.status, SessionStatus::Lost));
    }

    #[test]
    fn test_game_win_on_sixth_correct_guess() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        let player = Address::generate(&env);
        let session_id = client.create_session(&player, &1, &0);
        for i in 0..5u8 {
            let commitment = BytesN::from_array(&env, &[i + 2; 32]);
            client.submit_guess(&player, &session_id, &commitment, &0, &false);
        }
        let final_commitment = BytesN::from_array(&env, &[7u8; 32]);
        let res = client.submit_guess(&player, &session_id, &final_commitment, &0, &true);
        assert_eq!(res.attempt_no, 6);
        assert!(res.is_correct);
        let session = client.get_session(&session_id);
        assert!(matches!(session.status, SessionStatus::Won));
    }

    #[test]
    #[should_panic(expected = "Error(Contract, #10)")]
    fn test_no_guesses_accepted_after_sixth_attempt() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        let player = Address::generate(&env);
        let session_id = client.create_session(&player, &1, &0);
        for i in 0..6u8 {
            let commitment = BytesN::from_array(&env, &[i + 2; 32]);
            client.submit_guess(&player, &session_id, &commitment, &0, &false);
        }
        let extra_commitment = BytesN::from_array(&env, &[8u8; 32]);
        client.submit_guess(&player, &session_id, &extra_commitment, &0, &false);
    }

    #[test]
    fn test_get_game_config() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 0); // day_id 0 to match default current day calculated from timestamp 0
        let config = client.get_game_config();
        assert_eq!(config.word_length, 5);
        assert_eq!(config.max_attempts, 6);
        assert!(config.status);
    }

    #[test]
    fn test_event_topic_structure() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        
        let events = env.events().all();
        assert!(events.len() > 0);
        let event = events.get(0).unwrap();
        assert_eq!(event.0, contract_id);
        let topics = event.1;
        assert_eq!(topics.len(), 2);
        assert_eq!(topics.get(0).unwrap(), Symbol::new(&env, "core_game").into());
        assert_eq!(topics.get(1).unwrap(), Symbol::new(&env, "initialized").into());

        client.pause(&true, &1);
        let events = env.events().all();
        let event = events.get(events.len() - 1).unwrap();
        assert_eq!(event.1.len(), 2);
        assert_eq!(event.1.get(0).unwrap(), Symbol::new(&env, "core_game").into());
        assert_eq!(event.1.get(1).unwrap(), Symbol::new(&env, "paused").into());
    }

    #[test]
    #[should_panic(expected = "Error(Contract, #14)")]
    fn paused_guesses_reject_submit_guess() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        let player = Address::generate(&env);
        let session_id = client.create_session(&player, &1, &0);
        client.pause_subsystem(&Symbol::new(&env, "guesses"), &true);
        let commitment = BytesN::from_array(&env, &[2u8; 32]);
        client.submit_guess(&player, &session_id, &commitment, &0, &false);
    }

    #[test]
    fn reads_keep_working_while_guesses_are_paused() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        let player = Address::generate(&env);
        let session_id = client.create_session(&player, &1, &0);
        let guesses = Symbol::new(&env, "guesses");
        client.pause_subsystem(&guesses, &true);
        assert!(client.is_subsystem_paused(&guesses));
        assert!(!client.is_subsystem_paused(&Symbol::new(&env, "sessions")));
        assert_eq!(client.get_session(&session_id).player, player);
        assert_eq!(client.get_streak(&player).current, 0);
        client.pause_subsystem(&guesses, &false);
        assert!(!client.is_subsystem_paused(&guesses));
    }

    #[test]
    #[should_panic(expected = "Error(Contract, #14)")]
    fn paused_sessions_reject_create_session() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        publish_day(&env, &client, 1);
        client.pause_subsystem(&Symbol::new(&env, "sessions"), &true);
        let player = Address::generate(&env);
        client.create_session(&player, &1, &0);
    }

    #[test]
    #[should_panic(expected = "Error(Contract, #15)")]
    fn unknown_subsystem_is_rejected() {
        let (env, _, contract_id) = setup();
        let client = CoreGameContractClient::new(&env, &contract_id);
        client.pause_subsystem(&Symbol::new(&env, "bogus"), &true);
    }
}

