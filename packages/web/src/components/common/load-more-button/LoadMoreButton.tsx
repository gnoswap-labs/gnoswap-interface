import IconStrokeArrowDown from "@components/common/icons/IconStrokeArrowDown";
import IconStrokeArrowUp from "@components/common/icons/IconStrokeArrowUp";
import { useTranslation } from "react-i18next";
import { ValuesType } from "utility-types";
import { wrapper } from "./LoadMoreButton.styles";

interface LoadMoreProps {
  show: boolean;
  onClick: () => void;
  text?: TEXT_TYPE;
  disabled?: boolean;
  label?: string;
}

export const TEXT_TYPE = {
  LOAD: ["Earn:viewmore", "Earn:viewless"],
  SHOW: ["Earn:viewmore", "Earn:viewless"],
} as const;

export type TEXT_TYPE = ValuesType<typeof TEXT_TYPE>;

const LoadMoreButton: React.FC<LoadMoreProps> = ({ show, onClick, text = TEXT_TYPE.LOAD, disabled, label }) => {
  const { t } = useTranslation();

  return (
    <button type="button" onClick={onClick} css={wrapper} disabled={disabled} aria-busy={disabled || undefined}>
      <span>{label ?? t(show ? text[0] : text[1])}</span>
      {show ? <IconStrokeArrowDown className="icon-load" /> : <IconStrokeArrowUp className="icon-load" />}
    </button>
  );
};

export default LoadMoreButton;
