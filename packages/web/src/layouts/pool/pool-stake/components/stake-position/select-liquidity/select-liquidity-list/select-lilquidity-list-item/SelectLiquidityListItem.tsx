import BigNumber from "bignumber.js";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";

import Badge, { BADGE_TYPE } from "@components/common/badge/Badge";
import DoubleLogo from "@components/common/double-logo/DoubleLogo";
import MissingLogo from "@components/common/missing-logo/MissingLogo";
import RangeBadge from "@components/common/range-badge/RangeBadge";
import Tooltip from "@components/common/tooltip/Tooltip";
import { useWindowSize } from "@hooks/common/use-window-size";
import { useGnotToGnot } from "@hooks/token/data/use-gnot-wugnot";
import { PoolPositionModel } from "@models/position/pool-position-model";
import { TokenModel } from "@models/token/token-model";
import { formatOtherPrice } from "@utils/new-number-utils";
import { isInRangePosition } from "@utils/stake-position-utils";

import { TokenTitleWrapper, TokenValueWrapper, tooltipWrapper, wrapper } from "./SelectLiquidityListItem.styles";

interface SelectLiquidityListItemProps {
  disabled?: boolean;
  position: PoolPositionModel;
  checkedList: string[];
  onCheckedItem: (checked: boolean, id: string) => void;
}

const TooltipContent: React.FC<{
  position: PoolPositionModel;
  disabled: boolean;
}> = ({ position, disabled }) => {
  const { t } = useTranslation();
  const { getGnotPath } = useGnotToGnot();

  const renderTokenValue = (token: TokenModel, tokenBalance: string) => {
    const tokenBalanceByTokenDecimal = BigNumber(tokenBalance || 0).toFormat();

    return (
      <TokenValueWrapper>
        <div className="value">
          <MissingLogo url={getGnotPath(token).logoURI} symbol={getGnotPath(token).symbol} width={20} />
          {token.displaySymbol}
        </div>
        <div className="value">{tokenBalanceByTokenDecimal}</div>
      </TokenValueWrapper>
    );
  };

  return (
    <div css={tooltipWrapper()}>
      <TokenTitleWrapper>
        <div className="title">{t("StakePosition:positionList.item.tooltip.tokenID")}</div>
        <div className="title">#{position.lpTokenId}</div>
      </TokenTitleWrapper>
      {renderTokenValue(position.pool.tokenA, position.tokenABalance)}
      {renderTokenValue(position.pool.tokenB, position.tokenBBalance)}
      {disabled && <div className="divider"></div>}
      {disabled && <div className="unstake-description">{t("StakePosition:positionList.item.disabled")}</div>}
    </div>
  );
};

const SelectLiquidityListItem: React.FC<SelectLiquidityListItemProps> = ({
  position,
  checkedList,
  onCheckedItem,
  disabled = false,
}) => {
  const { width } = useWindowSize();
  const { t } = useTranslation();

  const checked = useMemo(() => {
    return checkedList.includes(position.lpTokenId);
  }, [checkedList, position.lpTokenId]);

  const tokenA = useMemo(() => {
    return position.pool.tokenA;
  }, [position.pool.tokenA]);

  const tokenB = useMemo(() => {
    return position.pool.tokenB;
  }, [position.pool.tokenB]);

  const liquidityUSD = useMemo(() => {
    return formatOtherPrice(position.positionUsdValue, {
      isKMB: width < 400,
    });
  }, [position.positionUsdValue, width]);

  const inRange = useMemo(() => isInRangePosition(position), [position]);

  return (
    <li css={wrapper(checked)}>
      <div className="left-content">
        <input
          id={`checkbox-item-${position.lpTokenId}`}
          aria-label={`${t("StakePosition:positionList.item.tooltip.tokenID")} #${position.lpTokenId}`}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={e => onCheckedItem(e.target.checked, position.lpTokenId)}
          autoComplete={"off"}
          spellCheck={"false"}
        />
        <label htmlFor={`checkbox-item-${position.lpTokenId}`} />
        <Tooltip placement="top" FloatingContent={<TooltipContent position={position} disabled={disabled} />}>
          <div className="logo-wrapper">
            <DoubleLogo
              left={tokenA.logoURI}
              right={tokenB.logoURI}
              size={24}
              leftSymbol={tokenA.symbol}
              rightSymbol={tokenB.symbol}
            />
            {width > 768 && (
              <span className="token-id">{`${position.pool.tokenA.displaySymbol}/${position.pool.tokenB.displaySymbol}`}</span>
            )}
            <Badge text={`${Number(position.pool.fee) / 10000}%`} type={BADGE_TYPE.DARK_DEFAULT} />
            <RangeBadge status={inRange ? "IN" : "OUT"} />
          </div>
        </Tooltip>
      </div>
      <span className="liquidity-value">{liquidityUSD}</span>
    </li>
  );
};

export default SelectLiquidityListItem;
