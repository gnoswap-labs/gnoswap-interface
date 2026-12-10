import styled from "@emotion/styled";

export const InlineActionBadge = styled.span`
  box-sizing: content-box;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 14px;
  padding: 1px 6px;
  border-radius: 36px;
  background: rgba(0, 89, 255, 0.2);
  color: #007aff;
  font-size: 11px;
  font-weight: 500;

  button:hover & {
    background: ${({ theme }) => (theme.themeKey === "dark" ? "rgba(0, 89, 255, 0.1)" : "rgba(0, 89, 255, 0.3)")};
  }
`;
