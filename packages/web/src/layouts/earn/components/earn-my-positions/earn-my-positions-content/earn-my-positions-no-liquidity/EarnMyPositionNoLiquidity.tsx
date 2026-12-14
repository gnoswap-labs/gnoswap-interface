import BigNumber from "bignumber.js";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { sanitizeHtml } from "@utils/sanitize-html";

import { GNOT_TOKEN } from "@common/values/token-constant";
import IconNoPosition from "@components/common/icons/IconNoPosition";
import { WRAPPED_GNOT_PATH } from "@constants/environment.constant";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { AccountModel } from "@models/account/account-model";
import { useGetAllTokenPrices } from "@query/token";

import { NoLiquidityWrapper } from "./EarnMyPositionNoLiquidity.styles";

interface EarnMyPositionNoLiquidityProps {
  account: AccountModel | null;
  highestApr: number;
}

const EarnMyPositionNoLiquidity: React.FC<EarnMyPositionNoLiquidityProps> = ({ highestApr }) => {
  const { t } = useTranslation();
  const { walletBalances: balancesPrice, tokens } = useTokenData(true);
  const { data: tokenPrices = {} } = useGetAllTokenPrices();
  const availableBalance = useMemo(() => {
    return Object.entries(balancesPrice).reduce((acc, [key, value]) => {
      const path = key === "ugnot" ? WRAPPED_GNOT_PATH : key;
      const token = tokens.find(token => token.priceID === key || token.path === key || token.path === path);
      return acc.plus(
        BigNumber(value || 0)
          .shiftedBy(-(token?.decimals ?? GNOT_TOKEN.decimals))
          .multipliedBy(tokenPrices?.[path]?.pricesBefore?.latestPrice || 0),
      );
    }, BigNumber(0));
  }, [balancesPrice, tokenPrices, tokens]);
  const converted = useMemo(() => {
    if (availableBalance.gt("999990000000")) return "$>999.99B";
    if (availableBalance.gte("1000000000")) return `$${availableBalance.shiftedBy(-9).toFormat(2, BigNumber.ROUND_DOWN)}B`;
    if (availableBalance.gte("1000000")) return `$${availableBalance.shiftedBy(-6).toFormat(2, BigNumber.ROUND_DOWN)}M`;
    if (availableBalance.gte("1000")) return `$${availableBalance.shiftedBy(-3).toFormat(2, BigNumber.ROUND_DOWN)}K`;
    if (availableBalance.isInteger()) return `$${availableBalance.toFormat(0)}`;
    if (availableBalance.gt(0) && availableBalance.lt("0.000001")) return "$<0.000001";
    if (availableBalance.gt(0) && availableBalance.lt(1)) return `$${BigNumber(availableBalance.toFixed(5)).toFixed()}`;
    return `$${availableBalance.toFormat(2).replace(/\.?0+$/, "")}`;
  }, [availableBalance]);
  // TODO : Added Recoil OR Props

  return (
    <NoLiquidityWrapper>
      <IconNoPosition className="icon-no-position" />
      <p
        dangerouslySetInnerHTML={{
          __html: sanitizeHtml(t("Earn:positions.noliqui.lineOne", {
            converted,
            apr: BigNumber(highestApr).toFormat(0),
          })),
        }}
      />
      <span className="description">{t("Earn:positions.noliqui.lineTwo")}</span>
    </NoLiquidityWrapper>
  );
};

export default EarnMyPositionNoLiquidity;
