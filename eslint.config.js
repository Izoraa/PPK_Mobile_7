// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // These files come from the Expo generator and the upstream Leaflet distribution.
    ignores: ['dist/*', '.expo/types/router.d.ts', 'assets/maps/dist/leaflet.js'],
  },
]);
