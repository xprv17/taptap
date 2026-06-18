/**
 * Bluetooth protocol definitions for TapBattle.
 * All messages are newline-delimited JSON strings sent over RFCOMM.
 */

export const APP_UUID = '8ce255c0-200a-11e0-ac64-0800200c9a66';

// ---------------------------------------------------------------------------
// Message types (discriminated union)
// ---------------------------------------------------------------------------

export interface RoundStartMessage {
  type: 'ROUND_START';
}

export interface GuessMessage {
  type: 'GUESS';
  value: number;
  attempt: number;
}

export interface GuessResultMessage {
  type: 'GUESS_RESULT';
  guessedValue: number;
  result: 'higher' | 'lower' | 'correct';
  attempt: number;
  attemptsLeft: number;
}

export interface ScoreUpdateMessage {
  type: 'SCORE_UPDATE';
  hostScore: number;
  joinerScore: number;
}

export interface MatchEndMessage {
  type: 'MATCH_END';
  winner: 'host' | 'joiner';
}

export interface NewMatchMessage {
  type: 'NEW_MATCH';
}

export type GameMessage =
  | RoundStartMessage
  | GuessMessage
  | GuessResultMessage
  | ScoreUpdateMessage
  | MatchEndMessage
  | NewMatchMessage;

// ---------------------------------------------------------------------------
// Valid message type literals (used for validation)
// ---------------------------------------------------------------------------

const VALID_TYPES: ReadonlySet<string> = new Set<GameMessage['type']>([
  'ROUND_START',
  'GUESS',
  'GUESS_RESULT',
  'SCORE_UPDATE',
  'MATCH_END',
  'NEW_MATCH',
]);

// ---------------------------------------------------------------------------
// parseMessage – type-safe parser
// ---------------------------------------------------------------------------

export function parseMessage(raw: string): GameMessage | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed === null ||
      typeof parsed !== 'object' ||
      !('type' in parsed) ||
      typeof (parsed as Record<string, unknown>).type !== 'string'
    ) {
      return null;
    }
    const type = (parsed as Record<string, unknown>).type as string;
    if (!VALID_TYPES.has(type)) {
      return null;
    }
    return parsed as GameMessage;
  } catch {
    return null;
  }
}
