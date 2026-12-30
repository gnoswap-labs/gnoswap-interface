/** @type {import('next').NextConfig} */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { i18n } = require("./next-i18next.config");

const nextConfig = {
  reactStrictMode: true,
  i18n,
  // Loaded as an external, the SDK imports @noble/curves while @cosmjs/crypto requires it, which crashes Node.
  transpilePackages: ["@adena-wallet/sdk", "@noble/curves"],
  async rewrites() {
    const apiUrl = process.env.API_BASE_URL || "http://localhost:8080";

    return [
      {
        source: "/api/v1/:path*",
        destination: `${apiUrl}/v1/:path*`,
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/500",
        destination: "/",
        permanent: false,
      },
    ];
  },
  webpack(config) {
    config.module.rules.push({
      test: /\.svg$/i,
      issuer: /\.[jt]sx?$/,
      use: ["@svgr/webpack", "url-loader"],
    });
    return config;
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
};

module.exports = nextConfig;
