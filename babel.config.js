module.exports = function (api) {
  api.cache(true);
  return {
    // babel-preset-expo wires up Expo Router and the Reanimated/worklets plugin.
    // zustand's ESM middleware reads `import.meta.env`, which the web bundle
    // cannot evaluate as a classic script, so import.meta is transformed.
    presets: [['babel-preset-expo', { unstable_transformImportMeta: true }]],
  };
};
