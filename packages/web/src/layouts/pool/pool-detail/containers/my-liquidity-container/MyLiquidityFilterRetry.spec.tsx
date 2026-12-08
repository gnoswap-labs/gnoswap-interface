import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "jotai";
import type { PropsWithChildren } from "react";

import { NetworkClient } from "@common/clients/network-client";
import { GNOT_TOKEN, WUGNOT_TOKEN } from "@common/values/token-constant";
import { initialPool } from "@models/pool/pool-model";
import type { DisplayPoolPositionModel } from "@models/position/pool-position-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { PositionRepositoryImpl } from "@repositories/position/position-repository-impl";
import type { PositionResponse } from "@repositories/position/response";
import MyLiquidityContainer from "./MyLiquidityContainer";

let failClosed = true;
let client: QueryClient;
let repository: PositionRepositoryImpl;
const rows: PositionResponse[] = Array.from({ length: 23 }, (_, index) => ({
  lpTokenId: String(index + 1), poolPath: "pool", owner: "caller", staked: false, tickLower: "0", tickUpper: "1", liquidity: "100",
  tokenABalance: "1000000", tokenBBalance: "2000000", usdValue: "3", unclaimedFeeAAmount: "0", unclaimedFeeBAmount: "0",
  closed: index === 22, totalClaimedUsd: "0", unclaimedFeeAUsd: "0", unclaimedFeeBUsd: "0", tokenUri: "", rewards: [],
}));
const get = jest.fn(async ({ url }: { url: string }) => {
  const request = new URL(url, "https://example.test");
  const withClosed = request.searchParams.get("withClosed") === "true";
  const page = Number(request.searchParams.get("page"));
  if (withClosed && failClosed) throw new Error("closed positions unavailable");
  const filtered = rows.filter(row => withClosed || !row.closed);
  return { data: { data: { positions: filtered.slice((page - 1) * 20, page * 20), totalCount: filtered.length } } };
});

jest.mock("@hooks/wallet/data/use-wallet", () => ({ useWallet: () => ({ connected: true, account: { address: "caller" }, currentChainId: "chain", isSwitchNetwork: false }) }));
jest.mock("@hooks/common/use-gnoswap-context", () => ({ useGnoswapContext: () => ({ positionRepository: repository }) }));
jest.mock("@hooks/common/use-custom-router", () => ({ __esModule: true, default: () => ({ getPoolPath: () => "pool", getAddress: () => null, asPath: "/earn/pool", movePageWithPoolPath: jest.fn() }) }));
jest.mock("@hooks/common/use-loading", () => ({ useLoading: () => ({ isLoading: false }) }));
jest.mock("@hooks/pool/data/use-pool-data", () => ({ usePoolData: () => ({ pools: [{ ...initialPool, poolPath: "pool", tokenA: GNOT_TOKEN, tokenB: WUGNOT_TOKEN, fee: "3000" }], loading: false, isFetchedPools: true, isError: false }) }));
jest.mock("@hooks/pool/data/use-position", () => ({ ...jest.requireActual("@hooks/pool/data/use-position"), usePosition: () => ({ claim: jest.fn(), claimAll: jest.fn() }) }));
jest.mock("@hooks/common/use-window-size", () => ({ useWindowSize: () => ({ breakpoint: "web", handleBreakpoint: jest.fn() }) }));
jest.mock("@hooks/common/use-broadcast-handler", () => ({ useBroadcastHandler: () => ({ beginBroadcast: jest.fn() }) }));
jest.mock("@hooks/common/use-message", () => ({ useMessage: () => ({ getMessage: jest.fn() }) }));
jest.mock("@hooks/common/use-transaction-event-store", () => ({ useTransactionEventStore: () => ({ enqueueEvent: jest.fn() }) }));
jest.mock("@hooks/token/data/use-token-data", () => ({ useTokenData: () => ({ tokens: [], tokenPrices: {}, updateBalances: jest.fn() }) }));
jest.mock("@query/address", () => ({ useGetUsernameByAddress: () => ({ data: "" }) }));
jest.mock("@query/positions", () => ({ ...jest.requireActual("@query/positions"), useGetPositionRewards: () => ({ data: null }) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../components/my-liquidity/my-liquidity-header/MyLiquidityHeader", () => ({ __esModule: true, default: ({ showClosePositionButton, handleSetIsClosePosition }: { showClosePositionButton: boolean; handleSetIsClosePosition: () => void }) => showClosePositionButton ? <button onClick={handleSetIsClosePosition}>Closed filter</button> : null }));
jest.mock("../../components/my-liquidity/my-liquidity-content/MyLiquidityContent", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/my-liquidity/my-detailed-position-card/MyDetailedPositionCard", () => ({ __esModule: true, default: ({ position }: { position: DisplayPoolPositionModel }) => <article>Position {position.lpTokenId}</article> }));

function Providers({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}><Provider><GnoswapThemeProvider>{children}</GnoswapThemeProvider></Provider></QueryClientProvider>;
}

beforeEach(() => {
  failClosed = true;
  get.mockClear();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } }, logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() } });
  repository = new PositionRepositoryImpl({ get } as unknown as NetworkClient, null, null);
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); });

it("paginates open positions while offering a separate retry for the failed closed filter", async () => {
  render(<MyLiquidityContainer addressContext={{ urlAddress: "caller", connectAddress: "caller", isOwner: true }} isStakable />, { wrapper: Providers });
  const retry = await screen.findByRole("button", { name: "Pool:chart.retry: Pool:position.showClosed" });
  await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(20));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(22));
  expect(screen.getByRole("button", { name: "Pool:chart.retry: Pool:position.showClosed" })).toBeVisible();
  failClosed = false;
  fireEvent.click(retry);
  expect(await screen.findByRole("button", { name: "Closed filter" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Closed filter" }));
  await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(20));
  fireEvent.click(screen.getByRole("button", { name: "Earn:viewmore" }));
  await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(23));
});
