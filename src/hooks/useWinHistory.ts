import AsyncStorage from '@react-native-async-storage/async-storage';
import { useState, useEffect } from 'react';

const RECORD_KEY = '@tapbattle/record';

interface WinRecord {
  wins: number;
  losses: number;
}

interface UseWinHistoryReturn {
  wins: number;
  losses: number;
  recordWin: () => Promise<void>;
  recordLoss: () => Promise<void>;
}

async function readRecord(): Promise<WinRecord> {
  try {
    const raw = await AsyncStorage.getItem(RECORD_KEY);
    if (raw === null) {
      return { wins: 0, losses: 0 };
    }
    const parsed = JSON.parse(raw) as WinRecord;
    return {
      wins: typeof parsed.wins === 'number' ? parsed.wins : 0,
      losses: typeof parsed.losses === 'number' ? parsed.losses : 0,
    };
  } catch {
    return { wins: 0, losses: 0 };
  }
}

async function writeRecord(record: WinRecord): Promise<void> {
  await AsyncStorage.setItem(RECORD_KEY, JSON.stringify(record));
}

export function useWinHistory(): UseWinHistoryReturn {
  const [wins, setWins] = useState(0);
  const [losses, setLosses] = useState(0);

  // Load the record from AsyncStorage on mount
  useEffect(() => {
    readRecord().then(record => {
      setWins(record.wins);
      setLosses(record.losses);
    });
  }, []);

  const recordWin = async (): Promise<void> => {
    const current = await readRecord();
    const updated: WinRecord = { wins: current.wins + 1, losses: current.losses };
    await writeRecord(updated);
    setWins(updated.wins);
    setLosses(updated.losses);
  };

  const recordLoss = async (): Promise<void> => {
    const current = await readRecord();
    const updated: WinRecord = { wins: current.wins, losses: current.losses + 1 };
    await writeRecord(updated);
    setWins(updated.wins);
    setLosses(updated.losses);
  };

  return { wins, losses, recordWin, recordLoss };
}
