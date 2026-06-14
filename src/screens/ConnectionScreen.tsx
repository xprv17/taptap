/**
 * ConnectionScreen – shown after the user picks Host or Join on HomeScreen.
 *
 * Host view  : "Waiting for partner…" with a pulsing indicator.
 * Joiner view: list of bonded devices – tap one to connect.
 *
 * On successful connection both sides navigate to MatchScreen automatically.
 */

import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Linking,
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
import { useBluetooth, type BondedDevice } from '../hooks/useBluetooth';

// ---------------------------------------------------------------------------
// Navigation types
// ---------------------------------------------------------------------------

type RootStackParamList = {
  Home: undefined;
  Connection: { role: 'host' | 'joiner' };
  Match: { role: 'host' | 'joiner' };
};

type ConnectionRouteProp = RouteProp<RootStackParamList, 'Connection'>;
type ConnectionNavProp = NavigationProp<RootStackParamList, 'Connection'>;

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/** Red card that shows an error with a retry / open-settings action. */
function ErrorCard({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const isPermissionDenied = message === 'PERMISSION_DENIED';

  return (
    <View style={styles.errorCard}>
      <Text style={styles.errorText}>
        {isPermissionDenied
          ? 'Bluetooth permission required. Please enable it in Settings.'
          : message === 'TIMEOUT'
          ? 'No one connected. Tap to try again.'
          : `Connection error: ${message}`}
      </Text>
      {isPermissionDenied ? (
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={() => Linking.openSettings()}
          activeOpacity={0.8}>
          <Text style={styles.secondaryButtonText}>Open Settings</Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          style={styles.primaryButton}
          onPress={onRetry}
          activeOpacity={0.8}>
          <Text style={styles.primaryButtonText}>Try Again</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

/** Pulsing circle used on the host waiting screen. */
function PulsingDot() {
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, {
          toValue: 1.4,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [scale]);

  return (
    <Animated.View
      style={[styles.pulsingDot, { transform: [{ scale }] }]}
    />
  );
}

/** Row rendered for each bonded device in the joiner list. */
function DeviceRow({
  device,
  onPress,
}: {
  device: BondedDevice;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={styles.deviceRow}
      onPress={onPress}
      activeOpacity={0.75}>
      <Text style={styles.deviceName}>{device.name}</Text>
      <Text style={styles.deviceAddress}>{device.address}</Text>
    </TouchableOpacity>
  );
}

// ---------------------------------------------------------------------------
// ConnectionScreen
// ---------------------------------------------------------------------------

export function ConnectionScreen() {
  const route = useRoute<ConnectionRouteProp>();
  const navigation = useNavigation<ConnectionNavProp>();
  const { role } = route.params;

  const {
    connectionState,
    errorMessage,
    bondedDevices,
    startAdvertising,
    startScanning,
    connectToDevice,
    disconnect,
  } = useBluetooth();

  // Start the appropriate BT flow when the screen mounts.
  useEffect(() => {
    if (role === 'host') {
      startAdvertising();
    } else {
      startScanning();
    }

    return () => {
      // Clean up if the user navigates back before connecting.
      disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  // Navigate to MatchScreen as soon as the connection is established.
  useEffect(() => {
    if (connectionState === 'connected') {
      navigation.navigate('Match', { role });
    }
  }, [connectionState, navigation, role]);

  // ---------------------------------------------------------------------------
  // Render helpers
  // ---------------------------------------------------------------------------

  const handleRetry = () => {
    if (role === 'host') {
      startAdvertising();
    } else {
      startScanning();
    }
  };

  // Error / permission-denied state.
  if (connectionState === 'error' && errorMessage !== null) {
    return (
      <SafeAreaView style={styles.screen}>
        <ErrorCard message={errorMessage} onRetry={handleRetry} />
      </SafeAreaView>
    );
  }

  // Connecting spinner (joiner selected a device).
  if (connectionState === 'connecting') {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.centeredContent}>
          <ActivityIndicator size="large" color={colors.primaryAction} />
          <Text style={styles.statusText}>Connecting…</Text>
        </View>
      </SafeAreaView>
    );
  }

  // Host: advertising (waiting) view.
  if (role === 'host') {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.centeredContent}>
          <PulsingDot />
          <Text style={styles.waitingTitle}>Waiting for partner…</Text>
          <View style={styles.tipCard}>
            <Text style={styles.tipText}>
              Make sure your phones are already paired in Android Bluetooth
              settings.
            </Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  // Joiner: device list view.
  const isEmpty =
    connectionState === 'scanning' && bondedDevices.length === 0;

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.screenTitle}>Choose your partner's phone</Text>

      {connectionState === 'scanning' && bondedDevices.length === 0 ? (
        // Empty list state.
        <View style={styles.centeredContent}>
          <Text style={styles.emptyText}>
            No paired phones found. Pair in Android Bluetooth settings, then
            tap Refresh.
          </Text>
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={startScanning}
            activeOpacity={0.8}>
            <Text style={styles.primaryButtonText}>Refresh</Text>
          </TouchableOpacity>
        </View>
      ) : (
        // Device list.
        <FlatList<BondedDevice>
          data={bondedDevices}
          keyExtractor={item => item.address}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <DeviceRow
              device={item}
              onPress={() => connectToDevice(item.address)}
            />
          )}
          ListFooterComponent={
            bondedDevices.length > 0 ? (
              <TouchableOpacity
                style={[styles.secondaryButton, styles.refreshFooter]}
                onPress={startScanning}
                activeOpacity={0.8}>
                <Text style={styles.secondaryButtonText}>Refresh list</Text>
              </TouchableOpacity>
            ) : null
          }
        />
      )}

      {/* Scanning indicator while list loads */}
      {connectionState === 'scanning' && bondedDevices.length > 0 && (
        <ActivityIndicator
          style={styles.scanningIndicator}
          color={colors.waitingAmber}
        />
      )}

      {/* Suppress unused variable warning – isEmpty is derived above */}
      {isEmpty && null}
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

  // Centred layout used for host view and connecting state.
  centeredContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },

  // Pulsing dot (host waiting indicator).
  pulsingDot: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.primaryAction,
    marginBottom: 28,
  },

  waitingTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 20,
    textAlign: 'center',
  },

  statusText: {
    fontSize: 18,
    color: colors.textPrimary,
    marginTop: 16,
  },

  // Tip card shown below the host pulsing indicator.
  tipCard: {
    backgroundColor: colors.cardSurface,
    borderRadius: 20,
    padding: 20,
    marginTop: 8,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 2,
  },
  tipText: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },

  // Joiner screen title.
  screenTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.textPrimary,
    paddingTop: 24,
    paddingHorizontal: 24,
    paddingBottom: 12,
  },

  // FlatList content padding.
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },

  // Individual bonded device row.
  deviceRow: {
    backgroundColor: colors.cardSurface,
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 20,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 2,
  },
  deviceName: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: 2,
  },
  deviceAddress: {
    fontSize: 12,
    color: colors.textMuted,
  },

  // Empty state.
  emptyText: {
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 24,
  },

  // Error card.
  errorCard: {
    flex: 1,
    margin: 24,
    backgroundColor: colors.errorRed,
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  errorText: {
    fontSize: 16,
    color: '#FFFFFF',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 8,
  },

  // Buttons.
  primaryButton: {
    backgroundColor: colors.primaryAction,
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 32,
    alignItems: 'center',
    minWidth: 160,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.primaryActionText,
  },
  secondaryButton: {
    backgroundColor: colors.secondaryAction,
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 28,
    alignItems: 'center',
    minWidth: 140,
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.secondaryActionText,
  },

  refreshFooter: {
    alignSelf: 'center',
    marginTop: 8,
  },

  scanningIndicator: {
    marginBottom: 16,
  },
});
