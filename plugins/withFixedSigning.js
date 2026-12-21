// Signs release APKs with Kanakku's private release key.
// Nothing secret is in this file: Gradle reads the key file path and passwords from environment
// variables that the GitHub workflow fills from repository secrets (see README → Release signing).
const { withAppBuildGradle } = require('expo/config-plugins');

const RELEASE_CONFIG = `
        release {
            def ksFile = System.getenv('KANAKKU_KEYSTORE_FILE')
            if (ksFile) {
                storeFile file(ksFile)
                storePassword System.getenv('KANAKKU_KEYSTORE_PASSWORD')
                keyAlias System.getenv('KANAKKU_KEY_ALIAS')
                keyPassword System.getenv('KANAKKU_KEY_PASSWORD')
            }
        }`;

module.exports = function withFixedSigning(config) {
  return withAppBuildGradle(config, cfg => {
    let g = cfg.modResults.contents;
    if (!g.includes('KANAKKU_KEYSTORE_FILE')) {
      g = g.replace(/signingConfigs\s*\{/, m => m + RELEASE_CONFIG);
      g = g.replace(/(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/, '$1signingConfig signingConfigs.release');
      if (!g.includes('signingConfig signingConfigs.release')) {
        throw new Error('withFixedSigning: could not set the release signing config');
      }
    }
    cfg.modResults.contents = g;
    return cfg;
  });
};
