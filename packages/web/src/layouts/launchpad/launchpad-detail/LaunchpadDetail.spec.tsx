import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";

import { GNS_TOKEN } from "@common/values/token-constant";
import { AccountModel } from "@models/account/account-model";
import { LAUNCHPAD_STATUS, LaunchpadParticipationModel, LaunchpadPoolModel, PoolTierType } from "@models/launchpad";
import { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import {
  LaunchpadParticipationInfo,
  LaunchpadProjectDetailsInfo,
  nullLaunchpadProjectDetailsInfo,
} from "@repositories/launchpad/model";
import { WalletState } from "@states/index";
import { getTierNumber } from "@utils/launchpad-get-tier-number";

import LaunchpadDetail from "./LaunchpadDetail";

let mockProjectPath: string | null = null;

const mockLaunchpadRepository = {
  getLaunchpadProjectDetails: jest.fn(),
  getLaunchpadParticipationInfos: jest.fn(),
  depositLaunchpadPoolBy: jest.fn(),
  collectRewardBydepositId: jest.fn(),
  collectRewardByDepositIds: jest.fn(),
  collectRewardWithDepositBydepositId: jest.fn(),
  collectRewardWithDepositByDepositIds: jest.fn(),
};

function mockT(key: string, options?: { count?: number; time?: string; time1?: string; time2?: string }) {
  if (options?.count !== undefined) return `${key}#${options.count}`;
  if (options?.time !== undefined) return `${key}|${options.time}`;
  if (options?.time1 !== undefined) return `${key}|${options.time1}|${options.time2}`;
  return key;
}

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT }),
  Trans: ({ i18nKey }: { i18nKey?: string }) => i18nKey ?? null,
}));
jest.mock("next-i18next", () => ({ useTranslation: () => ({ t: mockT }) }));
jest.mock("@hooks/common/use-custom-router", () => ({
  __esModule: true,
  default: () => ({ getProjectPath: () => mockProjectPath }),
}));
jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ launchpadRepository: mockLaunchpadRepository }),
}));
jest.mock("@hooks/wallet/data/use-wallet", () => {
  const { useAtomValue } = jest.requireActual("jotai");
  const { WalletState } = jest.requireActual("@states/index");
  const { DEFAULT_CHAIN_ID } = jest.requireActual("@constants/environment.constant");

  return {
    useWallet: () => {
      const account = useAtomValue(WalletState.account);
      return {
        account,
        connected: !!account,
        currentChainId: account?.chainId ?? DEFAULT_CHAIN_ID,
        isSwitchNetwork: false,
        switchNetwork: jest.fn(),
      };
    },
  };
});
jest.mock("@hooks/wallet/ui/use-connect-wallet-modal", () => ({
  useConnectWalletModal: () => ({ openModal: jest.fn() }),
}));
jest.mock("@hooks/common/use-window-size", () => ({
  useWindowSize: () => ({ breakpoint: "web", width: 1440, handleBreakpoint: jest.fn() }),
}));
jest.mock("@hooks/common/use-referral", () => ({
  useReferral: () => ({ getNextReferralAddress: () => "", removeReferrerFromLocalStorage: jest.fn() }),
}));
// Submits straight to the repository so the test sees what would be signed.
jest.mock("@hooks/common/use-broadcast-handler", () => ({
  useBroadcastHandler: () => ({
    processTx: (submit: () => Promise<unknown>) => {
      void submit();
    },
  }),
}));
jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: () => mockTokenData,
}));
jest.mock("@query/token", () => ({
  ...jest.requireActual("@query/token"),
  useGetTokens: () => ({ data: { tokens: mockTokens } }),
  useGetAllTokenPrices: () => ({ data: {} }),
}));
jest.mock("@query/governance", () => ({
  ...jest.requireActual("@query/governance"),
  useGetMyDelegation: () => ({ data: undefined }),
}));
jest.mock("@components/common/token-amount-input/TokenAmountInput", () => ({
  __esModule: true,
  default: ({ amount, changeAmount }: { amount: string; changeAmount: (amount: string) => void }) => (
    <input aria-label="deposit amount" value={amount} onChange={event => changeAmount(event.target.value)} />
  ),
}));
jest.mock("@containers/header-container/HeaderContainer", () => ({ __esModule: true, default: () => null }));
jest.mock("@containers/breadcrumbs-container/BreadcrumbsContainer", () => ({ __esModule: true, default: () => null }));
jest.mock("@components/common/footer/Footer", () => ({ __esModule: true, default: () => null }));
jest.mock("./containers/launchpad-project-summary-container/LaunchpadProjectSummaryContainer", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("./containers/launchpad-about-project-container/LaunchpadAboutProjectContainer", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("./containers/launchpad-detail-click-here-container/LaunchpadDetailClickHereContainer", () => ({
  __esModule: true,
  default: () => null,
}));

const PROJECT_A = "gno.land/r/demo/alpha:100";
const PROJECT_B = "gno.land/r/demo/beta:200";
const PAST = "2020-01-01T00:00:00Z";
const FUTURE = "2099-01-01T00:00:00Z";

const CLAIM = "Launchpad:common.button.claim";
const LOAD_FAILED = "Launchpad:myParticipation.loadFailed";
const RETRY = "Modal:connectWallet.tryAgain";
const CLAIM_ALL = "Launchpad:common.button.claimAll";
const CONFIRM = "Launchpad:modal.confirm.button";
const DEPOSIT = "Launchpad:common.button.deposit";
const SELECT_POOL = "Launchpad:common.button.selectPool";
const TIER_30_CARD = /monthUpperCase#1/;
const TIER_90_CARD = /monthUpperCase#3/;
const TIER_180_CARD = /monthUpperCase#6/;

const REWARD_A: TokenModel = {
  ...GNS_TOKEN,
  path: "gno.land/r/demo/alpha",
  priceID: "gno.land/r/demo/alpha",
  decimals: 6,
};
const REWARD_B: TokenModel = {
  ...GNS_TOKEN,
  path: "gno.land/r/demo/beta",
  priceID: "gno.land/r/demo/beta",
  decimals: 18,
};
const mockTokens = [GNS_TOKEN, REWARD_A, REWARD_B];
const mockTokenData = {
  tokens: mockTokens,
  tokenPrices: {},
  displayBalanceMap: { [GNS_TOKEN.path]: 1_000 },
  displayBalanceStringMap: { [GNS_TOKEN.priceID]: "1000" },
  isFetched: true,
  updateBalances: jest.fn(),
  refetchGrc20Balances: jest.fn(),
};

const accountA: AccountModel = {
  status: "ACTIVE",
  address: "g1accounta",
  balances: [],
  publicKeyType: "",
  publicKeyValue: "",
  accountNumber: 1,
  sequence: 0,
  chainId: "dev",
  email: "",
};
const accountB: AccountModel = { ...accountA, address: "g1accountb", accountNumber: 2 };

function makePool(projectPath: string, id: number, poolTier: PoolTierType): LaunchpadPoolModel {
  return {
    id,
    projectPoolID: `${projectPath}:${getTierNumber(poolTier)}`,
    status: "ONGOING",
    poolTier,
    allocation: 1_000_000_000,
    participant: 1,
    depositAmount: 0,
    distributedAmount: 0,
    apr: 10,
    createTime: PAST,
    createBlockHeight: 1,
    startTime: PAST,
    startBlockHeight: 1,
    endTime: FUTURE,
    endBlockHeight: 2,
    claimableThreshold: 86_400,
  };
}

// Pool IDs are only unique per indexer database, so the same ID names a different tier elsewhere.
const poolsA = [
  makePool(PROJECT_A, 1, "TIER_180"),
  makePool(PROJECT_A, 2, "TIER_30"),
  makePool(PROJECT_A, 3, "TIER_90"),
];
const poolsB = [
  makePool(PROJECT_B, 1, "TIER_180"),
  makePool(PROJECT_B, 2, "TIER_90"),
  makePool(PROJECT_B, 3, "TIER_30"),
];

function makeProject(projectPath: string, rewardToken: TokenModel, pools: LaunchpadPoolModel[]) {
  return {
    project: {
      id: 1,
      projectID: projectPath,
      status: "ONGOING",
      name: projectPath,
      rewardTokenPath: rewardToken.path,
      rewardTokenSymbol: rewardToken.symbol,
      rewardTokenDecimals: rewardToken.decimals,
      rewardTokenLogoURL: null,
      description: null,
      pools,
      conditions: [],
      descriptionDetails: null,
      websiteUrl: null,
      twitterUrl: null,
      discordUrl: null,
      docsUrl: null,
    },
  } satisfies LaunchpadProjectDetailsInfo;
}

let depositSequence = 0;

function makeDeposit(
  projectPath: string,
  rewardToken: TokenModel,
  depositID: string,
  overrides: Partial<LaunchpadParticipationModel> = {},
): LaunchpadParticipationModel {
  depositSequence += 1;
  return {
    id: depositSequence,
    projectID: projectPath,
    projectPoolID: `${projectPath}:30`,
    depositID,
    poolTier: "TIER_30",
    status: "ONGOING",
    depositAmount: 100_000_000,
    rewardToken: null,
    rewardTokenPath: rewardToken.path,
    createTime: PAST,
    startTime: PAST,
    endTime: FUTURE,
    claimableTime: PAST,
    createBlockHeight: 1,
    startBlockHeight: 1,
    endBlockHeight: 2,
    claimableBlockHeight: 1,
    claimableRewardAmount: 5_000_000,
    claimedRewardAmount: 0,
    depositApr: 10,
    withdrawn: false,
    ...overrides,
  };
}

type MockResponse<T> = T | Promise<T> | Error;

const detailResponses = new Map<string, MockResponse<LaunchpadProjectDetailsInfo>>();
const participationResponses = new Map<string, MockResponse<LaunchpadParticipationInfo>>();

function respondDetails(projectPath: string, response: MockResponse<LaunchpadProjectDetailsInfo>) {
  detailResponses.set(projectPath, response);
}

function respondParticipation(
  projectPath: string,
  address: string,
  response: MockResponse<LaunchpadParticipationInfo>,
) {
  participationResponses.set(`${projectPath}|${address}`, response);
}

async function resolveResponse<T>(response: MockResponse<T> | undefined, request: string): Promise<T> {
  if (response === undefined) {
    throw new Error(`Unexpected request: ${request}`);
  }
  if (response instanceof Error) {
    throw response;
  }
  return response;
}

function renderLaunchpadDetail(projectPath: string, account: AccountModel | null = accountA) {
  mockProjectPath = projectPath;
  const store = createStore();
  store.set(WalletState.account, account);
  const queryClient = new QueryClient({
    // The app's query defaults (pages/_app.tsx), without retries so failures settle at once.
    defaultOptions: {
      queries: { refetchOnMount: false, refetchOnReconnect: false, refetchOnWindowFocus: false, retry: false },
    },
    logger: { log: () => undefined, warn: () => undefined, error: () => undefined },
  });
  const page = () => (
    <QueryClientProvider client={queryClient}>
      <JotaiProvider store={store}>
        <GnoswapThemeProvider>
          <LaunchpadDetail />
        </GnoswapThemeProvider>
      </JotaiProvider>
    </QueryClientProvider>
  );
  const view = render(page());

  return {
    queryClient,
    switchAccount: (nextAccount: AccountModel) => {
      act(() => {
        store.set(WalletState.account, nextAccount);
      });
    },
    openProject: (nextProjectPath: string) => {
      mockProjectPath = nextProjectPath;
      view.rerender(page());
    },
  };
}

function openDepositConfirmation(amount: string) {
  fireEvent.change(screen.getByLabelText("deposit amount"), { target: { value: amount } });
  fireEvent.click(screen.getByRole("button", { name: DEPOSIT }));
}

// React Query hands settled requests to its observers on the next macrotask.
async function deliverSettledQueries() {
  const delivered = Promise.withResolvers<void>();
  setTimeout(delivered.resolve, 0);
  await act(() => delivered.promise);
}

beforeEach(() => {
  jest.clearAllMocks();
  detailResponses.clear();
  participationResponses.clear();

  mockLaunchpadRepository.getLaunchpadProjectDetails.mockImplementation((projectID: string) =>
    resolveResponse(detailResponses.get(projectID), `details ${projectID}`),
  );
  mockLaunchpadRepository.getLaunchpadParticipationInfos.mockImplementation((projectID: string, address: string) =>
    resolveResponse(participationResponses.get(`${projectID}|${address}`), `participation ${projectID} ${address}`),
  );
  mockLaunchpadRepository.depositLaunchpadPoolBy.mockResolvedValue({ code: 0 });
  mockLaunchpadRepository.collectRewardBydepositId.mockResolvedValue({ code: 0 });
  mockLaunchpadRepository.collectRewardByDepositIds.mockResolvedValue({ code: 0 });
  mockLaunchpadRepository.collectRewardWithDepositBydepositId.mockResolvedValue({ code: 0 });
  mockLaunchpadRepository.collectRewardWithDepositByDepositIds.mockResolvedValue({ code: 0 });
});

describe("account and chain changes", () => {
  it.each([
    ["account", accountB],
    ["chain", { ...accountA, chainId: "test" }],
  ])("never shows or claims the previous %s's deposits while the current one loads", async (_, nextAccount) => {
    respondDetails(PROJECT_A, makeProject(PROJECT_A, REWARD_A, poolsA));
    respondParticipation(PROJECT_A, accountA.address, {
      participationInfos: [makeDeposit(PROJECT_A, REWARD_A, "deposit-previous")],
    });
    const page = renderLaunchpadDetail(PROJECT_A);
    expect(await screen.findByRole("button", { name: CLAIM_ALL })).toBeInTheDocument();

    const nextParticipation = Promise.withResolvers<LaunchpadParticipationInfo>();
    respondParticipation(PROJECT_A, nextAccount.address, nextParticipation.promise);
    page.switchAccount(nextAccount);

    expect(screen.queryByText("#1")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: CLAIM_ALL })).not.toBeInTheDocument();

    await act(async () => {
      nextParticipation.resolve({ participationInfos: [makeDeposit(PROJECT_A, REWARD_A, "deposit-current")] });
    });
    fireEvent.click(await screen.findByRole("button", { name: CLAIM_ALL }));
    fireEvent.click(screen.getByRole("button", { name: CONFIRM }));

    expect(mockLaunchpadRepository.collectRewardByDepositIds).toHaveBeenCalledTimes(1);
    expect(mockLaunchpadRepository.collectRewardByDepositIds).toHaveBeenCalledWith(
      ["deposit-current"],
      nextAccount.address,
    );
  });

  it("does not fall back to the previous account when the participation request fails", async () => {
    respondDetails(PROJECT_A, makeProject(PROJECT_A, REWARD_A, poolsA));
    respondParticipation(PROJECT_A, accountA.address, {
      participationInfos: [makeDeposit(PROJECT_A, REWARD_A, "deposit-previous")],
    });
    const page = renderLaunchpadDetail(PROJECT_A);
    expect(await screen.findByRole("button", { name: CLAIM_ALL })).toBeInTheDocument();

    const failedParticipation = Promise.withResolvers<LaunchpadParticipationInfo>();
    respondParticipation(PROJECT_A, accountB.address, failedParticipation.promise);
    page.switchAccount(accountB);

    expect(screen.queryByText("#1")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: CLAIM_ALL })).not.toBeInTheDocument();

    await act(async () => {
      failedParticipation.reject(new Error("participation unavailable"));
    });
    await waitFor(() => expect(page.queryClient.isFetching()).toBe(0));
    await deliverSettledQueries();

    expect(screen.queryByText("#1")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: CLAIM_ALL })).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(LOAD_FAILED);

    respondParticipation(PROJECT_A, accountB.address, {
      participationInfos: [makeDeposit(PROJECT_A, REWARD_A, "deposit-current")],
    });
    fireEvent.click(screen.getByRole("button", { name: RETRY }));
    fireEvent.click(await screen.findByRole("button", { name: CLAIM_ALL }));
    fireEvent.click(screen.getByRole("button", { name: CONFIRM }));

    expect(mockLaunchpadRepository.collectRewardByDepositIds).toHaveBeenCalledTimes(1);
    expect(mockLaunchpadRepository.collectRewardByDepositIds).toHaveBeenCalledWith(
      ["deposit-current"],
      accountB.address,
    );
  });

  it("closes an open Claim All confirmation when the account changes", async () => {
    respondDetails(PROJECT_A, makeProject(PROJECT_A, REWARD_A, poolsA));
    respondParticipation(PROJECT_A, accountA.address, {
      participationInfos: [makeDeposit(PROJECT_A, REWARD_A, "deposit-previous")],
    });
    const page = renderLaunchpadDetail(PROJECT_A);
    fireEvent.click(await screen.findByRole("button", { name: CLAIM_ALL }));
    expect(screen.getByRole("button", { name: CONFIRM })).toBeInTheDocument();

    const nextParticipation = Promise.withResolvers<LaunchpadParticipationInfo>();
    respondParticipation(PROJECT_A, accountB.address, nextParticipation.promise);
    page.switchAccount(accountB);

    expect(screen.queryByRole("button", { name: CONFIRM })).not.toBeInTheDocument();

    await act(async () => {
      nextParticipation.resolve({ participationInfos: [makeDeposit(PROJECT_A, REWARD_A, "deposit-current")] });
    });
    expect(await screen.findByRole("button", { name: CLAIM_ALL })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: CONFIRM })).not.toBeInTheDocument();
    expect(mockLaunchpadRepository.collectRewardByDepositIds).not.toHaveBeenCalled();
    expect(mockLaunchpadRepository.collectRewardWithDepositByDepositIds).not.toHaveBeenCalled();
  });

  it("closes an open deposit confirmation and clears its amount when the account changes", async () => {
    respondDetails(PROJECT_A, makeProject(PROJECT_A, REWARD_A, poolsA));
    respondParticipation(PROJECT_A, accountA.address, { participationInfos: [] });
    respondParticipation(PROJECT_A, accountB.address, { participationInfos: [] });
    const page = renderLaunchpadDetail(PROJECT_A);
    expect(await screen.findByRole("button", { name: TIER_180_CARD, pressed: true })).toBeInTheDocument();
    openDepositConfirmation("10");
    expect(screen.getByRole("button", { name: CONFIRM })).toBeInTheDocument();

    page.switchAccount(accountB);

    expect(screen.queryByRole("button", { name: CONFIRM })).not.toBeInTheDocument();
    expect(screen.getByLabelText("deposit amount")).toHaveValue("0");
    expect(mockLaunchpadRepository.depositLaunchpadPoolBy).not.toHaveBeenCalled();
  });
});

describe("project header timing", () => {
  it.each([0, 1, 2])("shows the last pool's end time when the project has %i pools", async poolCount => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2025-01-01T00:00:00Z"));
    try {
      const pools = [
        { ...poolsA[0], startTime: PAST, endTime: "2025-01-04T12:00:00Z" },
        { ...poolsA[1], startTime: PAST, endTime: "2025-01-11T12:00:00Z" },
      ].slice(0, poolCount);
      respondDetails(PROJECT_A, makeProject(PROJECT_A, REWARD_A, pools));
      respondParticipation(PROJECT_A, accountA.address, { participationInfos: [] });
      renderLaunchpadDetail(PROJECT_A);

      const header = (await screen.findByText(PROJECT_A)).closest(".contents-header");
      if (poolCount === 0) {
        expect(header).toHaveTextContent("-");
        expect(header).not.toHaveTextContent("Launchpad:common.status.ongoing");
      } else {
        expect(header).toHaveTextContent("Launchpad:common.status.ongoing");
        expect(header).toHaveTextContent(`Launchpad:common.time.days#${poolCount === 1 ? 3 : 10}`);
      }
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("project changes", () => {
  it("never deposits into the next project with the previous project's pool tier", async () => {
    respondDetails(PROJECT_A, makeProject(PROJECT_A, REWARD_A, poolsA));
    respondParticipation(PROJECT_A, accountA.address, { participationInfos: [] });
    const page = renderLaunchpadDetail(PROJECT_A);
    fireEvent.click(await screen.findByRole("button", { name: TIER_30_CARD }));
    openDepositConfirmation("10");
    expect(screen.getByRole("button", { name: CONFIRM })).toBeInTheDocument();

    const projectB = Promise.withResolvers<LaunchpadProjectDetailsInfo>();
    respondDetails(PROJECT_B, projectB.promise);
    respondParticipation(PROJECT_B, accountA.address, { participationInfos: [] });
    page.openProject(PROJECT_B);

    expect(screen.queryByRole("button", { name: CONFIRM })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: TIER_30_CARD })).not.toBeInTheDocument();

    await act(async () => {
      projectB.resolve(makeProject(PROJECT_B, REWARD_B, poolsB));
    });
    expect(await screen.findByRole("button", { name: TIER_180_CARD, pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: TIER_90_CARD, pressed: false })).toBeInTheDocument();

    openDepositConfirmation("10");
    fireEvent.click(screen.getByRole("button", { name: CONFIRM }));

    expect(mockLaunchpadRepository.depositLaunchpadPoolBy).toHaveBeenCalledTimes(1);
    expect(mockLaunchpadRepository.depositLaunchpadPoolBy).toHaveBeenCalledWith(
      `${PROJECT_B}:180`,
      GNS_TOKEN,
      10_000_000n,
      accountA.address,
      "",
    );
  });

  it.each([
    ["fails", new Error("details unavailable")],
    ["falls back to an empty project", nullLaunchpadProjectDetailsInfo],
  ])("blocks deposits when the next project's details request %s", async (_, failedDetails) => {
    respondDetails(PROJECT_A, makeProject(PROJECT_A, REWARD_A, poolsA));
    respondParticipation(PROJECT_A, accountA.address, { participationInfos: [] });
    const page = renderLaunchpadDetail(PROJECT_A);
    expect(await screen.findByRole("button", { name: TIER_180_CARD, pressed: true })).toBeInTheDocument();
    openDepositConfirmation("10");
    expect(screen.getByRole("button", { name: CONFIRM })).toBeInTheDocument();

    respondDetails(PROJECT_B, failedDetails);
    respondParticipation(PROJECT_B, accountA.address, { participationInfos: [] });
    page.openProject(PROJECT_B);

    expect(screen.queryByRole("button", { name: CONFIRM })).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: SELECT_POOL })).toBeInTheDocument();

    expect(screen.queryByRole("button", { name: TIER_180_CARD })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("deposit amount"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: SELECT_POOL }));

    expect(screen.queryByRole("button", { name: CONFIRM })).not.toBeInTheDocument();
    expect(mockLaunchpadRepository.depositLaunchpadPoolBy).not.toHaveBeenCalled();
  });

  it.each([
    ["leaves the project", [makePool(PROJECT_A, 1, "TIER_180"), makePool(PROJECT_A, 3, "TIER_90")]],
    ["stops taking deposits", poolsA.map(pool => (pool.id === 2 ? { ...pool, status: LAUNCHPAD_STATUS.ENDED } : pool))],
  ])("closes the deposit confirmation once the selected pool %s", async (_, refreshedPools) => {
    respondDetails(PROJECT_A, makeProject(PROJECT_A, REWARD_A, poolsA));
    respondParticipation(PROJECT_A, accountA.address, { participationInfos: [] });
    const page = renderLaunchpadDetail(PROJECT_A);
    fireEvent.click(await screen.findByRole("button", { name: TIER_30_CARD }));
    openDepositConfirmation("10");
    expect(screen.getByRole("button", { name: CONFIRM })).toBeInTheDocument();

    respondDetails(PROJECT_A, makeProject(PROJECT_A, REWARD_A, refreshedPools));
    await act(async () => {
      await page.queryClient.refetchQueries();
    });

    await waitFor(() => expect(screen.queryByRole("button", { name: CONFIRM })).not.toBeInTheDocument());
    expect(mockLaunchpadRepository.depositLaunchpadPoolBy).not.toHaveBeenCalled();
  });

  it("judges claimability with the current project's reward decimals only", async () => {
    respondDetails(PROJECT_A, makeProject(PROJECT_A, REWARD_A, poolsA));
    respondParticipation(PROJECT_A, accountA.address, { participationInfos: [] });
    const page = renderLaunchpadDetail(PROJECT_A);
    expect(await screen.findByRole("button", { name: TIER_180_CARD, pressed: true })).toBeInTheDocument();

    const projectB = Promise.withResolvers<LaunchpadProjectDetailsInfo>();
    respondDetails(PROJECT_B, projectB.promise);
    // 0.005 of an 18-decimal reward on a withdrawn deposit is below the claim threshold, but it would be
    // 5,000,000,000 with the previous project's 6 decimals.
    respondParticipation(PROJECT_B, accountA.address, {
      participationInfos: [
        makeDeposit(PROJECT_B, REWARD_B, "deposit-dust", {
          endTime: PAST,
          withdrawn: true,
          claimableRewardAmount: 5_000_000_000_000_000,
        }),
      ],
    });
    page.openProject(PROJECT_B);
    await waitFor(() =>
      expect(mockLaunchpadRepository.getLaunchpadParticipationInfos).toHaveBeenCalledWith(PROJECT_B, accountA.address),
    );
    await waitFor(() => expect(page.queryClient.isFetching()).toBe(1));
    await deliverSettledQueries();

    expect(screen.queryByText("#1")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: CLAIM_ALL })).not.toBeInTheDocument();

    await act(async () => {
      projectB.resolve(makeProject(PROJECT_B, REWARD_B, poolsB));
    });
    expect(await screen.findByText("#1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: CLAIM_ALL })).not.toBeInTheDocument();
  });

  it("keeps deposits unclaimable while the project's details fall back to an empty project", async () => {
    // A failed details request resolves to a project without reward decimals, under which this 0.005 dust
    // reward would pass the claim threshold as 5,000,000,000,000,000 whole tokens.
    respondDetails(PROJECT_B, nullLaunchpadProjectDetailsInfo);
    respondParticipation(PROJECT_B, accountA.address, {
      participationInfos: [
        makeDeposit(PROJECT_B, REWARD_B, "deposit-dust", {
          endTime: PAST,
          withdrawn: true,
          claimableRewardAmount: 5_000_000_000_000_000,
        }),
      ],
    });
    const page = renderLaunchpadDetail(PROJECT_B);
    expect(await screen.findByRole("button", { name: SELECT_POOL })).toBeInTheDocument();
    await waitFor(() => expect(page.queryClient.isFetching()).toBe(0));
    await deliverSettledQueries();

    expect(screen.queryByText("#1")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: CLAIM_ALL })).not.toBeInTheDocument();
  });
});

describe("unavailable participation", () => {
  it.each([
    ["resolves to an empty project", nullLaunchpadProjectDetailsInfo],
    ["fails", new Error("details unavailable")],
  ])("offers a retry instead of loading forever once the project's details request %s", async (_, failedDetails) => {
    respondDetails(PROJECT_A, failedDetails);
    respondParticipation(PROJECT_A, accountA.address, {
      participationInfos: [makeDeposit(PROJECT_A, REWARD_A, "deposit-current")],
    });
    const page = renderLaunchpadDetail(PROJECT_A);

    expect(await screen.findByRole("alert")).toHaveTextContent(LOAD_FAILED);
    await waitFor(() => expect(page.queryClient.isFetching()).toBe(0));
    expect(screen.queryByText("#1")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: CLAIM_ALL })).not.toBeInTheDocument();

    respondDetails(PROJECT_A, makeProject(PROJECT_A, REWARD_A, poolsA));
    fireEvent.click(screen.getByRole("button", { name: RETRY }));

    fireEvent.click(await screen.findByRole("button", { name: CLAIM_ALL }));
    fireEvent.click(screen.getByRole("button", { name: CONFIRM }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(mockLaunchpadRepository.collectRewardByDepositIds).toHaveBeenCalledWith(
      ["deposit-current"],
      accountA.address,
    );
  });

  it("offers a retry when the participation request fails and recovers once it succeeds", async () => {
    respondDetails(PROJECT_A, makeProject(PROJECT_A, REWARD_A, poolsA));
    respondParticipation(PROJECT_A, accountA.address, new Error("participation unavailable"));
    const page = renderLaunchpadDetail(PROJECT_A);

    expect(await screen.findByRole("alert")).toHaveTextContent(LOAD_FAILED);
    await waitFor(() => expect(page.queryClient.isFetching()).toBe(0));
    expect(screen.queryByRole("button", { name: CLAIM_ALL })).not.toBeInTheDocument();

    const retried = Promise.withResolvers<LaunchpadParticipationInfo>();
    respondParticipation(PROJECT_A, accountA.address, retried.promise);
    fireEvent.click(screen.getByRole("button", { name: RETRY }));

    // The retry shows loading again rather than the stale failure.
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: CLAIM_ALL })).not.toBeInTheDocument();

    await act(async () => {
      retried.resolve({ participationInfos: [makeDeposit(PROJECT_A, REWARD_A, "deposit-current")] });
    });
    fireEvent.click(await screen.findByRole("button", { name: CLAIM_ALL }));
    fireEvent.click(screen.getByRole("button", { name: CONFIRM }));
    expect(mockLaunchpadRepository.collectRewardByDepositIds).toHaveBeenCalledWith(
      ["deposit-current"],
      accountA.address,
    );
  });

  it("never resurfaces the previous account's deposits behind the unavailable state", async () => {
    respondDetails(PROJECT_A, makeProject(PROJECT_A, REWARD_A, poolsA));
    respondParticipation(PROJECT_A, accountA.address, {
      participationInfos: [makeDeposit(PROJECT_A, REWARD_A, "deposit-previous")],
    });
    const page = renderLaunchpadDetail(PROJECT_A);
    expect(await screen.findByRole("button", { name: CLAIM_ALL })).toBeInTheDocument();

    respondParticipation(PROJECT_A, accountB.address, new Error("participation unavailable"));
    page.switchAccount(accountB);

    expect(await screen.findByRole("alert")).toHaveTextContent(LOAD_FAILED);
    expect(screen.queryByText("#1")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: CLAIM_ALL })).not.toBeInTheDocument();
    expect(mockLaunchpadRepository.collectRewardByDepositIds).not.toHaveBeenCalled();
  });
});

describe("claim conditions", () => {
  it("keeps withdrawn, zero-reward and locked deposits out of the submitted claims", async () => {
    respondDetails(PROJECT_A, makeProject(PROJECT_A, REWARD_A, poolsA));
    respondParticipation(PROJECT_A, accountA.address, {
      participationInfos: [
        makeDeposit(PROJECT_A, REWARD_A, "deposit-withdrawn", { endTime: PAST, withdrawn: true }),
        makeDeposit(PROJECT_A, REWARD_A, "deposit-claimed", {
          endTime: PAST,
          withdrawn: true,
          claimableRewardAmount: 0,
        }),
        makeDeposit(PROJECT_A, REWARD_A, "deposit-locked", { claimableTime: FUTURE }),
      ],
    });
    renderLaunchpadDetail(PROJECT_A);

    fireEvent.click(await screen.findByRole("button", { name: CLAIM_ALL }));
    fireEvent.click(screen.getByRole("button", { name: CONFIRM }));
    expect(mockLaunchpadRepository.collectRewardByDepositIds).toHaveBeenCalledWith(
      ["deposit-withdrawn"],
      accountA.address,
    );
    expect(mockLaunchpadRepository.collectRewardWithDepositByDepositIds).not.toHaveBeenCalled();

    screen.getAllByText("Launchpad:common.button.details").forEach(toggle => fireEvent.click(toggle));
    const claimButtons = screen.getAllByRole("button", { name: CLAIM });
    expect(claimButtons.map(button => (button as HTMLButtonElement).disabled)).toEqual([false, true, true]);

    fireEvent.click(claimButtons[0]);
    expect(mockLaunchpadRepository.collectRewardBydepositId).toHaveBeenCalledWith(
      "deposit-withdrawn",
      accountA.address,
    );
    expect(mockLaunchpadRepository.collectRewardWithDepositBydepositId).not.toHaveBeenCalled();
  });
});
