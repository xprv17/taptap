module.exports = {
  preset: '@react-native/jest-preset',
  moduleNameMapper: {
    '^react-native-bluetooth-classic$': '<rootDir>/__mocks__/react-native-bluetooth-classic.js',
    '^react-native-sound$': '<rootDir>/__mocks__/react-native-sound.js',
    '^@react-native-async-storage/async-storage$': '<rootDir>/__mocks__/@react-native-async-storage/async-storage.js',
    '^react-native-reanimated$': '<rootDir>/__mocks__/react-native-reanimated.js',
  },
transformIgnorePatterns: [
    'node_modules/(?!(react-native|@react-native|@react-navigation|react-native-screens|react-native-safe-area-context|react-native-reanimated)/)',
  ],
};
