import { MATH_NEGATIVE_TYPE } from "@constants/option.constant";
import { TOKEN_PRICE_GRADE_TYPE } from "@models/token/token-price-grade";
import { type Token } from "./token-list.types";

export const createDummyTokenList = (): Token[] => [
  {
    priceGradeType: TOKEN_PRICE_GRADE_TYPE.ORACLE,
    token: {
      path: "1",
      name: "Bitcoin",
      symbol: "BTC",
      displaySymbol: "BTC",
      logoURI: "https://s2.coinmarketcap.com/static/img/coins/64x64/1.png",
    },
    price: "$12,090.09",
    priceOf1d: {
      status: MATH_NEGATIVE_TYPE.POSITIVE,
      value: "12.08%",
    },
    priceOf7d: {
      status: MATH_NEGATIVE_TYPE.NEGATIVE,
      value: "19.92%",
    },
    priceOf30d: {
      status: MATH_NEGATIVE_TYPE.NEGATIVE,
      value: "19.12%",
    },
    marketCap: "$311,421,241,255",
    liquidity: "$1,421,241,255",
    volume24h: "$311,421,241",
    mostLiquidPool: {
      tokenPair: {
        tokenA: {
          path: "2",
          name: "HEX",
          symbol: "HEX",
          displaySymbol: "HEX",
          logoURI:
            "https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39/logo.png",
        },
        tokenB: {
          path: "3",
          name: "USDCoin",
          symbol: "USDC",
          displaySymbol: "USDC",
          logoURI:
            "https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png",
        },
      },
      feeRate: "0.05%",
    },
    last7days: Array.from({ length: 40 }, (_, i) => 50 + ((i * 17) % 50)),
    idx: 1,
    graphStatus: MATH_NEGATIVE_TYPE.POSITIVE,
    isNative: false,
  },
];
