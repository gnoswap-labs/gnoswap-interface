import HomeSwap from "@components/home/home-swap/HomeSwap";
import { useSlippage } from "@hooks/common/use-slippage";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { useWallet } from "@hooks/wallet/data/use-wallet";
import { TokenModel } from "@models/token/token-model";
import BigNumber from "bignumber.js";
import useRouter from "@hooks/common/use-custom-router";
import React, { useCallback, useMemo, useState, useEffect } from "react";
import { useAtom } from "jotai";
import { SwapState } from "@states/index";
import { checkGnotPath } from "@utils/common";
import { GNOT_TOKEN, GNS_TOKEN } from "@common/values/token-constant";
import { formatPrice } from "@utils/new-number-utils";
import { useInterval } from "@hooks/common/use-interval";
import { useGetTradableTokens } from "@query/token";
import { WRAPPED_GNOT_PATH } from "@constants/environment.constant";

const DEFAULT_TOKEN_A_AMOUNT = "1000";
const TOKEN_ROTATION_INTERVAL = 2000 as const;

const HomeSwapContainer: React.FC = () => {
  const router = useRouter();
  const { tokenPrices } = useTokenData(true);
  // The rotation offers tokens to swap into, so it only cycles through tradable tokens.
  const { data: { tokens = [] } = {} } = useGetTradableTokens(true);
  const [tokenB, setTokenB] = useState<TokenModel | null>(GNS_TOKEN);
  // Index of the currently circulating token
  const [currentTokenIndex, setCurrentTokenIndex] = React.useState(0);
  // Reset the shared slippage to its default when the home swap mounts.
  useSlippage();
  const { connected } = useWallet();
  const [, setSwapValue] = useAtom(SwapState.swap);

  const tokenAUSD = useMemo(() => {
    if (!tokenPrices[checkGnotPath(GNOT_TOKEN.priceID)]) {
      return null;
    }
    const calculateValue = BigNumber(DEFAULT_TOKEN_A_AMOUNT)
      .multipliedBy(tokenPrices[checkGnotPath(GNOT_TOKEN.priceID)].usd)
      .toNumber();
    return isNaN(calculateValue) ? null : calculateValue;
  }, [tokenPrices]);

  // Token paths to exclude from circulation (tokenA and Wrapped GNOT)
  const excludedTokenPaths = [GNOT_TOKEN.path, WRAPPED_GNOT_PATH];

  // Token auto-rotation logic
  useInterval(() => {
    if (tokens && tokens.length > 0) {
      // Generate a list of available tokens by filtering out the ones you want to exclude
      const availableTokens = tokens.filter(token => !excludedTokenPaths.includes(token.path));

      if (availableTokens.length > 0) {
        // Cycle to next token
        const nextIndex = (currentTokenIndex + 1) % availableTokens.length;
        setCurrentTokenIndex(nextIndex);
        setTokenB(availableTokens[nextIndex]);
      }
    }
  }, TOKEN_ROTATION_INTERVAL);

  const swapTokenInfo = {
    tokenA: GNOT_TOKEN,
    tokenB,
    tokenAUSDStr: formatPrice(tokenAUSD, { isKMB: false, approx: true }),
  };

  const swapNow = useCallback(() => {
    router.push(`/swap?from=${GNOT_TOKEN.path}&to=${tokenB?.path}`);
  }, [router, tokenB]);

  useEffect(() => {
    setSwapValue({
      tokenA: null,
      tokenB: null,
      type: "EXACT_IN",
      tokenAAmount: "",
      tokenBAmount: "",
    });
  }, []);
  return <HomeSwap swapTokenInfo={swapTokenInfo} swapNow={swapNow} connected={connected} tokenB={tokenB} />;
};

export default HomeSwapContainer;
