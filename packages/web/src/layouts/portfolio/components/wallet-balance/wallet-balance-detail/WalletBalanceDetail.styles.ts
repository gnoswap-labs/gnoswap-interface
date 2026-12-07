import styled from "@emotion/styled";
import { fonts } from "@constants/font.constant";

import { media } from "@styles/media";
import mixins from "@styles/mixins";

export const WalletBalanceDetailWrapper = styled.div`
  ${mixins.flexbox("row", "flex-start", "flex-start")};
  width: 100%;
  border-radius: 8px;
  background-color: ${({ theme }) => theme.color.background03};
  border: 1px solid ${({ theme }) => theme.color.border02};
  @media (max-width: 968px) {
    flex-direction: column;
  }
  .loading-button {
    width: 20px;
    height: 20px;
    background: conic-gradient(from 0deg at 50% 50.63%, #ffffff 0deg, #233dbd 360deg);
    &::before {
      width: 14.8px;
      height: 14.8px;
      background-color: ${({ theme }) => theme.color.background17};
    }
  }
  .claim-limit-icon {
    display: inline-flex;
  }
  .claimable-rewards {
    .value {
      max-width: 180px;
      @media (max-width: 968px) {
        max-width: max-content;
      }
    }
  }

  ${media.mobile} {
    flex-direction: column;
  }
`;

export const StakedBalanceBreakdown = styled.div`
  ${fonts.body12}
  width: min(300px, calc(100vw - 42px));
  display: flex;
  flex-direction: column;
  gap: 8px;
  color: ${({ theme }) => theme.color.text01};
  &:not(:last-child) {
    margin-bottom: 8px;
  }
  ${media.mobile} {
    gap: 4px;
    ${fonts.p2}
  }
  .list {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    width: 100%;
    padding: 4px 0;
    .coin-info {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
      .token-logo {
        width: 20px;
        height: 20px;
      }
    }
  }
  .title {
    color: ${({ theme }) => theme.color.text04};
  }
  .content {
    color: ${({ theme }) => theme.color.text02};
  }
  .divider {
    width: 100%;
    border-top: 1px solid ${({ theme }) => theme.color.border01};
  }
`;
