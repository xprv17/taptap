/**
 * gameLoop – host-side game state machine.
 *
 * Only the host phone runs this module.  The joiner is purely reactive and
 * drives its local UI from the BT messages this module emits.
 *
 * Tiebreak rule: receipt-order at host.
 *   • If joiner's TAP arrives before host taps locally → joiner wins.
 *   • If host taps before TAP message arrives         → host wins.
 *   • isRoundResolved guards against double-scoring (double-tap / race).
 */

import { bluetoothManager } from '../bluetooth/BluetoothManager';
import { pickShape, type Shape } from './shapes';

// ---------------------------------------------------------------------------
// State shape
// ---------------------------------------------------------------------------

export interface GameState {
  hostScore: number;
  joinerScore: number;
  currentShape: Shape | null;
  /** Prevents a second tap from scoring once a winner for this round is decided. */
  isRoundResolved: boolean;
  /** True only after the revealDelay has elapsed — taps before this are ignored. */
  isRoundActive: boolean;
}

type StateChangeHandler = (state: GameState) => void;

// ---------------------------------------------------------------------------
// GameLoop class
// ---------------------------------------------------------------------------

class GameLoop {
  private state: GameState = {
    hostScore: 0,
    joinerScore: 0,
    currentShape: null,
    isRoundResolved: false,
    isRoundActive: false,
  };

  private onStateChange: StateChangeHandler | null = null;

  /** Timer ID for the reveal-delay timeout so it can be cancelled on reset. */
  private _revealTimer: ReturnType<typeof setTimeout> | null = null;

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private _notify(): void {
    this.onStateChange?.({ ...this.state });
  }

  private _clearRevealTimer(): void {
    if (this._revealTimer !== null) {
      clearTimeout(this._revealTimer);
      this._revealTimer = null;
    }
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

  /**
   * Initialises (or re-initialises) the game loop.
   * Resets all scores to zero and wires the state-change callback.
   */
  init(onChange: StateChangeHandler): void {
    this._clearRevealTimer();
    this.onStateChange = onChange;
    this.state = {
      hostScore: 0,
      joinerScore: 0,
      currentShape: null,
      isRoundResolved: false,
      isRoundActive: false,
    };
    this._notify();
  }

  /**
   * Picks a random shape, broadcasts ROUND_START, and arms the round after
   * the reveal delay.
   */
  startRound(): void {
    this._clearRevealTimer();

    const shape = pickShape();
    const revealDelay = 500;

    this.state = {
      ...this.state,
      currentShape: shape,
      isRoundResolved: false,
      isRoundActive: false,
    };

    bluetoothManager.sendMessage({ type: 'ROUND_START', shape, revealDelay });

    this._revealTimer = setTimeout(() => {
      this._revealTimer = null;
      this.state = { ...this.state, isRoundActive: true };
      this._notify();
    }, revealDelay);
  }

  /**
   * Called when the host player taps.
   * Ignored if the round is not yet active or already resolved.
   */
  handleHostTap(): void {
    if (!this.state.isRoundActive || this.state.isRoundResolved) {
      return;
    }

    this.state = {
      ...this.state,
      isRoundResolved: true,
      isRoundActive: false,
      hostScore: this.state.hostScore + 1,
    };

    this._sendScoreUpdate();

    if (this.state.hostScore >= 5) {
      bluetoothManager.sendMessage({ type: 'MATCH_END', winner: 'host' });
    }

    this._notify();
  }

  /**
   * Called when a TAP message arrives from the joiner.
   * Ignored if the round is not yet active or already resolved (late tap).
   */
  handleJoinerTap(): void {
    if (!this.state.isRoundActive || this.state.isRoundResolved) {
      return;
    }

    this.state = {
      ...this.state,
      isRoundResolved: true,
      isRoundActive: false,
      joinerScore: this.state.joinerScore + 1,
    };

    this._sendScoreUpdate();

    if (this.state.joinerScore >= 5) {
      bluetoothManager.sendMessage({ type: 'MATCH_END', winner: 'joiner' });
    }

    this._notify();
  }

  /** Resets scores and round state for a new match. */
  resetMatch(): void {
    this._clearRevealTimer();
    this.state = {
      hostScore: 0,
      joinerScore: 0,
      currentShape: null,
      isRoundResolved: false,
      isRoundActive: false,
    };
    this._notify();
  }

  /** Returns a snapshot of the current game state. */
  getState(): GameState {
    return { ...this.state };
  }
}

// ---------------------------------------------------------------------------
// Singleton
// ---------------------------------------------------------------------------

export const gameLoop = new GameLoop();
