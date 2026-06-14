/**
 * App.tsx – root of TapBattle.
 *
 * Sets up a NativeStackNavigator with four screens:
 *   Home       → HomeScreen
 *   Connection → ConnectionScreen  (receives role param)
 *   Match      → MatchScreen       (receives role param)
 *   Result     → ResultScreen      (receives winner + role params)
 */

import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { HomeScreen } from './src/screens/HomeScreen';
import { ConnectionScreen } from './src/screens/ConnectionScreen';
import { MatchScreen } from './src/screens/MatchScreen';
import { ResultScreen } from './src/screens/ResultScreen';

// ---------------------------------------------------------------------------
// Navigation types
// ---------------------------------------------------------------------------

export type RootStackParamList = {
  Home: undefined;
  Connection: { role: 'host' | 'joiner' };
  Match: { role: 'host' | 'joiner' };
  Result: { winner: 'host' | 'joiner'; role: 'host' | 'joiner' };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------

export default function App() {
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Home" component={HomeScreen} />
          <Stack.Screen name="Connection" component={ConnectionScreen} />
          <Stack.Screen name="Match" component={MatchScreen} />
          <Stack.Screen name="Result" component={ResultScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
