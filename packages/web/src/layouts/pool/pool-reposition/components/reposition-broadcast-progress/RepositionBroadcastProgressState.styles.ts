import { fonts } from "@constants/font.constant";
import { keyframes } from "@emotion/css";
import styled from "@emotion/styled";
import { media } from "@styles/media";
import mixins from "@styles/mixins";

const Rotate = keyframes`
from { 
    -webkit-transform: rotate(0deg); 
} to { 
    -webkit-transform: rotate(360deg); 
}
`;

export const RepositionBroadcastProgressStateWrapper = styled.div`
  ${mixins.flexbox("row", "center", "flex-end")};
  width: fit-content;
  min-width: 0;
  margin-left: 8px;
  gap: 8px;

  .description {
    min-width: 0;
    overflow-wrap: anywhere;
    color: ${({ theme }) => theme.color.text04};
    ${fonts.body13};

    button {
      background: none;
      border: 0;
      padding: 0;
      color: inherit;
      font: inherit;
      cursor: pointer;
      text-decoration: underline;
    }
  }

  .icon-state {
    ${mixins.flexbox("column", "center", "center")};
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    align-self: center;

    &.rotate {
      animation: ${Rotate} 1s ease-out infinite;
    }
  }

  ${media.mobile} {
    .description {
      ${fonts.p2};
    }
  }
`;
