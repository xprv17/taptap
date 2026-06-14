/**
 * useBluetooth – React hook that wraps BluetoothManager and exposes
 * connection state to the UI layer.
 *
 * Permission strategy:
 *   Android API >= 31 (Android 12+): BLUETOOTH_SCAN + BLUETOOTH_CONNECT
 *   Android API < 31:                ACCESS_FINE_LOCATION
 *
 * Permission check runs before any BT operation. Both permissions must be
 * GRANTED before getBondedDevices() or accept() is called; otherwise the hook
 * transitions to 'error' state immediately.
 */

import { useCallback, useEffect, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import BluetoothClassic from 'react-native-bluetooth-classic';
import { bluetoothManager } from '../bluetooth/BluetoothManager';
import type { GameMessage } from '../bluetooth/protocol';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ConnectionState =
  | 'idle'
  | 'advertising'
  | 'scanning'
  | 'connecting'
  | 'connected'
  | 'error';

export interface BondedDevice {
  name: string;
  address: string;
}

export interface UseBluetoothReturn {
  connectionState: ConnectionState;
  errorMessage: string | null;
  bondedDevices: BondedDevice[];
  startAdvertising: () => void;
  startScanning: () => void;
  connectToDevice: (address: string) => void;
  sendMessage: (msg: GameMessage) => void;
  onMessage: (handler: (msg: GameMessage) => void) => () => void;
  disconnect: () => void;
}

// ---------------------------------------------------------------------------
// Permission helpers
// ---------------------------------------------------------------------------

/**
 * Requests the runtime permissions required for Bluetooth Classic on Android.
 * Returns true only if every required permission was granted.
 */
async function requestBluetoothPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    // Non-Android platforms are not targeted by this app.
    return true;
  }

  const apiLevel =
    typeof Platform.Version === 'number'
      ? Platform.Version
      : parseInt(Platform.Version, 10);

  if (apiLevel >= 31) {
    // Android 12+ uses the new granular Bluetooth permissions.
    const results = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
    ]);

    return (
      results[PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN] ===
        PermissionsAndroid.RESULTS.GRANTED &&
      results[PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT] ===
        PermissionsAndroid.RESULTS.GRANTED
    );
  } else {
    // Android < 12 requires ACCESS_FINE_LOCATION to discover devices.
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    );
    return result === PermissionsAndroid.RESULTS.GRANTED;
  }
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useBluetooth(): UseBluetoothReturn {
  const [connectionState, setConnectionState] = useState<ConnectionState>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [bondedDevices, setBondedDevices] = useState<BondedDevice[]>([]);

  // Disconnect and clean up on unmount.
  useEffect(() => {
    return () => {
      bluetoothManager.disconnect();
    };
  }, []);

  // ---------------------------------------------------------------------------
  // startAdvertising – host path
  // ---------------------------------------------------------------------------

  const startAdvertising = useCallback((): void => {
    // eslint-disable-next-line no-void
    void (async () => {
      const granted = await requestBluetoothPermissions();
      if (!granted) {
        setConnectionState('error');
        setErrorMessage('PERMISSION_DENIED');
        return;
      }

      setConnectionState('advertising');
      setErrorMessage(null);

      await bluetoothManager.startAsHost(
        () => {
          setConnectionState('connected');
        },
        (err: string) => {
          if (err === 'TIMEOUT') {
            setConnectionState('error');
            setErrorMessage('TIMEOUT');
          } else {
            setConnectionState('error');
            setErrorMessage(err);
          }
        },
        60_000,
      );
    })();
  }, []);

  // ---------------------------------------------------------------------------
  // startScanning – joiner path
  // ---------------------------------------------------------------------------

  const startScanning = useCallback((): void => {
    // eslint-disable-next-line no-void
    void (async () => {
      const granted = await requestBluetoothPermissions();
      if (!granted) {
        setConnectionState('error');
        setErrorMessage('PERMISSION_DENIED');
        return;
      }

      setConnectionState('scanning');
      setErrorMessage(null);

      try {
        const devices = await BluetoothClassic.getBondedDevices();
        const mapped: BondedDevice[] = devices.map(d => ({
          name: d.name ?? d.address,
          address: d.address,
        }));
        setBondedDevices(mapped);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        setConnectionState('error');
        setErrorMessage(message);
      }
    })();
  }, []);

  // ---------------------------------------------------------------------------
  // connectToDevice – joiner path (called after selecting a device)
  // ---------------------------------------------------------------------------

  const connectToDevice = useCallback((address: string): void => {
    setConnectionState('connecting');
    setErrorMessage(null);

    // eslint-disable-next-line no-void
    void bluetoothManager.connectToDevice(
      address,
      () => {
        setConnectionState('connected');
      },
      (err: string) => {
        setConnectionState('error');
        setErrorMessage(err);
      },
    );
  }, []);

  // ---------------------------------------------------------------------------
  // Passthrough methods
  // ---------------------------------------------------------------------------

  const sendMessage = useCallback((msg: GameMessage): void => {
    bluetoothManager.sendMessage(msg);
  }, []);

  const onMessage = useCallback(
    (handler: (msg: GameMessage) => void): (() => void) => {
      return bluetoothManager.onMessage(handler);
    },
    [],
  );

  const disconnect = useCallback((): void => {
    bluetoothManager.disconnect();
    setConnectionState('idle');
    setErrorMessage(null);
    setBondedDevices([]);
  }, []);

  return {
    connectionState,
    errorMessage,
    bondedDevices,
    startAdvertising,
    startScanning,
    connectToDevice,
    sendMessage,
    onMessage,
    disconnect,
  };
}
