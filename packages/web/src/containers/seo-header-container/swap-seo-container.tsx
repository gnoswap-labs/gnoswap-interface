import { TranslationKey } from "@constants/common.constant";
import { BaseSEOContainer } from "./base-seo-container";

interface SwapSEOContainerProps {
  customTitle?: TranslationKey;
}

export const SwapSEOContainer = ({ customTitle }: SwapSEOContainerProps) => {
  return <BaseSEOContainer path="/swap" customTitle={customTitle} />;
};
