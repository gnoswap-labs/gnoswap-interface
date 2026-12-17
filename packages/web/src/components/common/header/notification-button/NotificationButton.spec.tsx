import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";

import { NotificationType } from "@common/values";
import { TransactionGroupsType } from "@models/notification";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { notificationsQueryKey } from "@query/common/use-get-notifications";
import { emptyToken } from "@repositories/activity/responses/activity-responses";
import { DexEvent } from "@repositories/common";
import { DEVICE_TYPE } from "@styles/media";
import { createDeferred } from "@test/deferred";

import NotificationButton from "./NotificationButton";

const mockGetGroupedNotification = jest.fn();
const mockClearNotification = jest.fn();
const mockAppendRemovedTx = jest.fn();
let mockAddress = "wallet-a";
let mockChainId = "chain-a";

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({
    notificationRepository: {
      getGroupedNotification: mockGetGroupedNotification,
      clearNotification: mockClearNotification,
      appendRemovedTx: mockAppendRemovedTx,
    },
  }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ account: { address: mockAddress }, currentChainId: mockChainId, availNetwork: true }),
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("./notification-list/NotificationItem", () => ({
  __esModule: true,
  default: ({ groups }: { groups: TransactionGroupsType }) => (
    <ul>
      {groups.txs.map(tx => (
        <li key={tx.txHash}>{tx.txHash}</li>
      ))}
    </ul>
  ),
}));

const groups = (txHash: string): TransactionGroupsType[] => [
  {
    type: "TODAY",
    txs: [
      {
        txType: NotificationType.Swap,
        txHash,
        tokenInfo: { tokenA: emptyToken, tokenB: emptyToken },
        status: "SUCCESS",
        createdAt: "",
        isRead: false,
        rawValue: {
          txHash,
          actionType: DexEvent.DCA_SWAP,
          tokenA: emptyToken,
          tokenB: emptyToken,
          tokenAAmount: "1",
          tokenBAmount: "1",
          totalUsd: "0",
          usedTokens: 2,
          account: mockAddress,
          time: "",
          success: true,
        },
      },
    ],
  },
];

function renderNotifications() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { cacheTime: 0, retry: false, refetchOnWindowFocus: false } },
  });
  const tree = () => (
    <QueryClientProvider client={queryClient}>
      <JotaiProvider>
        <GnoswapThemeProvider>
          <NotificationButton breakpoint={DEVICE_TYPE.WEB} />
        </GnoswapThemeProvider>
      </JotaiProvider>
    </QueryClientProvider>
  );
  const view = render(tree());
  fireEvent.click(screen.getByRole("button", { name: "Modal:notif.title" }));
  return { queryClient, rerender: () => view.rerender(tree()) };
}

function deferredClear() {
  const pending = createDeferred<void>();
  mockClearNotification.mockReturnValueOnce(pending.promise);
  return pending;
}

const clearButton = () => screen.getByRole("button", { name: "Modal:notif.clear" });

describe("NotificationButton Clear All", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockAddress = "wallet-a";
    mockChainId = "chain-a";
    mockGetGroupedNotification.mockResolvedValue(groups("old-a"));
  });

  it("hides notifications during DELETE, prevents duplicate clears and refreshes after success", async () => {
    const pending = deferredClear();
    const { queryClient } = renderNotifications();
    expect(await screen.findByText("old-a")).toBeInTheDocument();

    fireEvent.click(clearButton());
    expect(screen.queryByText("old-a")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Modal:notif.clearing");
    expect(clearButton()).toBeDisabled();
    fireEvent.click(clearButton());
    expect(mockClearNotification).toHaveBeenCalledTimes(1);
    expect(mockAppendRemovedTx).not.toHaveBeenCalled();
    act(() => {
      queryClient.setQueryData(notificationsQueryKey(mockChainId, mockAddress), groups("old-a"));
    });
    expect(screen.queryByText("old-a")).not.toBeInTheDocument();

    mockGetGroupedNotification.mockResolvedValue(groups("new-a"));
    await act(async () => pending.resolve());
    expect(await screen.findByText("new-a")).toBeInTheDocument();
    expect(mockAppendRemovedTx).toHaveBeenCalledWith(["old-a"]);
    expect(screen.queryByText("old-a")).not.toBeInTheDocument();
  });

  it("restores the list after failure without persisting a deletion, then lets the user retry", async () => {
    const pending = deferredClear();
    renderNotifications();
    await screen.findByText("old-a");
    fireEvent.click(clearButton());

    await act(async () => pending.reject(new Error("DELETE failed")));
    expect(screen.getByRole("alert")).toHaveTextContent("Modal:notif.clearFailed");
    expect(screen.getByText("old-a")).toBeInTheDocument();
    expect(mockAppendRemovedTx).not.toHaveBeenCalled();

    mockClearNotification.mockResolvedValueOnce(undefined);
    mockGetGroupedNotification.mockResolvedValue([]);
    fireEvent.click(clearButton());
    expect(await screen.findByText("Modal:notif.empty")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each(["wallet", "chain"] as const)("does not affect a different %s when a pending clear fails", async change => {
    const pending = deferredClear();
    const { rerender } = renderNotifications();
    await screen.findByText("old-a");
    fireEvent.click(clearButton());

    if (change === "wallet") mockAddress = "wallet-b";
    else mockChainId = "chain-b";
    mockGetGroupedNotification.mockResolvedValue(groups("visible-b"));
    rerender();
    expect(await screen.findByText("visible-b")).toBeInTheDocument();

    await act(async () => pending.reject(new Error("DELETE failed")));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("visible-b")).toBeInTheDocument();
    expect(clearButton()).toBeEnabled();
  });

  it("refreshes only the cleared wallet when DELETE succeeds after switching wallets", async () => {
    const pending = deferredClear();
    const { rerender } = renderNotifications();
    await screen.findByText("old-a");
    fireEvent.click(clearButton());

    mockAddress = "wallet-b";
    mockGetGroupedNotification.mockImplementation(async ({ address }: { address: string }) =>
      address === "wallet-b" ? groups("visible-b") : groups("new-a"),
    );
    rerender();
    await screen.findByText("visible-b");

    await act(async () => pending.resolve());
    expect(screen.getByText("visible-b")).toBeInTheDocument();
    expect(mockClearNotification).toHaveBeenCalledWith({ address: "wallet-a" });
    expect(mockAppendRemovedTx).toHaveBeenCalledWith(["old-a"]);
    expect(mockGetGroupedNotification.mock.calls.filter(([request]) => request.address === "wallet-b")).toHaveLength(1);

    mockAddress = "wallet-a";
    rerender();
    expect(await screen.findByText("new-a")).toBeInTheDocument();
    expect(screen.queryByText("old-a")).not.toBeInTheDocument();
  });
});
