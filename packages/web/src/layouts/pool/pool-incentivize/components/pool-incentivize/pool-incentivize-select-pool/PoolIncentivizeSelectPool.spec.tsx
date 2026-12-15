import { fireEvent, render, screen } from "@testing-library/react";
import React, { useState } from "react";

import { PoolSelectItemInfo } from "@models/pool/info/pool-select-item-info";
import { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import PoolIncentivizeSelectPool from "./PoolIncentivizeSelectPool";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const token = (symbol: string): TokenModel => ({
  type: "GRC20",
  chainId: "",
  createdAt: "",
  name: symbol,
  path: symbol,
  decimals: 6,
  symbol,
  displaySymbol: symbol,
  logoURI: "",
  priceID: symbol,
});

const pools: PoolSelectItemInfo[] = Array.from({ length: 11 }, (_, index) => ({
  poolId: `pool-${index + 1}`,
  tokenA: token(`TOKEN${index + 1}`),
  tokenB: token("GNS"),
  feeRate: "0.3%",
  fee: "3000",
  liquidityAmount: "1",
}));

const Selector = ({ onSelect }: { onSelect: (id: string) => void }) => {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const matching = pools.filter(pool => pool.tokenA.symbol.toLowerCase().includes(search.toLowerCase()));
  return (
    <PoolIncentivizeSelectPool
      selectedPool={null}
      pools={matching.slice((page - 1) * 10, page * 10)}
      select={onSelect}
      pagination={{
        page,
        pageSize: 10,
        totalCount: matching.length,
        search,
        isLoading: false,
        onSearchChange: value => {
          setSearch(value);
          setPage(1);
        },
        onPageChange: setPage,
        onOpenChange: () => {},
      }}
    />
  );
};

describe("PoolIncentivizeSelectPool", () => {
  it("keeps pagination compact and allows navigating a large result set", () => {
    const onPageChange = jest.fn();
    render(
      <GnoswapThemeProvider>
        <PoolIncentivizeSelectPool
          selectedPool={null}
          pools={[]}
          select={jest.fn()}
          pagination={{
            page: 5, pageSize: 10, totalCount: 100, search: "", isLoading: false,
            onSearchChange: jest.fn(), onPageChange, onOpenChange: jest.fn(),
          }}
        />
      </GnoswapThemeProvider>,
    );
    fireEvent.click(screen.getByText("common:select"));
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(7);
    fireEvent.click(buttons[buttons.length - 1]);
    expect(onPageChange).toHaveBeenCalledWith(6);
  });

  it("reaches and selects a pool on a later page", () => {
    const onSelect = jest.fn();
    render(<GnoswapThemeProvider><Selector onSelect={onSelect} /></GnoswapThemeProvider>);

    fireEvent.click(screen.getByText("common:select"));
    expect(screen.queryByText("TOKEN11/GNS")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    fireEvent.click(screen.getByText("TOKEN11/GNS"));
    expect(onSelect).toHaveBeenCalledWith("pool-11");
  });

  it("searches beyond the first page and returns to page one", () => {
    const onSelect = jest.fn();
    render(<GnoswapThemeProvider><Selector onSelect={onSelect} /></GnoswapThemeProvider>);

    fireEvent.click(screen.getByText("common:select"));
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    fireEvent.change(screen.getByPlaceholderText("IncentivizePool:incentiPool.form.pool.searchPlaceHolder"), {
      target: { value: "TOKEN1" },
    });
    expect(screen.getByText("TOKEN1/GNS")).toBeInTheDocument();
    fireEvent.click(screen.getByText("TOKEN11/GNS"));
    expect(onSelect).toHaveBeenCalledWith("pool-11");
  });
});
