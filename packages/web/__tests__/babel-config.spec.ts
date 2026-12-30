/** @jest-environment node */
/* eslint-disable @typescript-eslint/no-require-imports */
const { transformSync } = require("@babel/core");
const babelConfig = require("../.babelrc");

describe("Babel config", () => {
  it("keeps the exponentiation operator in the browser build", () => {
    // Jest compiles with SWC, so run the Babel config as the production client build does.
    const { code } = transformSync("export const power = (base, exponent) => base ** exponent;", {
      ...babelConfig,
      babelrc: false,
      configFile: false,
      filename: "power.js",
      caller: { name: "babel-loader", isServer: false, isDev: false },
    });

    expect(code).toContain("base ** exponent");
    expect(code).not.toContain("Math.pow");
  });
});
