import type { Meta, StoryObj } from "@storybook/nextjs";
import { useCallback, useEffect, useState } from "react";

import { PoolModel } from "@models/pool/pool-model";
import { TokenBalanceInfo } from "@models/token/token-balance-info";
import { PoolRepositoryMock } from "@repositories/pool";
import { DistributionPeriodDate } from "@states/earn";

import PoolIncentivize from "./PoolIncentivize";

const poolRepository = new PoolRepositoryMock();

const tokenA = {
  path: "0",
  name: "HEXss",
  symbol: "HEX",
  displaySymbol: "HEX",
  logoURI:
    "https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39/logo.png",
  balance: "1,234",
};

const tokenB = {
  path: "1",
  name: "USDCoin",
  symbol: "USDC",
  displaySymbol: "USDC",
  logoURI:
    "https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39/logo.png",
  balance: "1,234",
};

const tokens = [tokenA, tokenB];

const initialPage = await poolRepository.getPoolPage({ page: 1, limit: 10 });

const details = await poolRepository.getPoolDetailByPoolPath();

const periods = [90, 120, 210];

const meta = {
  title: "incentivize/PoolIncentivize",
  component: PoolIncentivize,
  tags: ["autodocs"],
} satisfies Meta<typeof PoolIncentivize>;

export default meta;
type Story = StoryObj<typeof PoolIncentivize>;

export const Default: Story = {
  args: {
    details,
  },
  render: (args: React.ComponentProps<typeof PoolIncentivize>) => {
    const [startDate, setStartDate] = useState<DistributionPeriodDate>();
    const [period, setPeriod] = useState<number>(90);
    const [token, setToken] = useState<TokenBalanceInfo | null>(tokenA);
    const [pool, setPool] = useState<PoolModel | null>(null);
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState("");
    const [open, setOpen] = useState(false);
    const [result, setResult] = useState(initialPage);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
      if (!open) return;
      let current = true;
      setLoading(true);
      void poolRepository.getPoolPage({ page, limit: 10, search }).then(data => {
        if (current) {
          setResult(data);
          setLoading(false);
        }
      });
      return () => {
        current = false;
      };
    }, [open, page, search]);

    const selectPool = useCallback(
      (poolId: string) => {
        const selected = result.items.find(item => item.id === poolId);
        if (selected) setPool(selected);
      },
      [result.items],
    );

    const selectToken = useCallback((path: string) => {
      const token = tokens.find(token => token.path === path);
      if (token) {
        setToken(token);
      }
    }, []);

    return (
      <PoolIncentivize
        {...args}
        startDate={startDate}
        period={period}
        periods={periods}
        setPeriod={setPeriod}
        setStartDate={setStartDate}
        token={token}
        tokens={tokens}
        selectToken={selectToken}
        pools={result.items}
        poolPagination={{
          page,
          pageSize: 10,
          totalCount: result.totalCount,
          search,
          isLoading: loading,
          onSearchChange: value => {
            setSearch(value);
            setPage(1);
          },
          onPageChange: setPage,
          onOpenChange: setOpen,
        }}
        selectedPool={pool}
        selectPool={selectPool}
      />
    );
  },
};
