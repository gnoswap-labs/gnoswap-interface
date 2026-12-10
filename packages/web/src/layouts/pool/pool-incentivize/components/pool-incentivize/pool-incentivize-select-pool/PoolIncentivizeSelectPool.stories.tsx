import type { Meta, StoryObj } from "@storybook/nextjs";
import { useCallback, useEffect, useState } from "react";

import { PoolSelectItemInfo } from "@models/pool/info/pool-select-item-info";
import { PoolMapper } from "@models/pool/mapper/pool-mapper";
import { PoolRepositoryMock } from "@repositories/pool";

import PoolIncentivizeSelectPool from "./PoolIncentivizeSelectPool";

const poolRepository = new PoolRepositoryMock();
const initialPage = await poolRepository.getPoolPage({ page: 1, limit: 10 });
const pools = initialPage.items.map(PoolMapper.toPoolSelectItemInfo);

const meta = {
  title: "incentivize/PoolIncentivizeSelectPool",
  component: PoolIncentivizeSelectPool,
  tags: ["autodocs"],
} satisfies Meta<typeof PoolIncentivizeSelectPool>;

export default meta;
type Story = StoryObj<typeof PoolIncentivizeSelectPool>;

export const Default: Story = {
  args: {
    pools,
  },
  render: (args: React.ComponentProps<typeof PoolIncentivizeSelectPool>) => {
    const [selectedPool, setSelectedPool] = useState<PoolSelectItemInfo | null>(null);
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

    const select = useCallback(
      (poolId: string) => {
        const pool = result.items.find(p => p.id === poolId);
        if (pool) setSelectedPool(PoolMapper.toPoolSelectItemInfo(pool));
      },
      [result.items],
    );

    return (
      <PoolIncentivizeSelectPool
        {...args}
        pools={result.items.map(PoolMapper.toPoolSelectItemInfo)}
        selectedPool={selectedPool}
        select={select}
        pagination={{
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
      />
    );
  },
};
