/**
 * ResultScreen – shown after every match.
 *
 * Params: { winner: 'host' | 'joiner'; role: 'host' | 'joiner' }
 *
 * iWon = winner === role
 *
 * Host buttons:
 *   "New Match" → send NEW_MATCH message + navigate to MatchScreen
 *   "Done"      → record result (TODO U7) + disconnect + navigate Home
 *
 * Joiner:
 *   Waits for NEW_MATCH via bluetoothManager.onMessage → navigate to MatchScreen
 *   "Done"      → record result (TODO U7) + disconnect + navigate Home
 */

import React, { useEffect, useRef } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Reanimated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withDelay,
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
import { bluetoothManager } from '../bluetooth/BluetoothManager';
import { useAudio } from '../hooks/useAudio';
import { useWinHistory } from '../hooks/useWinHistory';
import type { RootStackParamList } from '../../App';

type ResultRouteProp = RouteProp<RootStackParamList, 'Result'>;
type ResultNavProp = NavigationProp<RootStackParamList, 'Result'>;

// ---------------------------------------------------------------------------
// Win burst constants
// ---------------------------------------------------------------------------

const BURST_COUNT = 6;
const BURST_ANGLES = [0, 60, 120, 180, 240, 300]; // degrees
const BURST_RADIUS = 150;
const BURST_EMOJIS = ['❤️', '⭐', '✨', '🌸', '🌙', '⭐'];

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

// ---------------------------------------------------------------------------
// WinBurst – 6-particle radial burst rendered only for winner
// ---------------------------------------------------------------------------

function WinBurst() {
  // One pair of shared values per particle
  const xs = [
    useSharedValue(0),
    useSharedValue(0),
    useSharedValue(0),
    useSharedValue(0),
    useSharedValue(0),
    useSharedValue(0),
  ];
  const ys = [
    useSharedValue(0),
    useSharedValue(0),
    useSharedValue(0),
    useSharedValue(0),
    useSharedValue(0),
    useSharedValue(0),
  ];
  const opacities = [
    useSharedValue(1),
    useSharedValue(1),
    useSharedValue(1),
    useSharedValue(1),
    useSharedValue(1),
    useSharedValue(1),
  ];

  useEffect(() => {
    for (let i = 0; i < BURST_COUNT; i++) {
      const rad = degToRad(BURST_ANGLES[i]);
      const targetX = Math.cos(rad) * BURST_RADIUS;
      const targetY = Math.sin(rad) * BURST_RADIUS;
      const delay = i * 80;

      xs[i].value = withDelay(delay, withSpring(targetX, { damping: 10 }));
      ys[i].value = withDelay(delay, withSpring(targetY, { damping: 10 }));
      opacities[i].value = withDelay(delay + 400, withTiming(0, { duration: 300 }));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={styles.burstContainer} pointerEvents="none">
      {BURST_EMOJIS.map((emoji, i) => {
        // eslint-disable-next-line react-hooks/rules-of-hooks
        const particleStyle = useAnimatedStyle(() => ({
          transform: [
            { translateX: xs[i].value },
            { translateY: ys[i].value },
          ],
          opacity: opacities[i].value,
        }));

        return (
          <Reanimated.View key={i} style={[styles.particle, particleStyle]}>
            <Text style={styles.particleEmoji}>{emoji}</Text>
          </Reanimated.View>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// PulsingText – used for joiner's "Waiting for new match…"
// ---------------------------------------------------------------------------

function PulsingText({ text, style }: { text: string; style?: object }) {
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.3,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 900,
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
// ResultScreen
// ---------------------------------------------------------------------------

export function ResultScreen() {
  const route = useRoute<ResultRouteProp>();
  const navigation = useNavigation<ResultNavProp>();
  const { winner, role } = route.params;

  const iWon = winner === role;

  const { playWin } = useAudio();
  const { recordWin, recordLoss } = useWinHistory();

  // Play win jingle on winner's phone only — loser hears nothing.
  useEffect(() => {
    if (iWon) {
      playWin();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // -------------------------------------------------------------------------
  // Joiner: listen for NEW_MATCH from host
  // -------------------------------------------------------------------------

  useEffect(() => {
    if (role !== 'joiner') {
      return;
    }

    const unsub = bluetoothManager.onMessage(msg => {
      if (msg.type === 'NEW_MATCH') {
        navigation.navigate('Match', { role: 'joiner' });
      }
    });

    return unsub;
  }, [role, navigation]);

  // -------------------------------------------------------------------------
  // Action handlers
  // -------------------------------------------------------------------------

  const handleNewMatch = () => {
    // Host only
    bluetoothManager.sendMessage({ type: 'NEW_MATCH' });
    navigation.navigate('Match', { role: 'host' });
  };

  const handleDone = async () => {
    if (iWon) {
      await recordWin();
    } else {
      await recordLoss();
    }
    bluetoothManager.disconnect();
    navigation.navigate('Home');
  };

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.content}>

        {/* Win burst — rendered behind text content, winner only */}
        {iWon && <WinBurst />}

        {/* Result emoji */}
        <Text style={styles.resultEmoji}>{iWon ? '🎉' : '😢'}</Text>

        {/* Result headline */}
        <Text
          style={[
            styles.resultHeadline,
            { color: iWon ? colors.primaryAction : colors.textSecondary },
          ]}>
          {iWon ? 'You won!' : 'They won!'}
        </Text>

        {/* Subtext */}
        <Text style={styles.subtext}>
          {iWon ? 'Champion! 🏆' : 'Better luck next time!'}
        </Text>

        {/* Buttons */}
        <View style={styles.buttonStack}>
          {role === 'host' ? (
            <>
              <TouchableOpacity
                style={styles.primaryButton}
                onPress={handleNewMatch}
                activeOpacity={0.85}>
                <Text style={styles.primaryButtonText}>New Match</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={handleDone}
                activeOpacity={0.8}>
                <Text style={styles.secondaryButtonText}>Done</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <PulsingText
                text="Waiting for new match…"
                style={styles.waitingText}
              />

              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={handleDone}
                activeOpacity={0.8}>
                <Text style={styles.secondaryButtonText}>Done</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

      </View>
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

  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 20,
  },

  // Burst container: absolutely centered so particles radiate from center
  burstContainer: {
    position: 'absolute',
    top: '50%',
    left: '50%',
  },

  particle: {
    position: 'absolute',
  },

  particleEmoji: {
    fontSize: 28,
  },

  resultEmoji: {
    fontSize: 80,
    textAlign: 'center',
  },

  resultHeadline: {
    fontSize: 40,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: -0.5,
  },

  subtext: {
    fontSize: 18,
    color: colors.textSecondary,
    textAlign: 'center',
  },

  buttonStack: {
    width: '100%',
    gap: 14,
    marginTop: 16,
  },

  primaryButton: {
    backgroundColor: colors.primaryAction,
    borderRadius: 24,
    paddingVertical: 20,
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

  secondaryButton: {
    backgroundColor: colors.secondaryAction,
    borderRadius: 24,
    paddingVertical: 18,
    alignItems: 'center',
  },

  secondaryButtonText: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.secondaryActionText,
  },

  waitingText: {
    fontSize: 17,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
