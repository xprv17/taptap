/**
 * gameLoop – host-side state machine for the Number Guessing game.
 *
 * Only the host phone runs this module. The joiner is purely reactive
 * and drives its local UI from the BT messages this module emits.
 *
 * Round rules:
 *   - Host picks a secret number 1–100.
 *   - Joiner gets MAX_ATTEMPTS guesses.
 *   - Correct guess → joiner wins the round.
 *   - All attempts exhausted → host wins the round.
 *   - First to win ROUNDS_TO_WIN rounds wins the match.
 */

import { bluetoothManager } from '../bluetooth/BluetoothManager';

const MAX_ATTEMPTS = 4;
const ROUNDS_TO_WIN = 3;

// ---------------------------------------------------------------------------
// State shape
// ---------------------------------------------------------------------------

export interface GameState {
  hostScore: number;
  joinerScore: number;
  secretNumber: number | null;
  currentAttempt: number;
  isRoundActive: boolean;
  lastGuessValue: number | null;
  lastGuessResult: 'higher' | 'lower' | 'correct' | null;
  lastRoundWinner: 'host' | 'joiner' | null;
}

type StateChangeHandler = (state: GameState) => void;

// ---------------------------------------------------------------------------
// GameLoop class
// ---------------------------------------------------------------------------

class GameLoop {
  private state: GameState = {
    hostScore: 0,
    joinerScore: 0,
    secretNumber: null,
    currentAttempt: 0,
    isRoundActive: false,
    lastGuessValue: null,
    lastGuessResult: null,
    lastRoundWinner: null,
  };

  private onStateChange: StateChangeHandler | null = null;

  private _notify(): void {
    this.onStateChange?.({ ...this.state });
  }

  private _sendScoreUpdate(): void {
    bluetoothManager.sendMessage({
      type: 'SCORE_UPDATE',
      hostScore: this.state.hostScore,
      joinerScore: this.state.joinerScore,
    });
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  init(onChange: StateChangeHandler): void {
    this.onStateChange = onChange;
    this.state = {
      hostScore: 0,
      joinerScore: 0,
      secretNumber: null,
      currentAttempt: 0,
      isRoundActive: false,
      lastGuessValue: null,
      lastGuessResult: null,
      lastRoundWinner: null,
    };
    this._notify();
  }

  startRound(secretNumber: number): void {
    this.state = {
      ...this.state,
      secretNumber,
      currentAttempt: 0,
      isRoundActive: true,
      lastGuessValue: null,
      lastGuessResult: null,
      lastRoundWinner: null,
    };
    bluetoothManager.sendMessage({ type: 'ROUND_START' });
    this._notify();
  }

  handleJoinerGuess(value: number, attempt: number): void {
    if (!this.state.isRoundActive || this.state.secretNumber === null) {
      return;
    }

    const { secretNumber } = this.state;
    let result: 'higher' | 'lower' | 'correct';

    if (value === secretNumber) {
      result = 'correct';
    } else if (value < secretNumber) {
      result = 'higher';
    } else {
      result = 'lower';
    }

    const attemptsLeft = MAX_ATTEMPTS - attempt;
    const roundOver = result === 'correct' || attemptsLeft === 0;

    bluetoothManager.sendMessage({
      type: 'GUESS_RESULT',
      guessedValue: value,
      result,
      attempt,
      attemptsLeft,
    });

    if (roundOver) {
      const roundWinner: 'host' | 'joiner' = result === 'correct' ? 'joiner' : 'host';

      this.state = {
        ...this.state,
        isRoundActive: false,
        lastGuessValue: value,
        lastGuessResult: result,
        lastRoundWinner: roundWinner,
        hostScore: roundWinner === 'host' ? this.state.hostScore + 1 : this.state.hostScore,
        joinerScore: roundWinner === 'joiner' ? this.state.joinerScore + 1 : this.state.joinerScore,
      };

      this._sendScoreUpdate();

      if (this.state.hostScore >= ROUNDS_TO_WIN || this.state.joinerScore >= ROUNDS_TO_WIN) {
        const matchWinner = this.state.hostScore >= ROUNDS_TO_WIN ? 'host' : 'joiner';
        bluetoothManager.sendMessage({ type: 'MATCH_END', winner: matchWinner });
      }
    } else {
      this.state = {
        ...this.state,
        currentAttempt: attempt,
        lastGuessValue: value,
        lastGuessResult: result,
      };
    }

    this._notify();
  }

  resetMatch(): void {
    this.state = {
      hostScore: 0,
      joinerScore: 0,
      secretNumber: null,
      currentAttempt: 0,
      isRoundActive: false,
      lastGuessValue: null,
      lastGuessResult: null,
      lastRoundWinner: null,
    };
    this._notify();
  }

  getState(): GameState {
    return { ...this.state };
  }
}

// ---------------------------------------------------------------------------
// Singleton
// ---------------------------------------------------------------------------

export const gameLoop = new GameLoop();
