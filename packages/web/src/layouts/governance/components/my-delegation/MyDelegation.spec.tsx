import { fireEvent, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";

import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import {
  ClaimableRewards,
  nullMyDelegatesInfo,
  nullMyDelegationInfo,
  nullMyUnDelegatesInfo,
} from "@repositories/governance";

import MyDelegation from "./MyDelegation";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock("@hooks/token/data/use-token-pricing", () => ({
  useTokenPricing: () => ({
    getTokenUSDPrice: () => null,
    isFetchedTokens: true,
    tokens: [{ path: "gns_path", symbol: "GNS", decimals: 6 }],
  }),
}));

jest.mock("@hooks/token/data/use-gnot-wugnot", () => ({
  useGnotToGnot: () => ({ getGnotPath: (token: unknown) => token }),
}));

jest.mock("./my-delegation-modals/MyDelegationDelegateModal", () => () => null);
jest.mock("./my-delegation-modals/MyDelegationUndelegateModal", () => () => null);

const renderWithRewards = (governance: ClaimableRewards[], launchpad: ClaimableRewards[]) => {
  const collectReward = jest.fn();
  render(
    <JotaiProvider>
      <GnoswapThemeProvider>
        <MyDelegation
          totalDelegatedAmount="0"
          myDelegationInfo={{
            ...nullMyDelegationInfo,
            claimableGovernanceRewards: governance,
            claimableLaunchpadRewards: launchpad,
          }}
          myDelegates={nullMyDelegatesInfo}
          myUnDelegates={nullMyUnDelegatesInfo}
          delegatees={[]}
          isLoadingCommon={false}
          isLoadingMyDelegation={false}
          isWalletConnected
          isOpenDelegateModal={false}
          setIsOpenDelegateModal={jest.fn()}
          connectWallet={jest.fn()}
          delegateGNS={jest.fn()}
          undelegateGNS={jest.fn()}
          collectUndelegated={jest.fn()}
          collectReward={collectReward}
        />
      </GnoswapThemeProvider>
    </JotaiProvider>,
  );
  return { collectReward, claimButton: screen.getByRole("button", { name: "Governance:myDel.reward.btn" }) };
};

describe("MyDelegation claim reward button", () => {
  it("is disabled and does not claim when every claimable reward amount is zero", () => {
    const { collectReward, claimButton } = renderWithRewards(
      [{ path: "gns_path", amount: "0", type: "EMISSION" }],
      [{ path: "gns_path", amount: "0", type: "PROTOCOL_FEE" }],
    );

    expect(claimButton).toBeDisabled();
    fireEvent.click(claimButton);
    expect(collectReward).not.toHaveBeenCalled();
  });

  it.each([
    ["governance emission", [{ path: "gns_path", amount: "1", type: "EMISSION" as const }], []],
    ["launchpad protocol fee", [], [{ path: "gns_path", amount: "1", type: "PROTOCOL_FEE" as const }]],
  ])("is enabled when only the %s reward is positive", (_, governance, launchpad) => {
    const { collectReward, claimButton } = renderWithRewards(governance, launchpad);

    expect(claimButton).toBeEnabled();
    fireEvent.click(claimButton);
    expect(collectReward).toHaveBeenCalledWith(expect.any(String), governance, launchpad);
  });
});
