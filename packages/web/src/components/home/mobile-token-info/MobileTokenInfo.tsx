import { cx } from "@emotion/css";
import React from "react";

import IconTriangleArrowDown from "@components/common/icons/IconTriangleArrowDown";
import IconTriangleArrowUp from "@components/common/icons/IconTriangleArrowUp";
import TokenInfoCell from "@components/common/token-info-cell/TokenInfoCell";
import { MATH_NEGATIVE_TYPE } from "@constants/option.constant";
import { MOBILE_TOKEN_TD_WIDTH } from "@constants/skeleton.constant";
import { type Token } from "@containers/token-list-container/TokenListContainer";
import useCustomRouter from "@hooks/common/use-custom-router";
import { DEVICE_TYPE } from "@styles/media";

import { HoverSection, PriceValueWrapper, TableColumn, TokenInfoWrapper } from "./MobileTokenInfo.styles";
import { useTokenPriceInfo } from "@hooks/token/data/use-token-price-info";
import PriceWarning from "@components/common/price-warning/PriceWarning";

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

const MobileTokenInfo: React.FC<TokenInfoProps> = ({ item, idx }) => {
  const { token, price, priceOf1d, priceGradeType } = item;
  const router = useCustomRouter();

  const { priceStyle, shouldShowPriceWarning } = useTokenPriceInfo({ priceGradeType });

  const renderPrice = (price: string | number) => {
    return price === "--" ? <PriceValueWrapper>{price}</PriceValueWrapper> : <span>{price}</span>;
  };

  const onClickItem = (path: string) => {
    router.movePageWithTokenPath("TOKEN", path);
  };

  return (
    <TokenInfoWrapper>
      <HoverSection onClick={() => onClickItem(token.path)}>
        <TableColumn className="name-col left" tdWidth={MOBILE_TOKEN_TD_WIDTH[1]}>
          <span className="token-index">{idx}</span>
          <TokenInfoCell token={token} isNative={item.isNative} breakpoint={DEVICE_TYPE.MOBILE} truncateName />
        </TableColumn>
        <TableColumn className={cx("price-col", priceStyle.className)} tdWidth={MOBILE_TOKEN_TD_WIDTH[2]}>
          <span>
            {renderPrice(price)}
            {shouldShowPriceWarning && <PriceWarning type={"PRICE"} />}
          </span>
          <div className={cx(priceOf1d.status.toLowerCase())}>
            {renderToNegativeType(priceOf1d.status, priceOf1d.value)}
          </div>
        </TableColumn>
      </HoverSection>
    </TokenInfoWrapper>
  );
};

export default MobileTokenInfo;
