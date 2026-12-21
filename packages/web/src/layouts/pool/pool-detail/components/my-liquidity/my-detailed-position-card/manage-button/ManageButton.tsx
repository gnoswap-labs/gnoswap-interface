import { useTranslation } from "react-i18next";

import { REPOSITION_ENABLED } from "@constants/environment.constant";
import useCustomRouter from "@hooks/common/use-custom-router";
import { PoolPositionModel } from "@models/position/pool-position-model";

import { POSITION_ACTION } from "./types";

import { ManageButtonWrapper, ManageItem } from "./ManageButton.styles";
import { useMemo } from "react";

interface ManageButtonProps {
  position: PoolPositionModel;
  inRange: boolean;
  isClosed: boolean;
  isStaked: boolean;
  isStakable: boolean;
}

const ManageButton: React.FC<ManageButtonProps> = ({ position, inRange, isClosed, isStaked, isStakable }) => {
  const router = useCustomRouter();
  const { t } = useTranslation();

  const handleSelect = (text: POSITION_ACTION) => {
    switch (text) {
      case POSITION_ACTION.DECREASE:
        router.movePageWithPositionId("POSITION_DECREASE_LIQUIDITY", position.poolPath, position.lpTokenId);
        break;
      case POSITION_ACTION.INCREASE:
        router.movePageWithPositionId("POSITION_INCREASE_LIQUIDITY", position.poolPath, position.lpTokenId);
        break;
      case POSITION_ACTION.REPOSITION:
        router.movePageWithPositionId("POSITION_REPOSITION", position.poolPath, position.lpTokenId);
        break;
      case POSITION_ACTION.REMOVE:
        router.movePageWithPositionId("POOL_REMOVE", position.poolPath, position.lpTokenId);
        break;
      case POSITION_ACTION.STAKE:
        router.movePageWithPositionId("POOL_STAKE", position.poolPath, position.lpTokenId);
        break;
      case POSITION_ACTION.UNSTAKE:
        router.movePageWithPositionId("POOL_UNSTAKE", position.poolPath, position?.id);
        break;
    }
  };

  const itemList = useMemo(() => {
    if (isClosed) return [POSITION_ACTION.INCREASE];
    if (isStaked) return [POSITION_ACTION.UNSTAKE];
    const base = isStakable ? [POSITION_ACTION.STAKE] : [];
    return [
      ...base,
      POSITION_ACTION.REMOVE,
      ...(REPOSITION_ENABLED ? [POSITION_ACTION.REPOSITION] : []),
      POSITION_ACTION.INCREASE,
      POSITION_ACTION.DECREASE,
    ];
  }, [isClosed, isStaked, isStakable]);

  return (
    <ManageButtonWrapper
      className={[
        !inRange && !isClosed ? "out-range" : "",
        isStakable ? "stakable" : "",
        isStaked ? "staked" : "",
      ].join(" ")}
      current={t("Pool:position.card.btn.manage.label")}
      items={itemList}
      select={handleSelect}
      render={item => <ManageItem>{t(item)}</ManageItem>}
    />
  );
};

export default ManageButton;
