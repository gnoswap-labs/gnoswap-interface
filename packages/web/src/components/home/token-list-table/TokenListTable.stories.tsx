import type { Meta, StoryObj } from "@storybook/nextjs";
import { fn } from "@storybook/test";
import { DEVICE_TYPE } from "@styles/media";

import TokenListTable from "./TokenListTable";
import { createDummyTokenList } from "@components/home/token-list/token-list.mock";

const meta = {
  title: "home/TokenList/TokenListTable",
  component: TokenListTable,
  tags: ["autodocs"],
  args: {
    sort: fn(),
    breakpoint: DEVICE_TYPE.WEB,
  },
} satisfies Meta<typeof TokenListTable>;

export default meta;
type Story = StoryObj<typeof TokenListTable>;

export const Default: Story = {
  args: {
    tokens: createDummyTokenList(),
    isFetched: true,
  },
};

export const Skeleton: Story = {
  args: {
    tokens: [],
    isFetched: false,
  },
};

export const NotFound: Story = {
  args: {
    tokens: [],
    isFetched: true,
  },
};
