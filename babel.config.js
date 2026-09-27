module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    ['module-resolver', {
      root: ['./src'],
      extensions: ['.ios.js','.android.js','.js','.ts','.tsx','.json','.native.js'],
      alias: {
        '@engine':     './src/engine',
        '@screens':    './src/screens',
        '@components': './src/components',
        '@shared':     './src/shared',
      },
    }],
  ],
};
