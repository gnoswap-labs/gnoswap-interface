import React from "react";
import type { Meta, StoryObj } from "@storybook/nextjs";
import { css, Theme } from "@emotion/react";

import MobileTokenInfo from "./MobileTokenInfo";
import { createDummyTokenList } from "@components/home/token-list/token-list.mock";

const meta = {
  title: "home/TokenList/MobileTokenInfo",
  component: MobileTokenInfo,
  tags: ["autodocs"],
} satisfies Meta<typeof MobileTokenInfo>;

export default meta;
type Story = StoryObj<typeof MobileTokenInfo>;

export const Default: Story = {
  render: (args: React.ComponentProps<typeof MobileTokenInfo>) => (
    <div css={wrapper}>
      <MobileTokenInfo {...args} item={createDummyTokenList()[0]} />
    </div>
  ),
  args: {},
};

const wrapper = (theme: Theme) => css`
  color: ${theme.color.text02};
`;
