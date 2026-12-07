import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NetworkClient } from "@common/clients/network-client";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { LeaderboardRepositoryImpl } from "@repositories/leaderboard/leaderboard-repository-impl";
import LeaderboardList from "./LeaderboardList";

let mockRepository: LeaderboardRepositoryImpl;

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ leaderboardRepository: mockRepository }),
}));
jest.mock("@components/common/error-boundary/ErrorBoundary", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@hooks/common/use-window-size", () => ({
  useWindowSize: () => ({ breakpoint: "web", isMobile: false, isTablet: false, handleBreakpoint: jest.fn() }),
}));
jest.mock("@hooks/common/use-address", () => ({ useAddress: () => ({ address: undefined, connected: false }) }));
jest.mock("@hooks/common/use-connection", () => ({ useConnection: () => ({ connected: false }) }));
jest.mock("../containers/leaderboard-list-header-container/LeaderboardListHeaderContainer", () => ({
  __esModule: true,
  default: ({ keyword, onChangeKeyword }: { keyword: string; onChangeKeyword: React.ChangeEventHandler<HTMLInputElement> }) => (
    <input aria-label="Search" value={keyword} onChange={onChangeKeyword} />
  ),
}));
jest.mock("../containers/leaderboard-table-header-container/LeaderboardTableHeaderContainer", () => () => null);
jest.mock("../components/leaderboard-table-row/LeaderboardTableRow", () => ({
  __esModule: true,
  default: ({ data }: { data: { accountAddress: string } }) => <div>{data.accountAddress}</div>,
}));

const usersForRound = (round: number) =>
  Array.from({ length: 205 }, (_, index) => ({
    accountAddress: `round${round}-${index < 100 ? "other" : "match"}-${String(index + 1).padStart(3, "0")}`,
    rank: index + 1,
  }));

const setup = () => {
  const get = jest.fn(async ({ url }: { url: string }) => {
    const query = new URL(url, "https://example.test").searchParams;
    const round = Number(query.get("roundId") || 1);
    const keyword = (query.get("keyword") || "").toLowerCase();
    const page = Number(query.get("page") || 1);
    const limit = Number(query.get("limit") || 100);
    const matching = usersForRound(round).filter(user => user.accountAddress.toLowerCase().includes(keyword));
    return {
      data: {
        data: {
          lastUpdatedAt: "",
          pageInfo: { currentPage: page, totalItems: matching.length, totalPages: Math.ceil(matching.length / limit) },
          users: matching.slice((page - 1) * limit, page * limit),
        },
      },
    };
  });
  mockRepository = new LeaderboardRepositoryImpl({ get } as unknown as NetworkClient, null);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const view = (roundId?: number) => (
    <QueryClientProvider client={client}>
      <GnoswapThemeProvider>
        <LeaderboardList key={roundId ?? "latest"} roundId={roundId} />
      </GnoswapThemeProvider>
    </QueryClientProvider>
  );
  return { ...render(view(1)), view, get };
};

const requestSeen = (get: jest.Mock, round: number, keyword: string, page: number) =>
  get.mock.calls.some(([{ url }]) => {
    const query = new URL(url, "https://example.test").searchParams;
    return Number(query.get("roundId")) === round && (query.get("keyword") || "") === keyword &&
      Number(query.get("page")) === page && Number(query.get("limit")) === 100;
  });

describe("LeaderboardList search pagination integration", () => {
  it("sends only the trimmed keyword after 300ms and cancels a pending search on clear", async () => {
    jest.useFakeTimers();
    try {
      const { get, unmount } = setup();
      await screen.findByText("round1-other-001");
      fireEvent.click(screen.getByRole("button", { name: "2" }));
      await screen.findByText("round1-match-101");
      get.mockClear();
      const input = screen.getByLabelText("Search");
      const type = (value: string) => fireEvent.change(input, { target: { value } });
      type(" m");
      act(() => { jest.advanceTimersByTime(200); });
      type(" match ");
      expect(input).toHaveValue(" match ");
      act(() => { jest.advanceTimersByTime(299); });
      expect(get).not.toHaveBeenCalled();
      act(() => { jest.advanceTimersByTime(1); });
      expect(get).toHaveBeenCalledTimes(1);
      expect(requestSeen(get, 1, "match", 1)).toBe(true);
      type("not-sent");
      type("   ");
      expect(screen.getByText("round1-other-001")).toBeInTheDocument();
      act(() => { jest.advanceTimersByTime(300); });
      expect(get).toHaveBeenCalledTimes(1);
      unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it("waits for a search response and distinguishes a failed request from an empty result", async () => {
    const { get } = setup();
    await screen.findByText("round1-other-001");
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const respond = get.getMockImplementation()!;
    get.mockImplementationOnce(async request => {
      await pending;
      return respond(request);
    });
    const search = (value: string) => fireEvent.change(screen.getByLabelText("Search"), { target: { value } });
    search("match");
    await waitFor(() => expect(requestSeen(get, 1, "match", 1)).toBe(true));
    expect(screen.queryByText("No users found")).not.toBeInTheDocument();
    release();
    await screen.findByText("round1-match-101");

    get.mockRejectedValueOnce(new Error("Unavailable"));
    search("absent");
    await screen.findByRole("alert");
    expect(screen.queryByText("No users found")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("No users found");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("searches the whole leaderboard, pages matching results, and resets on change and clear", async () => {
    const { get } = setup();
    expect(await screen.findByText("round1-other-001")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(await screen.findByText("round1-match-101")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "match" } });
    expect(await screen.findByText("round1-match-101")).toBeInTheDocument();
    await waitFor(() => expect(requestSeen(get, 1, "match", 1)).toBe(true));
    expect(screen.queryByText("round1-other-001")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(await screen.findByText("round1-match-201")).toBeInTheDocument();
    expect(requestSeen(get, 1, "match", 2)).toBe(true);
    expect(screen.queryByText("round1-match-101")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "other" } });
    expect(await screen.findByText("round1-other-001")).toBeInTheDocument();
    await waitFor(() => expect(requestSeen(get, 1, "other", 1)).toBe(true));
    expect(screen.queryByRole("button", { name: "2" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "match" } });
    await screen.findByText("round1-match-101");
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    await screen.findByText("round1-match-201");

    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "" } });
    expect(await screen.findByText("round1-other-001")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2" })).toBeInTheDocument();
    expect(screen.queryByText("round1-match-201")).not.toBeInTheDocument();
  });

  it("isolates cached searches by round and keyword", async () => {
    const { get, rerender, view } = setup();
    await screen.findByText("round1-other-001");
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "match" } });
    await screen.findByText("round1-match-101");
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    await screen.findByText("round1-match-201");

    rerender(view(2));
    expect(await screen.findByText("round2-other-001")).toBeInTheDocument();
    expect(screen.getByLabelText("Search")).toHaveValue("");
    expect(screen.queryByText("round1-match-201")).not.toBeInTheDocument();
    expect(requestSeen(get, 2, "", 1)).toBe(true);
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "match" } });
    expect(await screen.findByText("round2-match-101")).toBeInTheDocument();
    expect(requestSeen(get, 2, "match", 1)).toBe(true);
    expect(screen.queryByText("round1-match-101")).not.toBeInTheDocument();

    rerender(view(1));
    expect(await screen.findByText("round1-other-001")).toBeInTheDocument();
    expect(screen.getByLabelText("Search")).toHaveValue("");
    expect(screen.queryByText("round2-match-101")).not.toBeInTheDocument();
  });
});
