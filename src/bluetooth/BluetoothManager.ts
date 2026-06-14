/**
 * BluetoothManager – singleton that manages the BT Classic RFCOMM connection.
 *
 * Key design decisions:
 * - Host calls startAsHost() → BluetoothClassic.accept() (blocks on the Java
 *   background thread; the JS await resolves when a peer connects or times out).
 * - Joiner calls connectToDevice() → BluetoothClassic.connectToDevice().
 * - All outgoing messages are newline-terminated JSON.
 * - Incoming data is accumulated in a string buffer and split on '\n' so that
 *   concatenated TCP-style BT stream chunks are handled correctly.
 */

import BluetoothClassic from 'react-native-bluetooth-classic';
import type BluetoothDevice from 'react-native-bluetooth-classic/lib/BluetoothDevice';
import type { BluetoothEventSubscription } from 'react-native-bluetooth-classic/lib/BluetoothEvent';
import type { StandardOptions } from 'react-native-bluetooth-classic/lib/BluetoothNativeModule';
import { APP_UUID, GameMessage, parseMessage } from './protocol';

/** Extends StandardOptions to carry the service UUID (not in the public typings). */
interface UuidOptions extends StandardOptions {
  uuid: string;
  serviceName?: string;
}

type MessageHandler = (msg: GameMessage) => void;

class BluetoothManager {
  // The currently connected peer device (null when not connected).
  connectedDevice: BluetoothDevice | null = null;

  // Accumulates partial data between onDataReceived events.
  private _lineBuffer: string = '';

  // Active read subscription (must be removed on disconnect).
  private _readSubscription: BluetoothEventSubscription | null = null;

  // Registered application-level message handlers.
  private _handlers: Set<MessageHandler> = new Set();

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Attaches the onDataReceived listener to the connected device and wires up
   * the line-accumulation buffer.
   */
  private _registerReadListener(): void {
    if (!this.connectedDevice) {
      return;
    }

    this._lineBuffer = '';

    this._readSubscription = this.connectedDevice.onDataReceived(event => {
      // Append the new chunk to whatever was left from the previous event.
      this._lineBuffer += event.data;

      // Split on newlines – every element except the last is a complete line.
      const lines = this._lineBuffer.split('\n');

      // The last element is an incomplete fragment (or '' if the chunk ended
      // with '\n'). Keep it in the buffer.
      this._lineBuffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.length === 0) {
          continue;
        }
        const msg = parseMessage(trimmed);
        if (msg !== null) {
          this._emit(msg);
        }
      }
    });
  }

  /** Distributes a parsed message to all registered handlers. */
  private _emit(msg: GameMessage): void {
    this._handlers.forEach(h => h(msg));
  }

  /** Removes the current read subscription, if any. */
  private _removeReadListener(): void {
    if (this._readSubscription) {
      this._readSubscription.remove();
      this._readSubscription = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /**
   * Opens an RFCOMM server socket and waits for the partner to connect.
   *
   * @param onConnected Called on the JS thread once a peer has connected.
   * @param onError     Called with a human-readable error string on failure.
   * @param timeoutMs   How long (ms) to wait before giving up. Default 60 s.
   */
  async startAsHost(
    onConnected: () => void,
    onError: (err: string) => void,
    timeoutMs: number = 60_000,
  ): Promise<void> {
    // Set up a timeout that calls cancelAccept() and surfaces the error.
    let timedOut = false;
    const timeoutId = setTimeout(async () => {
      timedOut = true;
      try {
        await BluetoothClassic.cancelAccept();
      } catch {
        // Ignore – the accept may have already resolved.
      }
      onError('TIMEOUT');
    }, timeoutMs);

    try {
      // accept() blocks on the Java side until a client connects or it is cancelled.
      const acceptOptions: UuidOptions = {
        uuid: APP_UUID,
        serviceName: 'TapBattle',
      };
      const device = await BluetoothClassic.accept(acceptOptions);

      clearTimeout(timeoutId);

      if (timedOut) {
        // The accept resolved just as the timeout fired – ignore.
        return;
      }

      this.connectedDevice = device;
      this._registerReadListener();
      onConnected();
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      if (!timedOut) {
        const message = err instanceof Error ? err.message : String(err);
        onError(message);
      }
    }
  }

  /**
   * Connects to a bonded device by its Bluetooth address.
   *
   * @param address     The Bluetooth MAC address of the host device.
   * @param onConnected Called when the connection is established.
   * @param onError     Called with a human-readable error string on failure.
   */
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
      onConnected();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      onError(message);
    }
  }

  /**
   * Serialises and sends a GameMessage to the connected device.
   * Appends '\n' as the message delimiter.
   * Silently no-ops if there is no connected device.
   */
  sendMessage(msg: GameMessage): void {
    if (!this.connectedDevice) {
      return;
    }
    const payload = JSON.stringify(msg) + '\n';
    // Fire and forget – errors are not surfaced intentionally.
    this.connectedDevice.write(payload).catch(() => {
      // Ignore write errors silently.
    });
  }

  /**
   * Registers a message handler.
   *
   * @returns An unsubscribe function that removes this handler.
   */
  onMessage(handler: MessageHandler): () => void {
    this._handlers.add(handler);
    return () => {
      this._handlers.delete(handler);
    };
  }

  /**
   * Disconnects from the current device, clears the line buffer, and removes
   * the read listener.
   */
  disconnect(): void {
    this._removeReadListener();
    this._lineBuffer = '';

    if (this.connectedDevice) {
      this.connectedDevice.disconnect().catch(() => {
        // Ignore disconnect errors.
      });
      this.connectedDevice = null;
    }
  }
}

// Export a singleton instance.
export const bluetoothManager = new BluetoothManager();
