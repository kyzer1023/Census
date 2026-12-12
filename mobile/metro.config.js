// The app shares the report comparison helper and the offline DFDV fixture.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.watchFolders = [
  ...(config.watchFolders ?? []),
  path.resolve(__dirname, '../backend/fixtures'),
  path.resolve(__dirname, '../backend/src/report'),
];

module.exports = config;
