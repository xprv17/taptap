/**
 * MatchScreen – Number Guessing Game.
 *
 * Host path:
 *   lobby      → pick a secret number (1–100), press "Set Number"
 *   numberSet  → waiting for joiner guesses; shows attempt counter
 *   guessResult→ brief flash: "Joiner guessed X — Higher/Lower/Correct!"
 *   roundEnd   → shows round winner + scores; "Next Round" button
 *   matchEnd   → navigate to ResultScreen
 *
 * Joiner path:
 *   lobby         → "Waiting for host…"
 *   numberSet     → number picker + guess history + "Guess!" button
 *   awaitingResult→ "Waiting for result…"
 *   guessResult   → "Higher!" / "Lower!" / "Correct!" flash
 *   roundEnd      → shows round winner + scores; waits for next round
 *   matchEnd      → navigate to ResultScreen
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useNavigation,
  useRoute,
  type NavigationProp,
  type RouteProp,
} from '@react-navigation/native';
import { colors } from '../theme/colors';
import { useGameLoop } from '../hooks/useGameLoop';
import { bluetoothManager } from '../bluetooth/BluetoothManager';
import type { RootStackParamList } from '../../App';

type MatchRouteProp = RouteProp<RootStackParamList, 'Match'>;
type MatchNavProp = NavigationProp<RootStackParamList, 'Match'>;

// ---------------------------------------------------------------------------
// Scoreboard
// ---------------------------------------------------------------------------

function Scoreboard({
  role,
  hostScore,
  joinerScore,
}: {
  role: 'host' | 'joiner';
  hostScore: number;
  joinerScore: number;
}) {
  const myScore = role === 'host' ? hostScore : joinerScore;
  const theirScore = role === 'host' ? joinerScore : hostScore;

  return (
    <View style={styles.scoreboard}>
      <Text style={styles.scoreText}>
        YOU:{' '}
        <Text style={styles.scoreNumber}>{myScore}</Text>
        {'  |  '}
        THEM:{' '}
        <Text style={styles.scoreNumber}>{theirScore}</Text>
      </Text>
      <Text style={styles.scoreSubtext}>First to 3 wins</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// PulsingText
// ---------------------------------------------------------------------------

function PulsingText({ text, style }: { text: string; style?: object }) {
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.3, duration: 800, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 800, useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [opacity]);

  return <Animated.Text style={[style, { opacity }]}>{text}</Animated.Text>;
}

// ---------------------------------------------------------------------------
// NumberPicker – tap +/- to choose a number in [1, 100]
// ---------------------------------------------------------------------------

function NumberPicker({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  const clamp = (n: number) => Math.min(100, Math.max(1, n));

  const btn = (label: string, delta: number) => (
    <TouchableOpacity
      key={label}
      style={[styles.stepBtn, disabled && styles.stepBtnDisabled]}
      onPress={() => !disabled && onChange(clamp(value + delta))}
      activeOpacity={0.7}>
      <Text style={[styles.stepBtnText, disabled && styles.stepBtnTextDisabled]}>
        {label}
      </Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.pickerRow}>
      {btn('−10', -10)}
      {btn('−1', -1)}
      <View style={styles.numberDisplay}>
        <Text style={styles.numberDisplayText}>{value}</Text>
      </View>
      {btn('+1', 1)}
      {btn('+10', 10)}
    </View>
  );
}

// ---------------------------------------------------------------------------
// GuessHistory – list of previous guesses with result hints
// ---------------------------------------------------------------------------

function GuessHistory({
  history,
}: {
  history: Array<{ value: number; result: 'higher' | 'lower' | 'correct' }>;
}) {
  if (history.length === 0) {
    return null;
  }

  const resultLabel = (r: 'higher' | 'lower' | 'correct') => {
    if (r === 'higher') { return { text: '▲ Higher', color: colors.primaryAction }; }
    if (r === 'lower')  { return { text: '▼ Lower',  color: colors.scoreAccent }; }
    return { text: '✓ Correct', color: colors.connectedGreen };
  };

  return (
    <View style={styles.historyContainer}>
      {history.map((g, i) => {
        const { text, color } = resultLabel(g.result);
        return (
          <View key={i} style={styles.historyRow}>
            <Text style={styles.historyAttempt}>#{i + 1}</Text>
            <Text style={styles.historyValue}>{g.value}</Text>
            <Text style={[styles.historyResult, { color }]}>{text}</Text>
          </View>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// MatchScreen
// ---------------------------------------------------------------------------

export function MatchScreen() {
  const route = useRoute<MatchRouteProp>();
  const navigation = useNavigation<MatchNavProp>();
  const { role } = route.params;

  const {
    phase,
    hostScore,
    joinerScore,
    currentAttempt,
    maxAttempts,
    guessHistory,
    lastGuessValue,
    lastGuessResult,
    lastRoundWinner,
    matchWinner,
    startRound,
    submitGuess,
    nextRound,
  } = useGameLoop(role);

  // Local number picker value (shared by host "set" and joiner "guess" screens).
  const [pickedNumber, setPickedNumber] = useState(50);

  // Host-only: remember the secret number to show it in roundEnd.
  const secretNumberRef = useRef<number>(50);

  // Reset picker when entering a new lobby or numberSet.
  useEffect(() => {
    if (phase === 'lobby' || phase === 'numberSet') {
      setPickedNumber(50);
    }
  }, [phase]);

  // Navigate home if the BT connection drops unexpectedly.
  useEffect(() => {
    const unsub = bluetoothManager.onDisconnect(() => {
      navigation.navigate('Home');
    });
    return unsub;
  }, [navigation]);

  // Navigate to Result when the match ends.
  useEffect(() => {
    if (phase === 'matchEnd' && matchWinner !== null) {
      navigation.navigate('Result', { winner: matchWinner, role });
    }
  }, [phase, matchWinner, role, navigation]);

  const handleSetNumber = () => {
    secretNumberRef.current = pickedNumber;
    startRound(pickedNumber);
  };

  // ---------------------------------------------------------------------------
  // Phase renders
  // ---------------------------------------------------------------------------

  const renderPhaseContent = () => {
    switch (phase) {

      // -----------------------------------------------------------------------
      // LOBBY
      // -----------------------------------------------------------------------
      case 'lobby':
        return (
          <View style={styles.phaseContainer}>
            {role === 'host' ? (
              <>
                <Text style={styles.phaseTitle}>Pick Your Secret Number</Text>
                <Text style={styles.phaseSubtitle}>Choose a number from 1 to 100</Text>
                <NumberPicker value={pickedNumber} onChange={setPickedNumber} />
                <TouchableOpacity
                  style={styles.primaryButton}
                  onPress={handleSetNumber}
                  activeOpacity={0.85}>
                  <Text style={styles.primaryButtonText}>Set Number</Text>
                </TouchableOpacity>
              </>
            ) : (
              <PulsingText
                text="Waiting for host to set their number…"
                style={styles.waitingText}
              />
            )}
          </View>
        );

      // -----------------------------------------------------------------------
      // NUMBER SET (round active)
      // -----------------------------------------------------------------------
      case 'numberSet':
        return (
          <View style={styles.phaseContainer}>
            {role === 'host' ? (
              <>
                <Text style={styles.phaseTitle}>Waiting for Guess</Text>
                <Text style={styles.phaseSubtitle}>
                  Joiner is on attempt {currentAttempt + 1} of {maxAttempts}
                </Text>
                <GuessHistory history={guessHistory} />
              </>
            ) : (
              <>
                <Text style={styles.phaseTitle}>Guess the Number!</Text>
                <Text style={styles.phaseSubtitle}>
                  Attempt {currentAttempt + 1} of {maxAttempts}
                </Text>
                <GuessHistory history={guessHistory} />
                <NumberPicker value={pickedNumber} onChange={setPickedNumber} />
                <TouchableOpacity
                  style={styles.primaryButton}
                  onPress={() => submitGuess(pickedNumber)}
                  activeOpacity={0.85}>
                  <Text style={styles.primaryButtonText}>Guess!</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        );

      // -----------------------------------------------------------------------
      // AWAITING RESULT
      // -----------------------------------------------------------------------
      case 'awaitingResult':
        return (
          <View style={styles.phaseContainer}>
            <PulsingText text="Waiting for result…" style={styles.waitingText} />
          </View>
        );

      // -----------------------------------------------------------------------
      // GUESS RESULT flash
      // -----------------------------------------------------------------------
      case 'guessResult': {
        const isHigher  = lastGuessResult === 'higher';
        const isCorrect = lastGuessResult === 'correct';

        const resultColor = isCorrect
          ? colors.connectedGreen
          : isHigher
          ? colors.primaryAction
          : colors.scoreAccent;

        const resultLabel = isCorrect
          ? 'Correct! 🎉'
          : isHigher
          ? '▲  Higher!'
          : '▼  Lower!';

        return (
          <View style={styles.phaseContainer}>
            <Text style={styles.guessedValueLabel}>
              {role === 'host' ? 'Joiner guessed' : 'You guessed'}
            </Text>
            <Text style={styles.guessedValue}>{lastGuessValue}</Text>
            <Text style={[styles.resultLabel, { color: resultColor }]}>
              {resultLabel}
            </Text>
            {!isCorrect && lastGuessResult !== null && (
              <Text style={styles.hintText}>
                {role === 'joiner'
                  ? `The number is ${isHigher ? 'higher' : 'lower'} than ${lastGuessValue}`
                  : `Your number is ${isHigher ? 'higher' : 'lower'} than ${lastGuessValue}`}
              </Text>
            )}
          </View>
        );
      }

      // -----------------------------------------------------------------------
      // ROUND END
      // -----------------------------------------------------------------------
      case 'roundEnd': {
        const iWonRound =
          (role === 'host' && lastRoundWinner === 'host') ||
          (role === 'joiner' && lastRoundWinner === 'joiner');

        const roundResultColor = iWonRound ? colors.primaryAction : colors.textSecondary;
        const hostWon = lastRoundWinner === 'host';

        return (
          <View style={styles.phaseContainer}>
            <Text style={styles.roundEndEmoji}>{iWonRound ? '🎉' : '😅'}</Text>
            <Text style={[styles.roundEndHeadline, { color: roundResultColor }]}>
              {iWonRound ? 'You won this round!' : 'They won this round!'}
            </Text>
            {hostWon && role === 'host' && (
              <Text style={styles.hintText}>
                The number was {secretNumberRef.current} — joiner ran out of guesses!
              </Text>
            )}
            {hostWon && role === 'joiner' && guessHistory.length > 0 && (
              <Text style={styles.hintText}>
                You used all {maxAttempts} guesses without finding it.
              </Text>
            )}
            {role === 'host' ? (
              <TouchableOpacity
                style={[styles.primaryButton, styles.nextRoundButton]}
                onPress={nextRound}
                activeOpacity={0.85}>
                <Text style={styles.primaryButtonText}>Next Round</Text>
              </TouchableOpacity>
            ) : (
              <PulsingText
                text="Waiting for next round…"
                style={[styles.waitingText, styles.nextRoundWait]}
              />
            )}
          </View>
        );
      }

      // -----------------------------------------------------------------------
      // MATCH END placeholder (navigation fires via useEffect)
      // -----------------------------------------------------------------------
      case 'matchEnd':
        return (
          <View style={styles.phaseContainer}>
            <PulsingText text="Match over!" style={styles.waitingText} />
          </View>
        );

      default:
        return null;
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <Scoreboard role={role} hostScore={hostScore} joinerScore={joinerScore} />
      {renderPhaseContent()}
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.screenBackground,
  },

  scoreboard: {
    paddingVertical: 16,
    paddingHorizontal: 24,
    alignItems: 'center',
    backgroundColor: colors.cardSurface,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 2,
  },

  scoreText: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.textSecondary,
    letterSpacing: 1,
  },

  scoreNumber: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.scoreAccent,
  },

  scoreSubtext: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 4,
    letterSpacing: 0.5,
  },

  phaseContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 16,
  },

  phaseTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: colors.textPrimary,
    textAlign: 'center',
    letterSpacing: -0.3,
  },

  phaseSubtitle: {
    fontSize: 16,
    color: colors.textSecondary,
    textAlign: 'center',
  },

  waitingText: {
    fontSize: 18,
    color: colors.textSecondary,
    textAlign: 'center',
  },

  // Number Picker
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginVertical: 8,
  },

  stepBtn: {
    backgroundColor: colors.secondaryAction,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 52,
  },

  stepBtnDisabled: {
    opacity: 0.4,
  },

  stepBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.secondaryActionText,
  },

  stepBtnTextDisabled: {
    color: colors.textMuted,
  },

  numberDisplay: {
    backgroundColor: colors.cardSurface,
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 28,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 2,
    minWidth: 80,
  },

  numberDisplayText: {
    fontSize: 40,
    fontWeight: '900',
    color: colors.textPrimary,
    textAlign: 'center',
  },

  // Guess History
  historyContainer: {
    width: '100%',
    gap: 6,
  },

  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.cardSurface,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 16,
    gap: 12,
  },

  historyAttempt: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
    width: 24,
  },

  historyValue: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
    width: 40,
  },

  historyResult: {
    fontSize: 14,
    fontWeight: '700',
    flex: 1,
  },

  // Guess Result phase
  guessedValueLabel: {
    fontSize: 16,
    color: colors.textSecondary,
    textAlign: 'center',
  },

  guessedValue: {
    fontSize: 72,
    fontWeight: '900',
    color: colors.textPrimary,
    textAlign: 'center',
    lineHeight: 80,
  },

  resultLabel: {
    fontSize: 36,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: -0.5,
  },

  hintText: {
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },

  // Round End phase
  roundEndEmoji: {
    fontSize: 64,
    textAlign: 'center',
  },

  roundEndHeadline: {
    fontSize: 30,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: -0.3,
  },

  // Buttons
  primaryButton: {
    backgroundColor: colors.primaryAction,
    borderRadius: 24,
    paddingVertical: 18,
    paddingHorizontal: 48,
    alignItems: 'center',
    shadowColor: colors.primaryAction,
    shadowOpacity: 0.35,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 5,
  },

  primaryButtonText: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
  },

  nextRoundButton: {
    marginTop: 28,
  },

  nextRoundWait: {
    marginTop: 24,
  },
});
