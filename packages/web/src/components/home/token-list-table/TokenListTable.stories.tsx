import type { Meta, StoryObj } from "@storybook/nextjs";

import TokenListTable from "./TokenListTable";
import { createDummyTokenList } from "@containers/token-list-container/TokenListContainer";

const meta = {
  title: "home/TokenList/TokenListTable",
  component: TokenListTable,
  tags: ["autodocs"],
} satisfies Meta<typeof TokenListTable>;

export default meta;
type Story = StoryObj<typeof TokenListTable>;

export const Default: Story = {
  args: {
    tokens: createDummyTokenList(),
    isFetched: true,
    error: null,
    onRetry: () => undefined,
  },
};

export const Skeleton: Story = {
  args: {
    tokens: [],
    isFetched: false,
    error: null,
    onRetry: () => undefined,
  },
};

export const NotFound: Story = {
  args: {
    tokens: [],
    isFetched: true,
    error: null,
    onRetry: () => undefined,
  },
};
