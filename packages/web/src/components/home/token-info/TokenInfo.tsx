import React, { useCallback, useMemo } from "react";
import DoubleLogo from "@components/common/double-logo/DoubleLogo";
import IconTriangleArrowDown from "@components/common/icons/IconTriangleArrowDown";
import IconTriangleArrowUp from "@components/common/icons/IconTriangleArrowUp";
import { MATH_NEGATIVE_TYPE } from "@constants/option.constant";
import { MostLiquidPool, type Token } from "@components/home/token-list/token-list.types";
import { cx } from "@emotion/css";
import { tokenPairSymbolToOneCharacter } from "@utils/string-utils";
import { HoverSection, PriceValueWrapper, TableColumn, TokenInfoWrapper } from "./TokenInfo.styles";
import { TOKEN_TD_WIDTH } from "@constants/skeleton.constant";
import SimpleLineGraph from "@components/common/simple-line-graph/SimpleLineGraph";
import useCustomRouter from "@hooks/common/use-custom-router";
import TokenInfoCell from "@components/common/token-info-cell/TokenInfoCell";
import { useTokenPriceInfo } from "@hooks/token/data/use-token-price-info";
import PriceWarning from "@components/common/price-warning/PriceWarning";
import { usePrefetchNavigation } from "@hooks/common/use-prefetch-navigation";
import { QUERY_PARAMETER } from "@constants/page.constant";

interface TokenInfoProps {
  item: Token;
  idx: number;
}

const renderToNegativeType = (status: MATH_NEGATIVE_TYPE, value: string) => (
  <>
    {status === MATH_NEGATIVE_TYPE.NEGATIVE ? (
      <IconTriangleArrowDown />
    ) : status === MATH_NEGATIVE_TYPE.POSITIVE ? (
      <IconTriangleArrowUp />
    ) : null}
    <span>{value}</span>
  </>
);

const TokenInfo: React.FC<TokenInfoProps> = ({ item, idx }) => {
  const {
    token,
    price,
    priceOf1d,
    priceOf7d,
    priceOf30d,
    marketCap,
    liquidity,
    volume24h,
    mostLiquidPool,
    last7days,
    graphStatus,
    isNative,
    priceGradeType,
  } = item;
  const router = useCustomRouter();

  const { prefetch } = usePrefetchNavigation({
    pageType: "TOKEN",
    params: {
      [QUERY_PARAMETER.TOKEN_PATH]: token.path,
    },
  });

  const { priceStyle, shouldShowPriceWarning } = useTokenPriceInfo({ priceGradeType });

  const onClickPoolItem = (poolItem?: MostLiquidPool) => {
    if (!poolItem) return;

    const poolPath = `${poolItem.tokenPair.tokenA.path}:${poolItem.tokenPair.tokenB.path}:${
      Number(poolItem.feeRate.slice(0, poolItem.feeRate.length - 1)) * 10000
    }`;
    if (!!poolItem.tokenPair.tokenA.path || !!poolItem.tokenPair.tokenB.path) {
      router.movePageWithPoolPath("POOL", poolPath);
    }
  };

  const everyChartDataIsZero = useMemo(() => {
    return last7days.every(point => point === 0);
  }, [last7days]);

  const renderPrice = (value: string) => {
    return value === "--" ? <PriceValueWrapper>{value}</PriceValueWrapper> : <span>{value}</span>;
  };

  const handleClick = useCallback(() => {
    router.movePageWithTokenPath("TOKEN", token.path);
  }, [router, token.path]);

  const handleMouseEnter = useCallback(() => {
    prefetch();
  }, [prefetch]);

  return (
    <TokenInfoWrapper>
      <HoverSection onClick={handleClick} onMouseEnter={handleMouseEnter}>
        <TableColumn className="left" tdWidth={TOKEN_TD_WIDTH[0]}>
          <span className="token-index">{idx}</span>
        </TableColumn>
        <TableColumn className="name-col left left-padding" tdWidth={TOKEN_TD_WIDTH[1]}>
          <TokenInfoCell token={token} isNative={isNative} truncateName />
        </TableColumn>
        <TableColumn className={cx("right-padding-16", priceStyle.className)} tdWidth={TOKEN_TD_WIDTH[2]}>
          {renderPrice(price)}
          {shouldShowPriceWarning && <PriceWarning type={"PRICE"} />}
        </TableColumn>
        <TableColumn tdWidth={TOKEN_TD_WIDTH[3]} className={cx("right-padding-16", priceOf1d.status.toLowerCase())}>
          {renderToNegativeType(priceOf1d.status, priceOf1d.value)}
        </TableColumn>
        <TableColumn tdWidth={TOKEN_TD_WIDTH[4]} className={cx("right-padding-16", priceOf7d.status.toLowerCase())}>
          {renderToNegativeType(priceOf7d.status, priceOf7d.value)}
        </TableColumn>
        <TableColumn tdWidth={TOKEN_TD_WIDTH[5]} className={cx("right-padding-16", priceOf30d.status.toLowerCase())}>
          {renderToNegativeType(priceOf30d.status, priceOf30d.value)}
        </TableColumn>
        <TableColumn className={cx("right-padding-16", priceStyle.className)} tdWidth={TOKEN_TD_WIDTH[6]}>
          <span>{marketCap}</span>
        </TableColumn>
        <TableColumn className={cx("right-padding-12", priceStyle.className)} tdWidth={TOKEN_TD_WIDTH[7]}>
          <span>{liquidity}</span>
        </TableColumn>

        <TableColumn className={cx("right-padding-12", priceStyle.className)} tdWidth={TOKEN_TD_WIDTH[8]}>
          <span className="volume">{volume24h}</span>
        </TableColumn>
      </HoverSection>
      <HoverSection
        onClick={() => onClickPoolItem(mostLiquidPool)}
        className={mostLiquidPool ? "" : "disabled-pointer"}
      >
        <TableColumn className="liquid-col padding-12" tdWidth={TOKEN_TD_WIDTH[9]}>
          {mostLiquidPool ? (
            <>
              <DoubleLogo
                left={mostLiquidPool.tokenPair.tokenA.logoURI}
                right={mostLiquidPool.tokenPair.tokenB.logoURI}
                size={20}
                leftSymbol={mostLiquidPool.tokenPair.tokenA.symbol}
                rightSymbol={mostLiquidPool.tokenPair.tokenB.symbol}
              />
              <span className="liquid-symbol right-padding-12">
                {tokenPairSymbolToOneCharacter(mostLiquidPool.tokenPair)}
              </span>
              <span className="fee-rate right-padding-12">{mostLiquidPool.feeRate}</span>
            </>
          ) : (
            "-"
          )}
        </TableColumn>
      </HoverSection>
      <TableColumn tdWidth={TOKEN_TD_WIDTH[10]} className="right-padding-12 last7days-graph">
        {!everyChartDataIsZero && <SimpleLineGraph width={100} height={33} datas={last7days} status={graphStatus} />}
      </TableColumn>
    </TokenInfoWrapper>
  );
};

export default TokenInfo;
