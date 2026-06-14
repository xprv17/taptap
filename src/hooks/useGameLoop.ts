/**
 * useGameLoop – drives the TapBattle game UI for both host and joiner.
 *
 * Host path:
 *   - Calls gameLoop.init() on mount to receive state updates.
 *   - handleTap() → gameLoop.handleHostTap() (score computed locally).
 *   - startRound() → gameLoop.startRound() (only in 'lobby' phase).
 *   - Mirrors gameLoop state into React and runs its own 3→2→1 countdown.
 *
 * Joiner path:
 *   - Purely reactive: drives all state from incoming BT messages.
 *   - handleTap() → sends TAP message, transitions to 'awaitingVerdict'.
 *   - ROUND_START → start 3→2→1 countdown → 'active'.
 *   - SCORE_UPDATE → 'scored' → back to 'lobby' after 1500 ms.
 *   - MATCH_END → 'matchEnd'.
 *   - NEW_MATCH → resetMatch().
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { bluetoothManager } from '../bluetooth/BluetoothManager';
import type { GameMessage } from '../bluetooth/protocol';
import { gameLoop } from '../game/gameLoop';
import type { Shape } from '../game/shapes';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type GamePhase =
  | 'lobby'           // waiting for host to start round
  | 'countdown'       // 3-2-1 countdown (both roles)
  | 'active'          // target visible, tap now!
  | 'awaitingVerdict' // joiner only: TAP sent, waiting for SCORE_UPDATE
  | 'scored'          // brief flash: "+1 You!" / "+1 Them!"
  | 'matchEnd';       // MATCH_END received; navigate to result screen

export interface GameLoopState {
  phase: GamePhase;
  hostScore: number;
  joinerScore: number;
  currentShape: Shape | null;
  /** true = local player scored; false = opponent scored; null = unknown */
  lastScorerWasMe: boolean | null;
  matchWinner: 'host' | 'joiner' | null;
  /** Current countdown digit (3, 2, 1) — meaningful only in 'countdown' phase. */
  countdownValue: number;
  /** Milliseconds of reveal delay (from ROUND_START). Drives countdown timing. */
  revealDelay: number;
}

export interface UseGameLoopReturn extends GameLoopState {
  /** Host only: starts a new round (no-op if phase !== 'lobby'). */
  startRound: () => void;
  /** Both: host taps locally; joiner sends TAP message. */
  handleTap: () => void;
  /** Reset all game state to lobby defaults (called on NEW_MATCH). */
  resetMatch: () => void;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SCORE_FLASH_MS = 1500;
const REVEAL_DELAY_MS = 500;

const INITIAL_STATE: GameLoopState = {
  phase: 'lobby',
  hostScore: 0,
  joinerScore: 0,
  currentShape: null,
  lastScorerWasMe: null,
  matchWinner: null,
  countdownValue: 3,
  revealDelay: REVEAL_DELAY_MS,
};

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useGameLoop(role: 'host' | 'joiner'): UseGameLoopReturn {
  const [state, setState] = useState<GameLoopState>(INITIAL_STATE);

  // Keep a ref to the previous joiner score so we can detect who scored.
  const prevJoinerScoreRef = useRef(0);

  // Ref-tracked countdown interval so we can clear it from anywhere.
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Ref-tracked scored-phase timeout.
  const scoredTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  const clearCountdown = useCallback(() => {
    if (countdownIntervalRef.current !== null) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  }, []);

  const clearScoredTimeout = useCallback(() => {
    if (scoredTimeoutRef.current !== null) {
      clearTimeout(scoredTimeoutRef.current);
      scoredTimeoutRef.current = null;
    }
  }, []);

  /**
   * Starts a 3→2→1 countdown then transitions to 'active'.
   * The total duration equals revealDelay (default 500 ms), so we tick every
   * revealDelay/3 ms.  This gives a snappy visual countdown that syncs with
   * the 500 ms reveal delay.
   *
   * Note: We use three ticks at revealDelay/3 intervals rather than 1-second
   * ticks to keep the countdown within the 500 ms reveal window.  If a
   * longer countdown is wanted, bump revealDelay in the protocol.
   */
  const startCountdown = useCallback(
    (delay: number, shape: Shape) => {
      clearCountdown();
      clearScoredTimeout();

      setState(prev => ({
        ...prev,
        phase: 'countdown',
        currentShape: shape,
        countdownValue: 3,
        revealDelay: delay,
      }));

      const tickMs = delay / 3;
      let tick = 0;

      countdownIntervalRef.current = setInterval(() => {
        tick += 1;

        if (tick < 3) {
          // Still counting down: 2 then 1.
          setState(prev => ({ ...prev, countdownValue: 3 - tick }));
        } else {
          // All three ticks done → go active.
          clearCountdown();
          setState(prev => ({ ...prev, phase: 'active', countdownValue: 1 }));
        }
      }, tickMs);
    },
    [clearCountdown, clearScoredTimeout],
  );

  // ---------------------------------------------------------------------------
  // reset helper (used by NEW_MATCH and init)
  // ---------------------------------------------------------------------------

  const resetMatch = useCallback(() => {
    clearCountdown();
    clearScoredTimeout();
    prevJoinerScoreRef.current = 0;
    setState(INITIAL_STATE);
  }, [clearCountdown, clearScoredTimeout]);

  // ---------------------------------------------------------------------------
  // HOST: wire up gameLoop state machine
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (role !== 'host') {
      return;
    }

    // Snapshot the previous host score to detect who scored after a state change.
    let prevHostScore = 0;
    let prevJoinerScore = 0;

    gameLoop.init(newGLState => {
      setState(prev => {
        const hostScored = newGLState.hostScore > prevHostScore;
        const joinerScored = newGLState.joinerScore > prevJoinerScore;
        const someoneScored = hostScored || joinerScored;

        prevHostScore = newGLState.hostScore;
        prevJoinerScore = newGLState.joinerScore;

        // Determine next phase.
        let nextPhase: GamePhase = prev.phase;

        if (newGLState.isRoundActive && !newGLState.isRoundResolved) {
          // Round just became active (revealDelay elapsed).
          nextPhase = 'active';
        } else if (someoneScored) {
          // A tap was just resolved.
          nextPhase = 'scored';

          // Schedule return to lobby.
          clearScoredTimeout();
          scoredTimeoutRef.current = setTimeout(() => {
            setState(s => (s.phase === 'scored' ? { ...s, phase: 'lobby' } : s));
          }, SCORE_FLASH_MS);
        }

        // Detect match end: MATCH_END is sent by gameLoop but we also react
        // here so the host UI transitions without waiting for a BT echo.
        if (newGLState.hostScore >= 5 || newGLState.joinerScore >= 5) {
          nextPhase = 'matchEnd';
        }

        return {
          ...prev,
          phase: nextPhase,
          hostScore: newGLState.hostScore,
          joinerScore: newGLState.joinerScore,
          currentShape: newGLState.currentShape,
          lastScorerWasMe: someoneScored ? hostScored : prev.lastScorerWasMe,
          matchWinner:
            newGLState.hostScore >= 5
              ? 'host'
              : newGLState.joinerScore >= 5
              ? 'joiner'
              : prev.matchWinner,
        };
      });
    });

    // No BT subscription needed for host game-state (gameLoop drives it),
    // but we still need to listen for NEW_MATCH from the joiner side if we
    // ever want that.  For U3, host sends NEW_MATCH so no inbound handling.
  }, [role, clearScoredTimeout]);

  // ---------------------------------------------------------------------------
  // HOST: listen for ROUND_START (sent by host itself — mirror the countdown)
  // We use an onMessage handler because gameLoop.startRound() emits the BT
  // message, and we want the host UI to run the same 3→2→1 as the joiner.
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (role !== 'host') {
      return;
    }

    // The host sends ROUND_START to the joiner; we intercept it locally to
    // start the host countdown.  The BT send is fire-and-forget so we need a
    // separate mechanism.  We store the ROUND_START info via a ref that
    // gameLoop.startRound() populates, but to keep this module self-contained
    // we instead subscribe to our own outgoing messages by wrapping
    // startRound inside the hook (see startRound callback below).
    //
    // Nothing to do here — countdown is started from startRound() directly.
  }, [role]);

  // ---------------------------------------------------------------------------
  // JOINER: subscribe to BT messages
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (role !== 'joiner') {
      return;
    }

    const unsub = bluetoothManager.onMessage((msg: GameMessage) => {
      switch (msg.type) {
        case 'ROUND_START': {
          const shape = msg.shape as Shape;
          startCountdown(msg.revealDelay, shape);
          break;
        }

        case 'SCORE_UPDATE': {
          clearCountdown();
          clearScoredTimeout();

          setState(prev => {
            const joinerScored = msg.joinerScore > prevJoinerScoreRef.current;
            prevJoinerScoreRef.current = msg.joinerScore;

            scoredTimeoutRef.current = setTimeout(() => {
              setState(s =>
                s.phase === 'scored' || s.phase === 'awaitingVerdict'
                  ? { ...s, phase: 'lobby' }
                  : s,
              );
            }, SCORE_FLASH_MS);

            return {
              ...prev,
              phase: 'scored',
              hostScore: msg.hostScore,
              joinerScore: msg.joinerScore,
              lastScorerWasMe: joinerScored,
            };
          });
          break;
        }

        case 'MATCH_END': {
          clearCountdown();
          clearScoredTimeout();
          setState(prev => ({
            ...prev,
            phase: 'matchEnd',
            matchWinner: msg.winner,
          }));
          break;
        }

        case 'NEW_MATCH': {
          resetMatch();
          break;
        }

        default:
          break;
      }
    });

    return unsub;
  }, [role, startCountdown, clearCountdown, clearScoredTimeout, resetMatch]);

  // ---------------------------------------------------------------------------
  // Cleanup on unmount
  // ---------------------------------------------------------------------------

  useEffect(() => {
    return () => {
      clearCountdown();
      clearScoredTimeout();
    };
  }, [clearCountdown, clearScoredTimeout]);

  // ---------------------------------------------------------------------------
  // startRound (host only)
  // ---------------------------------------------------------------------------

  const startRound = useCallback(() => {
    if (role !== 'host') {
      return;
    }
    if (state.phase !== 'lobby') {
      return;
    }

    // Peek at the shape gameLoop will pick by calling startRound and then
    // reading getState().  Because startRound() is synchronous up to the
    // setTimeout, the shape is set before we call getState().
    gameLoop.startRound();
    const { currentShape, isRoundActive: _active } = gameLoop.getState();

    // Start the host-side 3→2→1 countdown using the shape just picked.
    if (currentShape !== null) {
      startCountdown(REVEAL_DELAY_MS, currentShape);
    }
  }, [role, state.phase, startCountdown]);

  // ---------------------------------------------------------------------------
  // handleTap
  // ---------------------------------------------------------------------------

  const handleTap = useCallback(() => {
    if (role === 'host') {
      if (state.phase === 'active') {
        gameLoop.handleHostTap();
      }
    } else {
      // Joiner
      if (state.phase === 'active') {
        setState(prev => ({ ...prev, phase: 'awaitingVerdict' }));
        bluetoothManager.sendMessage({ type: 'TAP', timestamp: Date.now() });
      }
    }
  }, [role, state.phase]);

  // ---------------------------------------------------------------------------
  // Return
  // ---------------------------------------------------------------------------

  return {
    ...state,
    startRound,
    handleTap,
    resetMatch,
  };
}
