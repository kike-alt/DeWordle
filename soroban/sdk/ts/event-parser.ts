// Closes #1477: typed event parser for DeWordle contract events.
export interface RawEvent { topics: string[]; data: Record<string, unknown> }

export interface SessionCreatedEvent { type: 'session_created'; sessionId: string; player: string }
export interface GuessSubmittedEvent { type: 'guess_submitted'; sessionId: string; guess: string }
export interface SessionFinalizedEvent { type: 'session_finalized'; sessionId: string; won: boolean }
export interface UnknownEvent { type: 'unknown'; raw: RawEvent }

export type DeWordleEvent = SessionCreatedEvent | GuessSubmittedEvent | SessionFinalizedEvent | UnknownEvent;

export const isSessionCreatedEvent = (e: DeWordleEvent): e is SessionCreatedEvent => e.type === 'session_created';
export const isGuessSubmittedEvent = (e: DeWordleEvent): e is GuessSubmittedEvent => e.type === 'guess_submitted';
export const isSessionFinalizedEvent = (e: DeWordleEvent): e is SessionFinalizedEvent => e.type === 'session_finalized';

export function parseEvent(raw: RawEvent): DeWordleEvent {
  const d = raw.data;
  switch (raw.topics[0]) {
    case 'session_created':
      return { type: 'session_created', sessionId: String(d.sessionId), player: String(d.player) };
    case 'guess_submitted':
      return { type: 'guess_submitted', sessionId: String(d.sessionId), guess: String(d.guess) };
    case 'session_finalized':
      return { type: 'session_finalized', sessionId: String(d.sessionId), won: Boolean(d.won) };
    default:
      return { type: 'unknown', raw };
  }
}

export interface ParseError { index: number; message: string }

const REQUIRED_FIELDS: Record<string, string[]> = {
  session_created: ['sessionId', 'player'],
  guess_submitted: ['sessionId', 'guess'],
  session_finalized: ['sessionId', 'won'],
};

function assertRawEvent(raw: unknown): asserts raw is RawEvent {
  const event = raw as Partial<RawEvent> | null;
  if (!event || typeof event !== 'object') throw new Error('event is not an object');
  if (!Array.isArray(event.topics) || typeof event.topics[0] !== 'string') {
    throw new Error('event has no string topic');
  }
  if (!event.data || typeof event.data !== 'object') throw new Error('event has no data object');
  const missing = (REQUIRED_FIELDS[event.topics[0]] ?? []).filter((field) => event.data![field] == null);
  if (missing.length > 0) throw new Error(`${event.topics[0]} is missing ${missing.join(', ')}`);
}

/** Parses a page of events, collecting failures instead of aborting the batch. */
export function parseEventsBatch(rawEvents: unknown[]): { parsed: DeWordleEvent[]; errors: ParseError[] } {
  const parsed: DeWordleEvent[] = [];
  const errors: ParseError[] = [];
  rawEvents.forEach((raw, index) => {
    try {
      assertRawEvent(raw);
      parsed.push(parseEvent(raw));
    } catch (error) {
      errors.push({ index, message: error instanceof Error ? error.message : String(error) });
    }
  });
  return { parsed, errors };
}
