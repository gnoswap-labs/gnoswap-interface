import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { IncentivizePoolCardInfoWithPriceGrade } from "@models/pool/info/pool-card-info";

import IncentivizedPoolCardList, { IncentivizedPoolCardListProps } from "./IncentivizedPoolCardList";
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

jest.mock("./incentivized-pool-card/IncentivizedPoolCard", () => ({
  __esModule: true,
  default: ({ pool }: { pool: IncentivizePoolCardInfoWithPriceGrade }) => <div data-testid="pool-card">{pool.poolId}</div>,
}));

const pool = {} as IncentivizePoolCardInfoWithPriceGrade;

const renderList = (width: number, poolCount = 1) => {
  const props: IncentivizedPoolCardListProps = {
    incentivizedPools: Array.from({ length: poolCount }, () => pool),
    totalCount: poolCount,
    totalPage: Math.ceil(poolCount / 8),
    onPageChange: jest.fn(),
    isPoolFetched: true,
    currentIndex: 1,
    routeItem: jest.fn(),
    page: 1,
    themeKey: "dark",
    divRef: React.createRef<HTMLDivElement>(),
    onScroll: jest.fn(),
    showPagination: width <= 920,
    isLoading: false,
  };

  render(
    <GnoswapThemeProvider>
      <IncentivizedPoolCardList {...props} />
    </GnoswapThemeProvider>,
  );
  return props.divRef.current;
};

describe("IncentivizedPoolCardList", () => {
  it.each([390, 920, 921, 1440])("renders only the actual pool at %ipx", width => {
    const track = renderList(width);
    expect(track?.children).toHaveLength(1);
  });

  it("does not fill the last desktop row when there are five pools", () => {
    const track = renderList(1440, 5);
    expect(track?.children).toHaveLength(5);
  });

  it("lets the user reach pools beyond the first page on desktop and mobile", () => {
    const List = ({ width }: { width: number }) => {
      const [page, setPage] = React.useState(1);
      const pagePool = { poolId: page === 1 ? "first pool" : "later pool" } as IncentivizePoolCardInfoWithPriceGrade;
      return (
        <GnoswapThemeProvider>
          <IncentivizedPoolCardList
            incentivizedPools={[pagePool]}
            totalCount={9}
            totalPage={2}
            onPageChange={setPage}
            isPoolFetched
            currentIndex={page === 1 ? 1 : 9}
            routeItem={jest.fn()}
            page={page}
            themeKey="dark"
            divRef={React.createRef<HTMLDivElement>()}
            onScroll={jest.fn()}
            showPagination={width <= 920}
            isLoading={false}
          />
        </GnoswapThemeProvider>
      );
    };

    const { unmount } = render(<List width={1440} />);
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(screen.getByText("later pool")).toBeInTheDocument();
    unmount();

    render(<List width={390} />);
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(screen.getByText("later pool")).toBeInTheDocument();
    expect(screen.getByText("9", { selector: ".current-page" })).toBeInTheDocument();
  });

  it("offers retry if incentivized pools fail to load", () => {
    const onRetry = jest.fn();
    render(
      <GnoswapThemeProvider>
        <IncentivizedPoolCardList
          incentivizedPools={[]}
          totalCount={0}
          totalPage={0}
          onPageChange={jest.fn()}
          isPoolFetched
          currentIndex={1}
          routeItem={jest.fn()}
          page={1}
          themeKey="dark"
          divRef={React.createRef<HTMLDivElement>()}
          onScroll={jest.fn()}
          showPagination={false}
          isLoading={false}
          isError
          onRetry={onRetry}
        />
      </GnoswapThemeProvider>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Error:issues");
    fireEvent.click(screen.getByRole("button", { name: "Pool:chart.retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
