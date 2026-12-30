import { useSetAtom } from "jotai";
import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { WalletResponse } from "@common/clients/wallet-client/protocols";
import IconAddPositionCircle from "@components/common/icons/IconAddPositionCircle";
import IconRemovePositionCircle from "@components/common/icons/IconRemovePositionCircle";
import IconSwapCircle from "@components/common/icons/IconSwapCircle";
import OpenAdenaMobileButton from "@components/common/open-adena-mobile-button/OpenAdenaMobileButton";
import { REPOSITION_CONFIRMATION_PENDING } from "@constants/reposition.constant";
import type { RepositionSwapResponse } from "@hooks/pool/data/use-reposition-handle";
import { TokenModel } from "@models/token/token-model";
import { RepositionLiquidityFailedResponse, RepositionLiquiditySuccessResponse } from "@repositories/position/response";
import { CommonState } from "@states/index";

import { RepositionBroadcastProgressWrapper } from "./RepositionBroadcastProgress.styles";
import RepositionBroadcastProgressState, { ProgressStateType } from "./RepositionBroadcastProgressState";

export interface RepositionBroadcastProgressProps {
  tokenA: TokenModel;
  tokenB: TokenModel;
  swapAtoB: boolean;
  removePosition: () => Promise<WalletResponse | null>;
  swapRemainToken: () => Promise<RepositionSwapResponse | null>;
  reposition: (
    swapToken: TokenModel | null,
    swapAmount: string | null,
  ) => Promise<WalletResponse<RepositionLiquiditySuccessResponse | RepositionLiquidityFailedResponse> | null>;
  closeModal: () => void;
  isSkipSwap: boolean;
}

const RepositionBroadcastProgress: React.FC<RepositionBroadcastProgressProps> = ({
  removePosition,
  reposition,
  swapRemainToken,
  closeModal,
  tokenA,
  tokenB,
  swapAtoB,
  isSkipSwap,
}) => {
  const { t } = useTranslation();

  const [removePositionState, setRemovePositionState] = useState<ProgressStateType>("NONE");
  const [swapState, setSwapState] = useState<ProgressStateType>("NONE");
  const [swapResult, setSwapResult] = useState<{ token: TokenModel; amount: string } | null>(null);
  const [addPositionState, setAddPositionState] = useState<ProgressStateType>("NONE");
  const [shownPendingBroadcasts, setShownPendingBroadcasts] = useState<string[]>([]);
  const setModalPendingBroadcasts = useSetAtom(CommonState.modalPendingBroadcasts);
  // Registered once rendered; ModalContainer and the close buttons clear them when the user closes this view.
  useEffect(
    () => setModalPendingBroadcasts(shownPendingBroadcasts),
    [setModalPendingBroadcasts, shownPendingBroadcasts],
  );
  useEffect(() => () => setModalPendingBroadcasts([]), [setModalPendingBroadcasts]);
  const showConfirmationPending = ({ pendingBroadcastId }: { pendingBroadcastId?: string }) => {
    if (pendingBroadcastId) setShownPendingBroadcasts(ids => [...ids, pendingBroadcastId]);
  };

  const isActive = useCallback((state: ProgressStateType) => {
    return !["NONE", "INIT"].includes(state);
  }, []);

  const makeActiveClassName = useCallback((className: string, active: boolean) => {
    if (!active) {
      return className;
    }
    return `${className} active`;
  }, []);

  const processRemovePosition = (callback: () => void) => {
    if (removePositionState !== "INIT") {
      return;
    }

    setRemovePositionState("WAIT");

    removePosition().then(response => {
      if (!response) {
        setRemovePositionState("FAIL");
        return;
      }
      if (response.type === REPOSITION_CONFIRMATION_PENDING) {
        showConfirmationPending(response);
        setRemovePositionState("CONFIRMATION_PENDING");
        return;
      }

      if (response.code === 4000) {
        setRemovePositionState("REJECTED");
        return;
      }

      if (response.code !== 0 || response.data === null) {
        setRemovePositionState("FAIL");
        return;
      }

      setRemovePositionState("SUCCESS");
      callback();
    });
  };

  const processSwap = (callback: () => void) => {
    if (swapState !== "INIT") {
      return;
    }

    setSwapResult(null);
    setSwapState("WAIT");

    swapRemainToken().then(result => {
      if (!result) {
        setSwapState("FAIL");
        return;
      }
      if (result.type === REPOSITION_CONFIRMATION_PENDING) {
        showConfirmationPending(result);
        setSwapState("CONFIRMATION_PENDING");
        return;
      }
      if (result.code === 4000) {
        setSwapState("REJECTED");
        return;
      }

      if (result.code !== 0 || result.data === null) {
        setSwapState("INSUFFICIENT_LIQUIDITY");
        return;
      }

      if (!result.data.resultToken || result.data.resultAmount == null) {
        setSwapState("CONFIRMED_NO_RECEIPT");
        return;
      }
      setSwapState("SUCCESS");
      setSwapResult({ token: result.data.resultToken, amount: result.data.resultAmount });
      callback();
    });
  };

  const processAddPosition = async () => {
    if (addPositionState !== "INIT") {
      return;
    }

    setAddPositionState("WAIT");

    if (!isSkipSwap && !swapResult) {
      setAddPositionState("FAIL");
      return;
    }

    reposition(swapResult?.token || null, swapResult?.amount || null).then(response => {
      if (!response) {
        setAddPositionState("FAIL");
        return;
      }
      if (response.type === REPOSITION_CONFIRMATION_PENDING) {
        showConfirmationPending(response);
        setAddPositionState("CONFIRMATION_PENDING");
        return;
      }

      if (response.code === 4000) {
        setAddPositionState("REJECTED");
        return;
      }

      if (response.code !== 0 || response.data === null) {
        setAddPositionState("FAIL");
        return;
      }

      setAddPositionState("SUCCESS");
    });
  };

  useEffect(() => {
    if (removePositionState === "INIT") {
      processRemovePosition(() => {
        if (isSkipSwap) {
          setAddPositionState("INIT");
        } else {
          setSwapState("INIT");
        }
      });
    }
  }, [removePositionState, isSkipSwap]);

  useEffect(() => {
    if (swapState === "INIT") {
      processSwap(() => {
        setAddPositionState("INIT");
      });
    }
  }, [swapState]);

  useEffect(() => {
    if (addPositionState === "INIT") {
      processAddPosition();
    }
  }, [addPositionState]);

  useEffect(() => {
    setRemovePositionState("INIT");
  }, []);

  return (
    <RepositionBroadcastProgressWrapper>
      <div className="row">
        <div className="progress-info">
          <IconRemovePositionCircle active={isActive(removePositionState)} />
          <span className={makeActiveClassName("progress-title", isActive(removePositionState))}>
            {t("Reposition:repos.step.removePosi")}
          </span>
        </div>
        <RepositionBroadcastProgressState
          state={removePositionState}
          retry={() => setRemovePositionState("INIT")}
          exit={closeModal}
        />
      </div>

      <div className="divider" />

      {!isSkipSwap && (
        <React.Fragment>
          <div className="row">
            <div className="progress-info">
              <IconSwapCircle active={isActive(swapState)} />
              <span className={makeActiveClassName("progress-title", isActive(swapState))}>
                {t("Reposition:repos.step.swap", {
                  symbolA: swapAtoB ? tokenA.symbol : tokenB.symbol,
                  symbolB: swapAtoB ? tokenB.symbol : tokenA.symbol,
                })}
              </span>
            </div>
            <RepositionBroadcastProgressState state={swapState} retry={() => setSwapState("INIT")} exit={closeModal} />
          </div>
          <div className="divider" />
        </React.Fragment>
      )}

      <div className="row">
        <div className="progress-info">
          <IconAddPositionCircle active={isActive(addPositionState)} />
          <span className={makeActiveClassName("progress-title", isActive(addPositionState))}>
            {t("Reposition:repos.step.addPosi")}
          </span>
        </div>
        <RepositionBroadcastProgressState
          state={addPositionState}
          retry={() => setAddPositionState("INIT")}
          exit={closeModal}
        />
      </div>

      {[removePositionState, swapState, addPositionState].includes("WAIT") && (
        <OpenAdenaMobileButton method="sign-and-broadcast" className="open-wallet" />
      )}
    </RepositionBroadcastProgressWrapper>
  );
};

export default RepositionBroadcastProgress;
