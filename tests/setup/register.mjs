// Lets the tests run the real app code on a computer: phone-only modules are swapped for stand-ins.
// registerHooks covers both import and require (the app code is loaded as CommonJS by tsx).
import { registerHooks } from 'node:module';

const MOCKS = {
  'expo-sqlite': new URL('../mocks/expo-sqlite.ts', import.meta.url).href,
  '@react-native-async-storage/async-storage': new URL('../mocks/async-storage.ts', import.meta.url).href,
};
registerHooks({
  resolve(specifier, context, next) {
    if (MOCKS[specifier]) return { url: MOCKS[specifier], shortCircuit: true };
    return next(specifier, context);
  },
});
