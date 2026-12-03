jest.mock(
  '@react-native-async-storage/async-storage',
  () => jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Firebase Auth Web SDK needs a real Node fetch implementation in Jest Expo.
const { fetch: nodeFetch } = jest.requireActual<{ fetch: typeof fetch }>('undici');
global.fetch = nodeFetch;

jest.setTimeout(30_000);
