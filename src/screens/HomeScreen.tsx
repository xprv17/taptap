/**
 * HomeScreen – landing screen for TapBattle.
 *
 * Layout:
 *   - App title "Tap Battle" (large bold)
 *   - Heart emoji subtitle
 *   - Win record (only shown when wins + losses > 0)
 *   - Host / Join role selector
 *   - "Let's Play!" CTA → navigates to ConnectionScreen with selected role
 */

import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { colors } from '../theme/colors';
import { useWinHistory } from '../hooks/useWinHistory';
import type { RootStackParamList } from '../../App';

type HomeNavProp = NavigationProp<RootStackParamList, 'Home'>;

export function HomeScreen() {
  const navigation = useNavigation<HomeNavProp>();
  const [selectedRole, setSelectedRole] = useState<'host' | 'joiner'>('host');

  const { wins, losses } = useWinHistory();

  const handlePlay = () => {
    navigation.navigate('Connection', { role: selectedRole });
  };

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.content}>

        {/* Title */}
        <Text style={styles.title}>Tap Battle</Text>
        <Text style={styles.subtitle}>❤️</Text>

        {/* Win record – only shown when there is history */}
        {wins + losses > 0 && (
          <View style={styles.recordContainer}>
            <Text style={styles.recordText}>
              You {wins} — Them {losses}
            </Text>
          </View>
        )}

        {/* Role selector */}
        <View style={styles.selectorRow}>
          <TouchableOpacity
            style={[
              styles.roleButton,
              selectedRole === 'host'
                ? styles.roleButtonSelected
                : styles.roleButtonUnselected,
            ]}
            onPress={() => setSelectedRole('host')}
            activeOpacity={0.8}>
            <Text
              style={
                selectedRole === 'host'
                  ? styles.roleButtonTextSelected
                  : styles.roleButtonTextUnselected
              }>
              Host
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.roleButton,
              selectedRole === 'joiner'
                ? styles.roleButtonSelected
                : styles.roleButtonUnselected,
            ]}
            onPress={() => setSelectedRole('joiner')}
            activeOpacity={0.8}>
            <Text
              style={
                selectedRole === 'joiner'
                  ? styles.roleButtonTextSelected
                  : styles.roleButtonTextUnselected
              }>
              Join
            </Text>
          </TouchableOpacity>
        </View>

        {/* CTA */}
        <TouchableOpacity
          style={styles.playButton}
          onPress={handlePlay}
          activeOpacity={0.85}>
          <Text style={styles.playButtonText}>Let's Play!</Text>
        </TouchableOpacity>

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
    gap: 24,
  },

  title: {
    fontSize: 48,
    fontWeight: '900',
    color: colors.textPrimary,
    textAlign: 'center',
    letterSpacing: -1,
  },

  subtitle: {
    fontSize: 36,
    textAlign: 'center',
    marginTop: -12,
  },

  recordContainer: {
    backgroundColor: colors.cardSurface,
    borderRadius: 20,
    paddingVertical: 10,
    paddingHorizontal: 24,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 2,
  },

  recordText: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.scoreAccent,
    textAlign: 'center',
  },

  selectorRow: {
    flexDirection: 'row',
    gap: 16,
  },

  roleButton: {
    flex: 1,
    borderRadius: 20,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 2,
  },

  roleButtonSelected: {
    backgroundColor: colors.primaryAction,
  },

  roleButtonUnselected: {
    backgroundColor: colors.secondaryAction,
  },

  roleButtonTextSelected: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  roleButtonTextUnselected: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.secondaryActionText,
  },

  playButton: {
    backgroundColor: colors.primaryAction,
    borderRadius: 24,
    paddingVertical: 20,
    paddingHorizontal: 56,
    alignItems: 'center',
    shadowColor: colors.primaryAction,
    shadowOpacity: 0.4,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    elevation: 6,
    marginTop: 8,
  },

  playButtonText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
});
