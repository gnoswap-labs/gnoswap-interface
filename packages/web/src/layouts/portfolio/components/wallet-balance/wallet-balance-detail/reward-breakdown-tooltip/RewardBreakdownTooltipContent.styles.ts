import styled from "@emotion/styled";

import { fonts } from "@constants/font.constant";
import { media } from "@styles/media";
import mixins from "@styles/mixins";

export const RewardBreakdownWrapper = styled.div`
  ${mixins.flexbox("column", "flex-start", "flex-start")};
  gap: 8px;
  width: min(300px, calc(100vw - 42px));
  ${fonts.body12};
  color: ${({ theme }) => theme.color.text02};
  ${media.mobile} {
    gap: 4px;
    ${fonts.p2};
  }
  &.scrollable {
    max-height: min(65vh, 480px);
    overflow-y: auto;
    overscroll-behavior: contain;
    ${media.mobile} {
      max-height: min(50vh, 360px);
    }
    & > * {
      flex-shrink: 0;
    }
    &:focus-visible {
      outline: 2px solid ${({ theme }) => theme.color.text07};
      outline-offset: 2px;
    }
  }
  &.claiming {
    width: min(400px, calc(100vw - 42px));
    /* Every section keeps one height, whether or not it has a Claim button. */
    .section-heading {
      min-height: 32px;
      padding: 0;
    }
  }
  .limit-notice {
    ${mixins.flexbox("row", "flex-start", "flex-start")};
    gap: 8px;
    width: 100%;
    color: ${({ theme }) => theme.color.text02};
    svg {
      flex-shrink: 0;
    }
  }
  .section {
    width: 100%;
  }
  .rows,
  .targets {
    width: 100%;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .list {
    ${mixins.flexbox("row", "center", "space-between")};
    gap: 12px;
    width: 100%;
    min-height: 28px;
    padding: 4px 0;
  }
  .section-values {
    ${mixins.flexbox("row", "center", "flex-end")};
    gap: 8px;
    flex-shrink: 0;
    .subtotal {
      font-variant-numeric: tabular-nums;
      text-align: right;
    }
  }
  &.claiming .section-heading > .title {
    color: ${({ theme }) => theme.color.text02};
  }
  .coin-info {
    ${mixins.flexbox("row", "center", "flex-start")};
    gap: 8px;
    min-width: 0;
    .token-logo {
      width: 20px;
      height: 20px;
    }
  }
  .symbol {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .subtotal,
  .amount {
    flex-shrink: 0;
  }
  .title {
    color: ${({ theme }) => theme.color.text04};
  }
  .content {
    color: ${({ theme }) => theme.color.text02};
  }
  .mark {
    color: ${({ theme }) => theme.color.text04};
  }
  .section-limit {
    ${mixins.flexbox("column", "flex-start", "flex-start")};
    gap: 4px;
    width: 100%;
    padding: 4px 0;
  }
  .targets {
    ${mixins.flexbox("column", "flex-start", "flex-start")};
    gap: 4px;
    padding-left: 28px;
  }
  .by-position {
    background: ${({ theme }) => theme.color.background20};
    border-radius: 8px;
    margin: 8px 0 4px;
    padding: 10px 12px;
    .position-list-heading {
      ${mixins.flexbox("row", "center", "space-between")};
      flex-wrap: wrap;
      gap: 4px 12px;
      width: 100%;
    }
    .targets {
      padding-left: 0;
      gap: 0;
    }
    .target {
      padding: 6px 0;
      & + .target {
        border-top: 1px solid ${({ theme }) => theme.color.border01};
      }
    }
    .target-info {
      flex-direction: row;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 2px 8px;
    }
    .position-tokens {
      color: ${({ theme }) => theme.color.text03};
      ${fonts.p3};
    }
  }
  .target {
    ${mixins.flexbox("row", "center", "space-between")};
    gap: 12px;
    width: 100%;
    min-height: 28px;
  }
  .target-info {
    ${mixins.flexbox("column", "flex-start", "flex-start")};
    gap: 2px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .item-limit {
    ${mixins.flexbox("row", "center", "flex-start")};
    gap: 4px;
    ${fonts.p4};
    color: ${({ theme }) => theme.color.goldenrod};
  }
  .claim-button {
    flex-shrink: 0;
    min-height: 24px;
    ${fonts.p3};
    font-weight: 600;
    .claim-badge {
      height: 18px;
      padding: 1px 8px;
      font-size: 12px;
    }
    &:disabled {
      opacity: 0.6;
    }
    &:focus-visible {
      outline: 2px solid ${({ theme }) => theme.color.text07};
      outline-offset: 2px;
    }
  }
  .claim-loading {
    width: 14px;
    height: 14px;
    background: conic-gradient(from 0deg at 50% 50.63%, #ffffff 0deg, #233dbd 360deg);
    &::before {
      width: 10px;
      height: 10px;
      background-color: ${({ theme }) => theme.color.background17};
    }
  }
  .divider {
    width: 100%;
    border-top: 1px solid ${({ theme }) => theme.color.border01};
  }
  .note {
    ${fonts.p4};
    color: ${({ theme }) => theme.color.text04};
  }
`;

export const VisuallyHidden = styled.span`
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
`;
