module.exports = {
  env: {
    browser: true,
    es2021: true,
    jest: true,
    node: true,
  },
  parser: "@typescript-eslint/parser",
  extends: ["next", "prettier", "plugin:storybook/recommended"],
  rules: {
    "no-restricted-properties": [
      "error",
      { object: "Promise", property: "withResolvers", message: "Use new Promise(...) in browser runtime code." },
    ],
    "linebreak-style": ["error", "unix"],
    quotes: ["error", "double"],
    semi: ["error", "always"],
    "array-element-newline": [
      "error",
      {
        ArrayExpression: "consistent",
        ArrayPattern: { multiline: true },
      },
    ],
    "@typescript-eslint/no-explicit-any": "error",
    "@typescript-eslint/no-unused-vars": "error",
    "@typescript-eslint/no-unused-expressions": "error",
    "no-duplicate-imports": "error",
    "@typescript-eslint/ban-types": "off",
    "@typescript-eslint/no-empty-function": "warn",
    "@typescript-eslint/no-empty-interface": "warn",
  },
  settings: {
    "import/external-module-folders": [".yarn"],
    react: {
      version: "detect",
    },
  },
};
