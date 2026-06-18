/**
 * useGameLoop – drives the Number Guessing game UI for both host and joiner.
 *
 * Host path:
 *   lobby      → host enters secret number (1–100), calls startRound(n).
 *   numberSet  → round active; listens for incoming GUESS messages via BT
 *                and forwards them to gameLoop.handleJoinerGuess().
 *   guessResult→ brief flash after each guess; auto-transitions to
 *                numberSet (wrong, attempts remain) or roundEnd (round over).
 *   roundEnd   → shows round winner; nextRound() goes back to lobby.
 *   matchEnd   → navigate to ResultScreen.
 *
 * Joiner path:
 *   lobby         → waiting for ROUND_START.
 *   numberSet     → enter a guess, call submitGuess(value).
 *   awaitingResult→ guess sent, waiting for GUESS_RESULT.
 *   guessResult   → shows higher/lower result; auto-transitions.
 *   roundEnd      → shows round winner; waits for next ROUND_START.
 *   matchEnd      → navigate to ResultScreen.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { bluetoothManager } from '../bluetooth/BluetoothManager';
import type { GameMessage } from '../bluetooth/protocol';
import { gameLoop } from '../game/gameLoop';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type GamePhase =
  | 'lobby'
  | 'numberSet'
  | 'awaitingResult'
  | 'guessResult'
  | 'roundEnd'
  | 'matchEnd';

export interface GuessRecord {
  value: number;
  result: 'higher' | 'lower' | 'correct';
}

export interface GameLoopState {
  phase: GamePhase;
  hostScore: number;
  joinerScore: number;
  currentAttempt: number;
  maxAttempts: number;
  guessHistory: GuessRecord[];
  lastGuessValue: number | null;
  lastGuessResult: 'higher' | 'lower' | 'correct' | null;
  lastRoundWinner: 'host' | 'joiner' | null;
  matchWinner: 'host' | 'joiner' | null;
}

export interface UseGameLoopReturn extends GameLoopState {
  startRound: (secretNumber: number) => void;
  submitGuess: (value: number) => void;
  nextRound: () => void;
  resetMatch: () => void;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_ATTEMPTS = 4;
const GUESS_RESULT_FLASH_MS = 1800;

const INITIAL_STATE: GameLoopState = {
  phase: 'lobby',
  hostScore: 0,
  joinerScore: 0,
  currentAttempt: 0,
  maxAttempts: MAX_ATTEMPTS,
  guessHistory: [],
  lastGuessValue: null,
  lastGuessResult: null,
  lastRoundWinner: null,
  matchWinner: null,
};

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useGameLoop(role: 'host' | 'joiner'): UseGameLoopReturn {
  const [state, setState] = useState<GameLoopState>(INITIAL_STATE);

  const guessResultTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearGuessResultTimeout = useCallback(() => {
    if (guessResultTimeoutRef.current !== null) {
      clearTimeout(guessResultTimeoutRef.current);
      guessResultTimeoutRef.current = null;
    }
  }, []);

  const resetMatch = useCallback(() => {
    clearGuessResultTimeout();
    setState(INITIAL_STATE);
  }, [clearGuessResultTimeout]);

  // ---------------------------------------------------------------------------
  // HOST: init gameLoop + watch state changes
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (role !== 'host') { return; }

    // Tracks the last processed guess value so we can detect NEW guesses.
    let prevLastGuessValue: number | null = null;

    gameLoop.init(newGLState => {
      const newGuessArrived =
        newGLState.lastGuessValue !== prevLastGuessValue &&
        newGLState.lastGuessValue !== null;

      prevLastGuessValue = newGLState.lastGuessValue;

      if (!newGuessArrived) {
        // No new guess — just sync scores (e.g. from startRound notify).
        setState(prev => ({
          ...prev,
          hostScore: newGLState.hostScore,
          joinerScore: newGLState.joinerScore,
        }));
        return;
      }

      const roundOver = newGLState.lastRoundWinner !== null;
      const matchOver = newGLState.hostScore >= 3 || newGLState.joinerScore >= 3;

      // Schedule transition out of guessResult (side-effect outside setState).
      clearGuessResultTimeout();
      guessResultTimeoutRef.current = setTimeout(() => {
        setState(s => {
          if (s.phase !== 'guessResult') { return s; }
          if (s.matchWinner !== null)     { return { ...s, phase: 'matchEnd' }; }
          if (s.lastRoundWinner !== null) { return { ...s, phase: 'roundEnd' }; }
          return { ...s, phase: 'numberSet' };
        });
      }, GUESS_RESULT_FLASH_MS);

      setState(prev => {
        const newHistory: GuessRecord[] =
          newGLState.lastGuessValue !== null && newGLState.lastGuessResult !== null
            ? [
                ...prev.guessHistory,
                { value: newGLState.lastGuessValue, result: newGLState.lastGuessResult },
              ]
            : prev.guessHistory;

        return {
          ...prev,
          phase: 'guessResult',
          hostScore: newGLState.hostScore,
          joinerScore: newGLState.joinerScore,
          currentAttempt: newGLState.currentAttempt,
          guessHistory: newHistory,
          lastGuessValue: newGLState.lastGuessValue,
          lastGuessResult: newGLState.lastGuessResult,
          lastRoundWinner: roundOver ? newGLState.lastRoundWinner : prev.lastRoundWinner,
          matchWinner: matchOver
            ? newGLState.hostScore >= 3 ? 'host' : 'joiner'
            : prev.matchWinner,
        };
      });
    });
  }, [role, clearGuessResultTimeout]);

  // ---------------------------------------------------------------------------
  // HOST: receive incoming GUESS messages and forward to gameLoop
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (role !== 'host') { return; }

    const unsub = bluetoothManager.onMessage((msg: GameMessage) => {
      if (msg.type === 'GUESS') {
        gameLoop.handleJoinerGuess(msg.value, msg.attempt);
      }
    });

    return unsub;
  }, [role]);

  // ---------------------------------------------------------------------------
  // JOINER: subscribe to BT messages
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (role !== 'joiner') { return; }

    const unsub = bluetoothManager.onMessage((msg: GameMessage) => {
      switch (msg.type) {

        case 'ROUND_START': {
          clearGuessResultTimeout();
          setState(prev => ({
            ...prev,
            phase: 'numberSet',
            currentAttempt: 0,
            guessHistory: [],
            lastGuessValue: null,
            lastGuessResult: null,
            lastRoundWinner: null,
          }));
          break;
        }

        case 'GUESS_RESULT': {
          const { guessedValue, result, attemptsLeft } = msg;
          const roundOver = result === 'correct' || attemptsLeft === 0;
          const roundWinner: 'host' | 'joiner' | null = roundOver
            ? result === 'correct' ? 'joiner' : 'host'
            : null;

          setState(prev => ({
            ...prev,
            phase: 'guessResult',
            lastGuessValue: guessedValue,
            lastGuessResult: result,
            lastRoundWinner: roundOver ? roundWinner : prev.lastRoundWinner,
            guessHistory: [...prev.guessHistory, { value: guessedValue, result }],
          }));

          // Schedule auto-transition out of guessResult.
          clearGuessResultTimeout();
          guessResultTimeoutRef.current = setTimeout(() => {
            setState(s => {
              if (s.phase !== 'guessResult') { return s; }
              return { ...s, phase: roundOver ? 'roundEnd' : 'numberSet' };
            });
          }, GUESS_RESULT_FLASH_MS);
          break;
        }

        case 'SCORE_UPDATE': {
          // Update scores; phase transitions are driven by timers above.
          setState(prev => ({
            ...prev,
            hostScore: msg.hostScore,
            joinerScore: msg.joinerScore,
          }));
          break;
        }

        case 'MATCH_END': {
          clearGuessResultTimeout();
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
  }, [role, clearGuessResultTimeout, resetMatch]);

  // ---------------------------------------------------------------------------
  // Cleanup on unmount
  // ---------------------------------------------------------------------------

  useEffect(() => {
    return () => { clearGuessResultTimeout(); };
  }, [clearGuessResultTimeout]);

  // ---------------------------------------------------------------------------
  // startRound (host only)
  // ---------------------------------------------------------------------------

  const startRound = useCallback(
    (secretNumber: number) => {
      if (role !== 'host' || state.phase !== 'lobby') { return; }
      clearGuessResultTimeout();
      gameLoop.startRound(secretNumber);
      setState(prev => ({
        ...prev,
        phase: 'numberSet',
        currentAttempt: 0,
        guessHistory: [],
        lastGuessValue: null,
        lastGuessResult: null,
        lastRoundWinner: null,
      }));
    },
    [role, state.phase, clearGuessResultTimeout],
  );

  // ---------------------------------------------------------------------------
  // submitGuess (joiner only)
  // ---------------------------------------------------------------------------

  const submitGuess = useCallback(
    (value: number) => {
      if (role !== 'joiner' || state.phase !== 'numberSet') { return; }
      const nextAttempt = state.currentAttempt + 1;
      setState(prev => ({ ...prev, phase: 'awaitingResult', currentAttempt: nextAttempt }));
      bluetoothManager.sendMessage({ type: 'GUESS', value, attempt: nextAttempt });
    },
    [role, state.phase, state.currentAttempt],
  );

  // ---------------------------------------------------------------------------
  // nextRound (host only: return to lobby after a round ends)
  // ---------------------------------------------------------------------------

  const nextRound = useCallback(() => {
    if (role !== 'host') { return; }
    clearGuessResultTimeout();
    setState(prev => ({
      ...prev,
      phase: 'lobby',
      currentAttempt: 0,
      guessHistory: [],
      lastGuessValue: null,
      lastGuessResult: null,
      lastRoundWinner: null,
    }));
  }, [role, clearGuessResultTimeout]);

  // ---------------------------------------------------------------------------
  // Return
  // ---------------------------------------------------------------------------

  return { ...state, startRound, submitGuess, nextRound, resetMatch };
}
