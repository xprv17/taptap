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
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useNavigation,
  useRoute,
  type NavigationProp,
  type RouteProp,
} from '@react-navigation/native';
import { colors } from '../theme/colors';
import { bluetoothManager } from '../bluetooth/BluetoothManager';
import type { RootStackParamList } from '../../App';

type ResultRouteProp = RouteProp<RootStackParamList, 'Result'>;
type ResultNavProp = NavigationProp<RootStackParamList, 'Result'>;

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

  const handleDone = () => {
    // TODO U7: recordWin() / recordLoss()
    bluetoothManager.disconnect();
    navigation.navigate('Home');
  };

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.content}>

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
