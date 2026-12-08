import HomeSwap from "@components/home/home-swap/HomeSwap";
import { useSlippage } from "@hooks/common/use-slippage";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { TokenModel } from "@models/token/token-model";
import BigNumber from "bignumber.js";
import useRouter from "@hooks/common/use-custom-router";
import React, { useMemo, useState, useEffect } from "react";
import { useSetAtom } from "jotai";
import { SwapState } from "@states/index";
import { checkGnotPath } from "@utils/common";
import { EMPTY_TOKEN_PRICES, GNOT_TOKEN, GNS_TOKEN } from "@common/values/token-constant";
import { formatPrice } from "@utils/new-number-utils";
import { useInterval } from "@hooks/common/use-interval";
import { useGetAllTokenPrices, useGetTradableTokens } from "@query/token";
import { WRAPPED_GNOT_PATH } from "@constants/environment.constant";

const DEFAULT_TOKEN_A_AMOUNT = "1000";
const TOKEN_ROTATION_INTERVAL = 2000 as const;
// Token paths to exclude from circulation (tokenA and Wrapped GNOT)
const EXCLUDED_TOKEN_PATHS = [GNOT_TOKEN.path, WRAPPED_GNOT_PATH];

const HomeSwapContainer: React.FC = () => {
  const router = useRouter();
  const { data: tokenPrices = EMPTY_TOKEN_PRICES } = useGetAllTokenPrices();
  // The rotation offers tokens to swap into, so it only cycles through tradable tokens.
  const { data: { tokens = [] } = {} } = useGetTradableTokens(true);
  const [tokenB, setTokenB] = useState<TokenModel>(GNS_TOKEN);
  // Index of the currently circulating token
  const [currentTokenIndex, setCurrentTokenIndex] = useState(0);
  const { resetSlippage } = useSlippage({ resetOnMount: false });
  const { connected } = useWallet();
  const setSwapValue = useSetAtom(SwapState.swap);

  const tokenAUSD = useMemo(() => {
    const gnotPrice = tokenPrices[checkGnotPath(GNOT_TOKEN.priceID)];
    if (!gnotPrice) {
      return null;
    }
    const calculateValue = BigNumber(DEFAULT_TOKEN_A_AMOUNT).multipliedBy(gnotPrice.usd).toNumber();
    return isNaN(calculateValue) ? null : calculateValue;
  }, [tokenPrices]);

  // Token auto-rotation logic
  useInterval(() => {
    if (tokens && tokens.length > 0) {
      // Generate a list of available tokens by filtering out the ones you want to exclude
      const availableTokens = tokens.filter(token => !EXCLUDED_TOKEN_PATHS.includes(token.path));

      if (availableTokens.length > 0) {
        // Cycle to next token
        const nextIndex = (currentTokenIndex + 1) % availableTokens.length;
        setCurrentTokenIndex(nextIndex);
        setTokenB(availableTokens[nextIndex]);
      }
    }
  }, TOKEN_ROTATION_INTERVAL);

  const swapNow = () => {
    router.push(`/swap?from=${GNOT_TOKEN.path}&to=${tokenB.path}`);
  };

  useEffect(() => {
    resetSlippage();
    setSwapValue({
      tokenA: null,
      tokenB: null,
      type: "EXACT_IN",
      tokenAAmount: "",
      tokenBAmount: "",
    });
  }, [resetSlippage, setSwapValue]);
  return (
    <HomeSwap
      tokenA={GNOT_TOKEN}
      tokenB={tokenB}
      tokenAUSDStr={formatPrice(tokenAUSD, { isKMB: false, approx: true })}
      swapNow={swapNow}
      connected={connected}
    />
  );
};

export default HomeSwapContainer;
