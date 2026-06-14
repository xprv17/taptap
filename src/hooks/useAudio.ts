/**
 * useAudio – audio and haptic feedback for TapBattle.
 *
 * IMPORTANT: Before building the Android APK you must place real MP3 files at:
 *   android/app/src/main/res/raw/tap.mp3
 *   android/app/src/main/res/raw/win.mp3
 *
 * react-native-sound on Android requires files in res/raw/ with lowercase names,
 * no hyphens, and no spaces. If the files are absent or corrupt the hook silently
 * degrades — the game runs without audio. Haptic vibration always fires regardless
 * of whether sound files loaded successfully.
 */

import { useEffect, useRef } from 'react';
import Sound from 'react-native-sound';
import { Vibration } from 'react-native';

// Must be called once before any Sound instances are created.
Sound.setCategory('Playback');

/**
 * Attempt to load a sound from Android res/raw.
 * Returns null if the file is missing or fails to load — callers must handle null.
 */
function loadSound(filename: string): Promise<Sound | null> {
  return new Promise(resolve => {
    const sound = new Sound(filename, Sound.MAIN_BUNDLE, (error: Error | null) => {
      if (error) {
        // File missing or corrupt — degrade gracefully.
        resolve(null);
      } else {
        resolve(sound);
      }
    });
  });
}

export interface UseAudioReturn {
  playTap: () => void;
  playWin: () => void;
}

export function useAudio(): UseAudioReturn {
  // Refs so the stable callbacks always see the latest Sound instance.
  const tapRef = useRef<Sound | null>(null);
  const winRef = useRef<Sound | null>(null);

  useEffect(() => {
    let cancelled = false;

    // Load both sounds concurrently.
    Promise.all([
      loadSound('tap'),
      loadSound('win'),
    ]).then(([tap, win]) => {
      if (!cancelled) {
        tapRef.current = tap;
        winRef.current = win;
      } else {
        // Component unmounted before load finished — release immediately.
        tap?.release();
        win?.release();
      }
    });

    return () => {
      cancelled = true;
      // Release on unmount to free native resources.
      tapRef.current?.release();
      winRef.current?.release();
      tapRef.current = null;
      winRef.current = null;
    };
  }, []);

  const playTap = () => {
    const sound = tapRef.current;
    if (sound) {
      // stop-before-play: fixes Android react-native-sound bug (FEAS-10) where
      // calling play() on a still-playing sound silently fails to restart.
      sound.stop(() => {
        sound.play((success: boolean) => {
          if (!success) {
            // Decode error — not actionable, ignore.
          }
        });
      });
    }
    // Haptic always fires even if audio failed to load.
    Vibration.vibrate(40);
  };

  const playWin = () => {
    const sound = winRef.current;
    if (sound) {
      sound.stop(() => {
        sound.play((success: boolean) => {
          if (!success) {
            // Decode error — not actionable, ignore.
          }
        });
      });
    }
    // Double-pulse haptic pattern: [delay, vibrate, pause, vibrate]
    Vibration.vibrate([0, 80, 60, 120]);
  };

  return { playTap, playWin };
}
