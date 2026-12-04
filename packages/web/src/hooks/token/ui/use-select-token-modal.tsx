import SelectTokenContainer from "@containers/select-token-container/SelectTokenContainer";
import { TokenModel } from "@models/token/token-model";
import { CommonState } from "@states/index";
import { useAtom } from "jotai";
import { useCallback } from "react";

export interface SelectTokenModalProps {
  changeToken?: (token: TokenModel) => void;
  callback?: (value: boolean) => void;
  additionalTokens?: TokenModel[];
  excludeXGns?: boolean;
}
export interface SelectTokenModalModel {
  openModal: () => void;
}

export const useSelectTokenModal = ({
  changeToken,
  callback,
  additionalTokens,
  excludeXGns,
}: SelectTokenModalProps): SelectTokenModalModel => {
  const [, setOpenedModal] = useAtom(CommonState.openedModal);
  const [, setModalContent] = useAtom(CommonState.modalContent);

  const openModal = useCallback(() => {
    setOpenedModal(true);
    setModalContent(
      <SelectTokenContainer changeToken={changeToken} callback={callback} additionalTokens={additionalTokens} excludeXGns={excludeXGns} />,
    );
  }, [additionalTokens, callback, changeToken, excludeXGns, setModalContent, setOpenedModal]);

  return {
    openModal,
  };
};
