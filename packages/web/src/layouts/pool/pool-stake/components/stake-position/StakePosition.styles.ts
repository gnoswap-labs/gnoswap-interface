import { fonts } from "@constants/font.constant";
import { css, type Theme } from "@emotion/react";
import mixins from "@styles/mixins";
import iconChecked from "@components/common/icons/svg/icon-checked.svg";
import iconCheckboxBlank from "@components/common/icons/svg/icon-checkbox-blank.svg";
import iconCheckboxUnsure from "@components/common/icons/svg/icon-checkbox-unsure.svg";
import { media } from "@styles/media";

export const wrapper = (theme: Theme) => css`
  ${mixins.flexbox("column", "flex-start", "flex-start")};
  gap: 16px;
  width: 500px;
  height: 100%;
  color: ${theme.color.text02};
  background-color: ${theme.color.background06};
  border-radius: 8px;
  border: 1px solid ${theme.color.border02};
  box-shadow: ${theme.color.shadow01};
  padding: 23px;
  .pagination {
    align-self: center;
    max-width: 100%;
  }
  .title-wrapper {
    ${mixins.flexbox("row", "flex-end", "space-between")};
    width: 100%;
    gap: 12px;
  }
  .title {
    ${fonts.h6};
  }
  .button-stake-position {
    height: 57px;
    span {
      font-size: 18px;
    }
    ${media.mobile} {
      height: 41px;
      span {
        font-size: 16px;
      }
    }
  }
  ${media.tabletMiddle} {
    max-width: 500px;
    width: 100%;
    padding: 15px;
    gap: 12px;
    margin: auto;
  }
`;

export const sectionBoxStyle = (theme: Theme) => css`
  ${mixins.flexbox("column", "flex-start", "center")};
  width: 100%;
  background-color: ${theme.color.backgroundOpacity};
  border-radius: 8px;
  border: 1px solid ${theme.color.border02};
  padding: 15px;
  gap: 16px;
  .section-title {
    color: ${theme.color.text05};
    ${fonts.body12}
  }
`;

export const inputStyle = (theme: Theme) => css`
  .select-all-label {
    gap: 8px;
  }
  input[type="checkbox"] {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  input[type="checkbox"] + label {
    ${mixins.flexbox("row", "center", "center")};
    &:before {
      ${mixins.flexbox("row", "center", "center")};
      cursor: pointer;
      content: "";
      width: 24px;
      height: 24px;
      mask-repeat: no-repeat;
      mask-position: center center;
      mask-size: contain;
      background-color: ${theme.color.text04};
      mask-image: url(${iconCheckboxBlank});
    }
  }
  input[type="checkbox"]:focus-visible + label {
    outline: 2px solid ${theme.color.background04};
    outline-offset: 2px;
    border-radius: 4px;
  }
  input[type="checkbox"]:checked + label:before {
    background-color: ${theme.color.background04};
    mask-image: url(${iconChecked});
  }
  input[type="checkbox"]:disabled + label:before {
    background-color: ${theme.color.text04};
    mask-image: url(${iconCheckboxUnsure});
    cursor: default;
  }
`;
