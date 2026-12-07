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
  }
  &.claiming {
    width: min(400px, calc(100vw - 42px));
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
  .row-end {
    ${mixins.flexbox("row", "center", "flex-end")};
    gap: 8px;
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
  .detail {
    ${mixins.flexbox("column", "flex-start", "flex-start")};
    gap: 2px;
    width: 100%;
    padding: 0 0 4px 28px;
    ${fonts.p4};
    color: ${({ theme }) => theme.color.text04};
  }
  .targets {
    ${mixins.flexbox("column", "flex-start", "flex-start")};
    gap: 4px;
    padding: 0 0 4px 28px;
    &[hidden] {
      display: none;
    }
  }
  .target {
    ${mixins.flexbox("row", "center", "space-between")};
    gap: 12px;
    width: 100%;
    min-height: 28px;
    .target-info {
      ${mixins.flexbox("column", "flex-start", "flex-start")};
      gap: 2px;
      min-width: 0;
      ${fonts.p2};
    }
    .related {
      ${fonts.p4};
      color: ${({ theme }) => theme.color.text04};
    }
  }
  .item-limit {
    ${mixins.flexbox("row", "center", "flex-start")};
    gap: 4px;
    ${fonts.p4};
    color: ${({ theme }) => theme.color.goldenrod};
  }
  .select-toggle {
    ${mixins.flexbox("row", "center", "center")};
    gap: 2px;
    min-height: 28px;
    padding: 4px 6px 4px 10px;
    border: 1px solid ${({ theme }) => theme.color.border02};
    border-radius: 8px;
    background: transparent;
    color: ${({ theme }) => theme.color.text02};
    ${fonts.p3};
    cursor: pointer;
    svg {
      transition: transform 0.2s ease;
    }
    &[aria-expanded="true"] svg {
      transform: rotate(180deg);
    }
    &:hover {
      background-color: ${({ theme }) => theme.color.hover02};
    }
  }
  .claim-button {
    min-width: 56px;
    min-height: 28px;
    ${media.mobile} {
      min-height: 32px;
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
