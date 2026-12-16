const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
const shared = path.resolve(__dirname, '../api/src');
const places = path.resolve(__dirname, '../api/data');
const samples = path.resolve(__dirname, '../api/samples');
config.watchFolders = [...(config.watchFolders || []), shared, places, samples];

module.exports = config;
