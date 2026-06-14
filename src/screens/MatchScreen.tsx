/**
 * MatchScreen – the heart of TapBattle.
 *
 * Driven by useGameLoop(role). Renders different UI for each GamePhase:
 *   lobby          → scoreboard + "Start Round" (host) / "Waiting…" (joiner)
 *   countdown      → scoreboard + animated 3-2-1 digits
 *   active         → scoreboard + full-screen tappable shape zone
 *   awaitingVerdict→ scoreboard + "Tapped!" text
 *   scored         → scoreboard + "You got it! +1" / "They got it! +1"
 *   matchEnd       → navigate to ResultScreen
 *
 * Disconnect guard: on connectionState === 'error' → navigate to Home.
 */

import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Reanimated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useNavigation,
  useRoute,
  type NavigationProp,
  type RouteProp,
} from '@react-navigation/native';
import { colors } from '../theme/colors';
import { SHAPE_COLORS } from '../game/shapes';
import { useGameLoop } from '../hooks/useGameLoop';
import { useBluetooth } from '../hooks/useBluetooth';
import { useAudio } from '../hooks/useAudio';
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
    </View>
  );
}

// ---------------------------------------------------------------------------
// Countdown digit – animates scale-in on each new value
// ---------------------------------------------------------------------------

function CountdownDigit({ value }: { value: number }) {
  const scale = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    // Reset and spring-in on each new value.
    scale.setValue(0.5);
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      friction: 4,
      tension: 120,
    }).start();
  }, [value, scale]);

  return (
    <Animated.Text style={[styles.countdownDigit, { transform: [{ scale }] }]}>
      {value}
    </Animated.Text>
  );
}

// ---------------------------------------------------------------------------
// PulsingText – gently fades in/out for "Waiting…" texts
// ---------------------------------------------------------------------------

function PulsingText({ text, style }: { text: string; style?: object }) {
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.3,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 800,
          useNativeDriver: true,
        }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [opacity]);

  return (
    <Animated.Text style={[style, { opacity }]}>{text}</Animated.Text>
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
    currentShape,
    lastScorerWasMe,
    matchWinner,
    countdownValue,
    startRound,
    handleTap,
  } = useGameLoop(role);

  const { connectionState } = useBluetooth();

  const { playTap } = useAudio();

  // Reanimated shared values for shape spring reveal + tap pulse
  const shapeScale = useSharedValue(0);
  const shapeOpacity = useSharedValue(0);

  const shapeStyle = useAnimatedStyle(() => ({
    transform: [{ scale: shapeScale.value }],
    opacity: shapeOpacity.value,
  }));

  // Spring reveal when phase transitions to 'active'
  useEffect(() => {
    if (phase === 'active') {
      shapeScale.value = 0;
      shapeOpacity.value = 0;
      shapeScale.value = withSpring(1, { damping: 12, stiffness: 180 });
      shapeOpacity.value = withTiming(1, { duration: 200 });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Play tap sound + haptic on the scoring device only.
  useEffect(() => {
    if (phase === 'scored' && lastScorerWasMe === true) {
      playTap();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, lastScorerWasMe]);

  // Navigate home on disconnect.
  useEffect(() => {
    if (connectionState === 'error') {
      navigation.navigate('Home');
    }
  }, [connectionState, navigation]);

  // Navigate to Result when the match ends.
  useEffect(() => {
    if (phase === 'matchEnd' && matchWinner !== null) {
      navigation.navigate('Result', { winner: matchWinner, role });
    }
  }, [phase, matchWinner, role, navigation]);

  // Tap handler: pulse animation then delegate to game logic
  const onTap = () => {
    shapeScale.value = withSequence(
      withSpring(1.3, { damping: 8 }),
      withSpring(1, { damping: 12 }),
    );
    handleTap();
  };

  // Derive tap zone background color from current shape.
  const tapZoneBg =
    currentShape != null
      ? SHAPE_COLORS[currentShape] + '1A' // 10 % opacity hex
      : colors.screenBackground;

  // ---------------------------------------------------------------------------
  // Phase renders
  // ---------------------------------------------------------------------------

  const renderPhaseContent = () => {
    switch (phase) {
      case 'lobby':
        return (
          <View style={styles.phaseContainer}>
            {role === 'host' ? (
              <TouchableOpacity
                style={styles.primaryButton}
                onPress={startRound}
                activeOpacity={0.85}>
                <Text style={styles.primaryButtonText}>Start Round</Text>
              </TouchableOpacity>
            ) : (
              <PulsingText
                text="Waiting for partner…"
                style={styles.waitingText}
              />
            )}
          </View>
        );

      case 'countdown':
        return (
          <View style={styles.phaseContainer}>
            <CountdownDigit value={countdownValue} />
          </View>
        );

      case 'active':
        return (
          <Pressable
            style={[styles.tapZone, { backgroundColor: tapZoneBg }]}
            onPress={onTap}>
            <Reanimated.View style={shapeStyle}>
              <Text style={styles.shapeEmoji}>
                {currentShape ?? ''}
              </Text>
            </Reanimated.View>
          </Pressable>
        );

      case 'awaitingVerdict':
        return (
          <View style={styles.phaseContainer}>
            <Text style={styles.waitingText}>Tapped!</Text>
          </View>
        );

      case 'scored': {
        const didIScore = lastScorerWasMe === true;
        return (
          <View style={styles.phaseContainer}>
            <Text
              style={[
                styles.scoredText,
                { color: didIScore ? colors.primaryAction : colors.textSecondary },
              ]}>
              {didIScore ? 'You got it! +1' : 'They got it! +1'}
            </Text>
          </View>
        );
      }

      case 'matchEnd':
        // Navigation happens in useEffect above; show a brief placeholder.
        return (
          <View style={styles.phaseContainer}>
            <Text style={styles.waitingText}>Match over!</Text>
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
    paddingVertical: 20,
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

  // Generic centered container for non-tap phases.
  phaseContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },

  // Full-screen pressable tap zone (active phase).
  tapZone: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  shapeEmoji: {
    fontSize: 100,
    textAlign: 'center',
  },

  countdownDigit: {
    fontSize: 120,
    fontWeight: '900',
    color: colors.countdownColor,
    textAlign: 'center',
  },

  waitingText: {
    fontSize: 20,
    color: colors.textSecondary,
    textAlign: 'center',
  },

  scoredText: {
    fontSize: 32,
    fontWeight: '800',
    textAlign: 'center',
  },

  primaryButton: {
    backgroundColor: colors.primaryAction,
    borderRadius: 24,
    paddingVertical: 20,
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
});
