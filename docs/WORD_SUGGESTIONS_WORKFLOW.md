# Word Suggestion Workflow

Source: `backend/src/word-suggestions/`.

## Lifecycle

1. A signed-in player submits `POST /words/suggest` with `{ "word": "crane" }`.
2. Other players upvote with `POST /words/suggest/:id/vote`.
3. Anyone can read `GET /words/suggestions?limit=50`, ordered by votes, then age. The limit is capped at 100.

## Validation

| Rule | Behaviour |
| --- | --- |
| Length | Exactly 5 characters, otherwise 400 |
| Alphabetic | Lowercased and trimmed, then `a` to `z` only, otherwise 400 |
| Already in the dictionary | 409 |
| Already suggested | 409, including a race caught by the unique constraint |
| Blocklist | Not implemented |

## Voting

Voting requires a JWT. The limit is one vote per user account (the user id), not per
wallet: a second vote returns 409 and an unknown id returns 404. The voter list is
read and then written without a lock, so simultaneous votes can lose an update.

## Moderation and promotion

Not implemented. `WordSuggestion` has no status column, so there are no `pending`,
`approved` or `rejected` states, and no endpoint adds a suggestion to the dictionary.
Every suggestion is effectively pending until this is built.
