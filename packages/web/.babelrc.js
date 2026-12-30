module.exports = {
  presets: [
    [
      "next/babel",
      {
        "preset-env": {
          // This list replaces the one in next/babel, so its transform-typeof-symbol entry is repeated.
          // Lowering `**` to Math.pow throws on BigInt operands.
          exclude: ["transform-typeof-symbol", "transform-exponentiation-operator"],
        },
        "preset-react": {
          runtime: "automatic",
          importSource: "@emotion/react",
        },
      },
    ],
  ],
  plugins: ["@emotion/babel-plugin"],
};
