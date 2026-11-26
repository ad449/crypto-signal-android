module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      'react-native-reanimated/plugin',
      [
        'module-resolver',
        {
          root: ['./src'],
          extensions: ['.ts', '.tsx', '.js', '.jsx'],
          alias: {
            '@engine':  './src/engine',
            '@screens': './src/screens',
            '@components': './src/components',
            '@shared': './src/shared',
            '@db':     './src/db',
          },
        },
      ],
    ],
  };
};
