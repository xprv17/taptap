/**
 * BluetoothManager – singleton that manages the BT Classic RFCOMM connection.
 *
 * Key design decisions:
 * - Host calls startAsHost() → BluetoothClassic.accept() (blocks on the Java
 *   background thread; the JS await resolves when a peer connects or times out).
 * - Joiner calls connectToDevice() → BluetoothClassic.connectToDevice().
 * - All outgoing messages are newline-terminated JSON.
 * - Incoming data: the library's DelimitedStringDeviceConnectionImpl fires
 *   onDataReceived once per complete delimited message (delimiter stripped).
 *   We also keep a buffer to handle the rare case where the delimiter is not
 *   stripped (e.g. raw-mode connection) or multiple messages arrive at once.
 */

import BluetoothClassic from 'react-native-bluetooth-classic';
import type BluetoothDevice from 'react-native-bluetooth-classic/lib/BluetoothDevice';
import type {
  BluetoothEventSubscription,
  BluetoothDeviceEvent,
} from 'react-native-bluetooth-classic/lib/BluetoothEvent';
import type { StandardOptions } from 'react-native-bluetooth-classic/lib/BluetoothNativeModule';
import { APP_UUID, GameMessage, parseMessage } from './protocol';

interface UuidOptions extends StandardOptions {
  uuid: string;
  serviceName?: string;
}

type MessageHandler = (msg: GameMessage) => void;
type DisconnectHandler = () => void;

class BluetoothManager {
  connectedDevice: BluetoothDevice | null = null;

  private _lineBuffer: string = '';
  private _readSubscription: BluetoothEventSubscription | null = null;
  private _disconnectSubscription: BluetoothEventSubscription | null = null;
  private _handlers: Set<MessageHandler> = new Set();
  private _disconnectHandlers: Set<DisconnectHandler> = new Set();

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private _processBuffer(): void {
    // Try newline-delimited splitting first (raw-mode or multi-message events).
    const lines = this._lineBuffer.split('\n');
    // The last element is an incomplete fragment (or '' if buffer ends with \n).
    this._lineBuffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) { continue; }
      const msg = parseMessage(trimmed);
      if (msg !== null) { this._emit(msg); }
    }

    // The library's DelimitedStringDeviceConnectionImpl fires onDataReceived
    // once per complete message with the \n already stripped.  After the split
    // above the whole message sits in _lineBuffer with no newline.  Try to
    // parse it directly.
    const buffered = this._lineBuffer.trim();
    if (buffered) {
      const msg = parseMessage(buffered);
      if (msg !== null) {
        this._emit(msg);
        this._lineBuffer = '';
      }
    }
  }

  private _emit(msg: GameMessage): void {
    this._handlers.forEach(h => h(msg));
  }

  private _registerReadListener(): void {
    if (!this.connectedDevice) { return; }
    this._lineBuffer = '';
    this._readSubscription = this.connectedDevice.onDataReceived(event => {
      this._lineBuffer += (event.data as string);
      this._processBuffer();
    });
  }

  private _removeReadListener(): void {
    if (this._readSubscription) {
      this._readSubscription.remove();
      this._readSubscription = null;
    }
  }

  /**
   * Listens for unexpected disconnects from the remote device.
   * Only fires for unexpected disconnects — not when disconnect() is called
   * intentionally.
   */
  private _registerDisconnectListener(): void {
    this._disconnectSubscription?.remove();
    const connAddr = this.connectedDevice?.address ?? '';

    this._disconnectSubscription = BluetoothClassic.onDeviceDisconnected(
      (event: BluetoothDeviceEvent) => {
        if (event.device?.address === connAddr) {
          this._removeReadListener();
          this._lineBuffer = '';
          this.connectedDevice = null;
          this._disconnectHandlers.forEach(h => h());
        }
      },
    );
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  async startAsHost(
    onConnected: () => void,
    onError: (err: string) => void,
    timeoutMs: number = 60_000,
  ): Promise<void> {
    let timedOut = false;
    const timeoutId = setTimeout(async () => {
      timedOut = true;
      try { await BluetoothClassic.cancelAccept(); } catch { /* ignore */ }
      onError('TIMEOUT');
    }, timeoutMs);

    try {
      const acceptOptions: UuidOptions = { uuid: APP_UUID, serviceName: 'TapBattle' };
      const device = await BluetoothClassic.accept(acceptOptions);

      clearTimeout(timeoutId);
      if (timedOut) { return; }

      this.connectedDevice = device;
      this._registerReadListener();
      this._registerDisconnectListener();
      onConnected();
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      if (!timedOut) {
        onError(err instanceof Error ? err.message : String(err));
      }
    }
  }

  async connectToDevice(
    address: string,
    onConnected: () => void,
    onError: (err: string) => void,
  ): Promise<void> {
    try {
      const connectOptions: UuidOptions = { uuid: APP_UUID };
      const device = await BluetoothClassic.connectToDevice(address, connectOptions);

      this.connectedDevice = device;
      this._registerReadListener();
      this._registerDisconnectListener();
      onConnected();
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : String(err));
    }
  }

  sendMessage(msg: GameMessage): void {
    if (!this.connectedDevice) { return; }
    const payload = JSON.stringify(msg) + '\n';
    this.connectedDevice.write(payload).catch((err: unknown) => {
      console.warn('[BT] write error:', err);
    });
  }

  onMessage(handler: MessageHandler): () => void {
    this._handlers.add(handler);
    return () => { this._handlers.delete(handler); };
  }

  /** Register a handler that fires when the remote device disconnects unexpectedly. */
  onDisconnect(handler: DisconnectHandler): () => void {
    this._disconnectHandlers.add(handler);
    return () => { this._disconnectHandlers.delete(handler); };
  }

  disconnect(): void {
    // Remove subscriptions before clearing connectedDevice so that the
    // disconnect listener does not fire for an intentional disconnect.
    this._disconnectSubscription?.remove();
    this._disconnectSubscription = null;
    this._removeReadListener();
    this._lineBuffer = '';

    if (this.connectedDevice) {
      this.connectedDevice.disconnect().catch(() => { /* ignore */ });
      this.connectedDevice = null;
    }
  }
}

export const bluetoothManager = new BluetoothManager();
