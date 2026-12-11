import { fonts } from "@constants/font.constant";
import styled from "@emotion/styled";
import { media } from "@styles/media";
import mixins from "@styles/mixins";

export const UnavailableWrapper = styled.div`
  ${mixins.flexbox("column", "center", "center")}
  gap: 8px;
  width: 100%;
  padding: 16px;
  background-color: ${({ theme }) => (theme.themeKey === "dark" ? theme.color.background09 : "")};
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.color.border02};
  .unavailable-icon {
    width: 44px;
    height: 44px;
    * {
      fill: ${({ theme }) => theme.color.text04};
    }
  }
  .unavailable-text {
    color: ${({ theme }) => theme.color.text04};
    text-align: center;
    line-height: 20.8px;
    ${media.mobile} {
      font-size: 14px;
    }
  }
  .retry-button {
    ${fonts.body10};
    padding: 4px 8px;
    text-decoration: underline;
    color: ${({ theme }) => theme.color.text02};
    &:focus-visible {
      outline: 2px solid ${({ theme }) => theme.color.text02};
    }
  }
`;
