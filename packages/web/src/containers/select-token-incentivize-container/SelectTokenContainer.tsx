import React, { useCallback, useEffect, useMemo } from "react";
import SelectToken from "@components/common/select-token-incentivize/SelectTokenIncentivize";
import { useClearModal } from "@hooks/common/use-clear-modal";
import { useTokenData } from "@hooks/token/data/use-token-data";
import { TokenModel } from "@models/token/token-model";
import useEscCloseModal from "@hooks/common/use-esc-close-modal";
import { useGetAllowedExternalRewardTokenPaths } from "@query/pools";
import { filterAllowedIncentiveTokens, incentiveTokenPath } from "./incentive-token-filter";

interface SelectTokenIncentivizeContainerProps {
  changeToken?: (token: TokenModel) => void;
  callback?: (value: boolean) => void;
  poolTokens?: readonly TokenModel[];
}
const SelectTokenIncentivizeContainer: React.FC<SelectTokenIncentivizeContainerProps> = ({
  changeToken,
  callback,
  poolTokens,
}) => {
  const { tokens, balances, updateTokens, updateBalances } = useTokenData(true);
  const { data: allowedTokenPaths = [] } = useGetAllowedExternalRewardTokenPaths();
  const clearModal = useClearModal();

  useEffect(() => {
    updateTokens();
  }, []);

  useEffect(() => {
    if (tokens.length > 0) updateBalances();
  }, [tokens]);

  const combinedAllowedTokenPaths = useMemo(() => {
    const poolTokenPaths = (poolTokens ?? []).map(incentiveTokenPath);
    return [...poolTokenPaths, ...allowedTokenPaths];
  }, [allowedTokenPaths, poolTokens]);

  const filteredTokens = useMemo(() => {
    return filterAllowedIncentiveTokens(tokens, combinedAllowedTokenPaths);
  }, [combinedAllowedTokenPaths, tokens]);

  const selectToken = useCallback(
    (token: TokenModel) => {
      if (!changeToken) {
        return;
      }
      changeToken(token);
    },
    [changeToken],
  );

  const close = useCallback(() => {
    clearModal();
    callback?.(true);
  }, [clearModal, callback]);

  useEscCloseModal(close);

  return <SelectToken tokens={filteredTokens} tokenPrices={balances} changeToken={selectToken} close={close} />;
};

export default SelectTokenIncentivizeContainer;
