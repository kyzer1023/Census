// Let Metro bundle the backend's DFDV fixture (backend/fixtures/dfdv-report.json),
// which the app shows when the API is unreachable.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, '../backend/fixtures')];

module.exports = config;
