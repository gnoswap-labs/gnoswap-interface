import { render, screen, within } from "@testing-library/react";
import i18next from "i18next";
import { Provider as JotaiProvider } from "jotai";
import { I18nextProvider } from "react-i18next";

import type { PortfolioRewardClaimControls } from "@hooks/portfolio/ui/use-portfolio-reward-claim-controls";
import type {
  PortfolioRewardBucketModel,
  PortfolioRewardClaimTarget,
  PortfolioRewardSectionModel,
} from "@models/portfolio/portfolio-rewards-model";
import type { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";

import enWallet from "../../../../../../../public/locales/en/Wallet.json";
import esWallet from "../../../../../../../public/locales/es/Wallet.json";
import frWallet from "../../../../../../../public/locales/fr/Wallet.json";
import jaWallet from "../../../../../../../public/locales/ja/Wallet.json";
import koWallet from "../../../../../../../public/locales/ko/Wallet.json";
import ruWallet from "../../../../../../../public/locales/ru/Wallet.json";
import viWallet from "../../../../../../../public/locales/vi/Wallet.json";
import zhWallet from "../../../../../../../public/locales/zh/Wallet.json";
import RewardBreakdownTooltipContent from "./RewardBreakdownTooltipContent";

jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: TokenModel) => token }),
}));

const wallets = {
  en: enWallet,
  es: esWallet,
  fr: frWallet,
  ja: jaWallet,
  ko: koWallet,
  ru: ruWallet,
  vi: viWallet,
  zh: zhWallet,
};

// Without a fallback language, a key missing from a locale shows up as raw text.
const i18n = i18next.createInstance();
const i18nReady = i18n.init({
  lng: "en",
  fallbackLng: false,
  resources: Object.fromEntries(Object.entries(wallets).map(([lng, Wallet]) => [lng, { Wallet }])),
  interpolation: { escapeValue: false },
});

const usdc: TokenModel = {
  type: "GRC20",
  chainId: "gnoland1",
  createdAt: "",
  name: "USDC",
  path: "usdc",
  decimals: 6,
  symbol: "USDC",
  displaySymbol: "USDC",
  logoURI: "",
  priceID: "usdc",
};

const fee17: PortfolioRewardClaimTarget = { id: "LP_FEE:position=17", type: "LP_FEE", positionId: "17", tokenAmounts: [{ tokenPath: "usdc", amount: "5000000" }] };
const fee42: PortfolioRewardClaimTarget = { id: "LP_FEE:position=42", type: "LP_FEE", positionId: "42", tokenAmounts: [{ tokenPath: "usdc", amount: "7000000" }] };
const staking17: PortfolioRewardClaimTarget = { id: "LP_STAKING:position=17", type: "LP_STAKING", positionId: "17", tokenAmounts: [{ tokenPath: "gns", amount: "1320000000" }] };
const emission: PortfolioRewardClaimTarget = { id: "GOV_EMISSION", type: "GOV_EMISSION" };
const protocolUsdc: PortfolioRewardClaimTarget = {
  id: "GOV_PROTOCOL:token=usdc",
  type: "GOV_PROTOCOL",
  tokenPath: "usdc",
};
const deposit5: PortfolioRewardClaimTarget = {
  id: "LAUNCH_DEPOSIT:project=p:deposit=5",
  type: "LAUNCH_DEPOSIT",
  projectId: "p",
  depositId: "5",
};
const deposit6: PortfolioRewardClaimTarget = { ...deposit5, id: "LAUNCH_DEPOSIT:project=p:deposit=6", depositId: "6" };
const claimTargets = [fee17, fee42, staking17, emission, protocolUsdc, deposit5, deposit6];

const section = (
  name: PortfolioRewardSectionModel["section"],
  targets: PortfolioRewardClaimTarget[],
): PortfolioRewardSectionModel => ({
  section: name,
  usdValue: "10",
  usdCoverage: "COMPLETE",
  tokens: [
    {
      tokenPath: "usdc",
      amount: "10000000",
      decimals: 6,
      usdValue: "10",
      usdCoverage: "COMPLETE",
      claimTargetIds: targets.map(target => target.id),
    },
  ],
});

const bucket: PortfolioRewardBucketModel = {
  usdValue: "40",
  usdCoverage: "COMPLETE",
  sections: [
    section("SWAP_FEES", [fee17, fee42]),
    section("POSITION_STAKING_REWARDS", [staking17]),
    section("GNS_DELEGATION_REWARDS", [emission, protocolUsdc]),
    section("LAUNCHPAD_REWARDS", [deposit5, deposit6]),
  ],
};

// Swap fees, governance, and launchpad each exceed the limit, so each lists its own claims.
const controls: PortfolioRewardClaimControls = {
  isClaiming: false,
  isClaimingAll: false,
  claimingKey: null,
  limitExceeded: true,
  limitedKeys: new Set([
    `${fee17.id} ${fee42.id}`,
    `${emission.id} ${protocolUsdc.id}`,
    `${deposit5.id} ${deposit6.id}`,
  ]),
  limitNotice: 1,
  refreshingTargetIds: new Set(),
  claimAll: jest.fn(),
  claim: jest.fn(),
};

const renderIn = async (language: string, claimControls = controls) => {
  await i18nReady;
  await i18n.changeLanguage(language);
  return render(
    <JotaiProvider>
      <GnoswapThemeProvider>
        <I18nextProvider i18n={i18n}>
          <RewardBreakdownTooltipContent
            label="Claimable"
            bucket={bucket}
            tokens={[usdc]}
            claim={{ targets: claimTargets, controls: claimControls }}
          />
        </I18nextProvider>
      </GnoswapThemeProvider>
    </JotaiProvider>,
  );
};

describe("RewardBreakdownTooltipContent labels", () => {
  it("names a claim button after its section, then its target and token", async () => {
    await renderIn("en");

    expect(screen.getByRole("button", { name: "Claim Swap Fees" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Claim Swap Fees Position #17" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Claim GNS Delegation Rewards USDC Protocol Fees" })).toBeInTheDocument();
  });

  it.each(Object.keys(wallets))("fills in every label and target name in %s", async language => {
    const { container } = await renderIn(language);

    // A key or placeholder missing from the locale would reach the screen as raw text.
    expect(container.textContent).not.toMatch(/overral|rewardBreakdown|\{\{/);
    expect(screen.getAllByRole("button")).toHaveLength(4 + 3 * 2);
    const [, , governance] = Array.from(container.querySelectorAll<HTMLElement>(".section"));
    const targets = governance.querySelector<HTMLElement>(".targets")!;
    const [emissionRow, protocolRow] = within(targets).getAllByRole("listitem");
    expect(protocolRow.querySelector(".content")).toHaveTextContent("USDC");
    expect(emissionRow.querySelector(".content")).not.toHaveTextContent("USDC");
  });
});
