import { useTranslation } from "next-i18next";
import React, { useMemo } from "react";

import { TokenError } from "@common/errors/token";
import Footer from "@components/common/footer/Footer";
import BreadcrumbsContainer, { BreadcrumbTypes } from "@containers/breadcrumbs-container/BreadcrumbsContainer";
import HeaderContainer from "@containers/header-container/HeaderContainer";
import useCustomRouter from "@hooks/common/use-custom-router";
import { isTokenTradable } from "@models/token/token-model";
import { useGetToken } from "@query/token";

import TrendingCryptos from "./components/trending-cryptos/TrendingCryptos";
import BestPoolsContainer from "./containers/best-pools-container/BestPoolsContainer";
import GainerAndLoserContainer from "./containers/gainer-and-loser-container/GainerAndLoserContainer";
import TokenChartContainer from "./containers/token-chart-container/TokenChartContainer";
import TokenDescriptionContainer from "./containers/token-description-container/TokenDescriptionContainer";
import TokenInfoContentContainer from "./containers/token-info-content-container/TokenInfoContentContainer";
import TokenSwapContainer from "./containers/token-swap-container/TokenSwapContainer";
import TrendingCryptoCardListContainer from "./containers/trending-crypto-card-list-container/TrendingCryptoCardListContainer";
import TokenLayout from "./TokenLayout";

const TokenDetail: React.FC = () => {
  const router = useCustomRouter();
  const path = router.getTokenPath();
  const { t } = useTranslation();

  const { data: token, isLoading: isLoadingToken } = useGetToken(path, {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    onError: (err: any) => {
      if (err?.["response"]?.["status"] === 404) {
        router.push("/");
      }
      if (err instanceof TokenError) {
        router.push("/");
      }
    },
  });

  const steps = useMemo(() => {
    return [
      {
        title: t("common:main"),
        path: "/",
      },
      {
        title: `${token?.displaySymbol || ""}`,
        path: "",
        options: {
          type: "TOKEN_SYMBOL" as BreadcrumbTypes,
          token: token,
        },
      },
    ];
  }, [token, t]);

  const showTradingCards = !!token && isTokenTradable(token);

  return (
    <TokenLayout
      header={<HeaderContainer />}
      breadcrumbs={<BreadcrumbsContainer listBreadcrumb={steps} isLoading={isLoadingToken} w="102px" />}
      chart={<TokenChartContainer />}
      info={<TokenInfoContentContainer showMarketInfo={showTradingCards} />}
      description={<TokenDescriptionContainer />}
      swap={showTradingCards ? <TokenSwapContainer /> : null}
      bestPools={showTradingCards ? <BestPoolsContainer /> : null}
      trending={<TrendingCryptos cardList={<TrendingCryptoCardListContainer />} />}
      gainersAndLosers={<GainerAndLoserContainer />}
      footer={<Footer />}
    />
  );
};

export default TokenDetail;
