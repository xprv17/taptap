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
  shape: string;
  revealDelay: number;
}

export interface TapMessage {
  type: 'TAP';
  timestamp: number;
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
  | TapMessage
  | ScoreUpdateMessage
  | MatchEndMessage
  | NewMatchMessage;

// ---------------------------------------------------------------------------
// Valid message type literals (used for validation)
// ---------------------------------------------------------------------------

const VALID_TYPES: ReadonlySet<string> = new Set<GameMessage['type']>([
  'ROUND_START',
  'TAP',
  'SCORE_UPDATE',
  'MATCH_END',
  'NEW_MATCH',
]);

// ---------------------------------------------------------------------------
// parseMessage – type-safe parser
// ---------------------------------------------------------------------------

/**
 * Parses a raw JSON string into a GameMessage.
 * Returns null if the string is not valid JSON, missing a `type` field,
 * or the `type` value is not one of the known discriminants.
 */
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
    // The discriminated union ensures the object is correct if type matches.
    return parsed as GameMessage;
  } catch {
    return null;
  }
}
