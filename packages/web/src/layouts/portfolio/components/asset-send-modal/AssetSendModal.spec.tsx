import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";

import { TokenModel } from "@models/token/token-model";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import { DEVICE_TYPE } from "@styles/media";

import AssetSendModal from "./AssetSendModal";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.mock("@hooks/common/use-esc-close-modal", () => jest.fn());

jest.mock("@hooks/common/use-gnoswap-context", () => ({
  useGnoswapContext: () => ({ transactionGasService: null }),
  useOptionalGnoswapContext: () => null,
}));

jest.mock("@hooks/wallet/ui/use-position-modal", () => ({
  usePositionModal: jest.fn(),
}));

jest.mock("@hooks/token/data/use-token-data", () => ({
  useTokenData: jest.fn(),
}));

jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: jest.fn(),
}));

jest.mock("@components/common/select-pair-button/SelectPairButton", () => ({
  __esModule: true,
  default: ({
    token,
    changeToken,
  }: {
    token: TokenModel | null;
    changeToken: (token: TokenModel) => void;
  }) => (
    <>
      <span>{token?.displaySymbol ?? "Select"}</span>
      <button onClick={() => changeToken(mockPickedToken)}>pick</button>
    </>
  ),
}));
let mockPickedToken!: TokenModel;

const { useTokenData } = jest.requireMock("@hooks/token/data/use-token-data") as {
  useTokenData: jest.Mock;
};
const { useWallet } = jest.requireMock("@hooks/wallet/data/use-wallet") as {
  useWallet: jest.Mock;
};

const validAddress = "g1sqaft388ruvsseu97r04w4rr4szxkh4nn6xpax";

const token: TokenModel = {
  chainId: "dev",
  createdAt: "2023-10-10T08:48:46+09:00",
  name: "Gnoswap",
  address: validAddress,
  path: "gno.land/r/gns",
  decimals: 4,
  symbol: "GNS",
  displaySymbol: "GNS",
  logoURI: "https://raw.githubusercontent.com/onbloc/gno-token-resource/main/grc20/images/gno_land_r_gns.svg",
  type: "GRC20",
  priceID: "gno.land/r/gns",
};

describe("AssetSendModal", () => {
  const renderModal = ({
    amount,
    balance = "10",
    handleSubmit = jest.fn(),
    withdrawInfo = token,
    changeToken = jest.fn(),
  }: {
    amount: string;
    balance?: string | null;
    handleSubmit?: jest.Mock;
    withdrawInfo?: TokenModel;
    changeToken?: jest.Mock;
  }) => {
    const setAmount = jest.fn();

    useTokenData.mockReturnValue({
      tokenPrices: {},
      displayBalanceStringMap: {
        [withdrawInfo.path]: balance,
      },
    });
    useWallet.mockReturnValue({
      account: {
        address: validAddress,
      },
    });

    const view = () => (
      <JotaiProvider>
        <GnoswapThemeProvider>
          <AssetSendModal
            amount={amount}
            setAmount={setAmount}
            isConfirm={false}
            breakpoint={DEVICE_TYPE.WEB}
            withdrawInfo={withdrawInfo}
            avgBlockTime={2.2}
            connected={true}
            close={jest.fn()}
            changeToken={changeToken}
            handleSubmit={handleSubmit}
            setIsConfirm={jest.fn()}
          />
        </GnoswapThemeProvider>
      </JotaiProvider>
    );
    const rendered = render(view());

    fireEvent.change(screen.getByPlaceholderText("Wallet:assetSendModal.enterAddr.input"), {
      target: { value: validAddress },
    });

    return { handleSubmit, setAmount, rerender: () => rendered.rerender(view()) };
  };

  it("disables send when the amount is below one raw token unit", () => {
    const { handleSubmit } = renderModal({ amount: "0.00001" });

    const button = screen.getByRole("button", { name: "Wallet:assetSendModal.btn.lowAmt" });

    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(handleSubmit).not.toHaveBeenCalled();
  });

  it("allows send when the amount equals one raw token unit", () => {
    const { handleSubmit } = renderModal({ amount: "0.0001" });

    const button = screen.getByRole("button", { name: "Wallet:assets.col.assetSend" });

    expect(button).not.toBeDisabled();
    fireEvent.click(button);
    expect(handleSubmit).toHaveBeenCalledWith("0.0001", validAddress);
  });

  it("disables sending while a switched wallet is pending, then uses its new balance", () => {
    const { handleSubmit, rerender } = renderModal({ amount: "2" });
    expect(screen.getByRole("button", { name: "Wallet:assets.col.assetSend" })).toBeEnabled();

    useWallet.mockReturnValue({ account: { address: "g1new" }, isSwitchNetwork: false });
    useTokenData.mockReturnValue({ tokenPrices: {}, displayBalanceStringMap: { [token.path]: null } });
    rerender();
    let button = screen.getByRole("button", { name: "Wallet:assets.col.assetSend" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(handleSubmit).not.toHaveBeenCalled();

    useTokenData.mockReturnValue({ tokenPrices: {}, displayBalanceStringMap: { [token.path]: "1" } });
    rerender();
    button = screen.getByRole("button", { name: "common:btn.insuffiBal" });
    expect(button).toBeDisabled();

    useTokenData.mockReturnValue({ tokenPrices: {}, displayBalanceStringMap: { [token.path]: "3" } });
    rerender();
    button = screen.getByRole("button", { name: "Wallet:assets.col.assetSend" });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(handleSubmit).toHaveBeenCalledWith("2", validAddress);
  });

  it.each([
    ["unsupported network", { account: { address: validAddress }, isSwitchNetwork: true }],
    ["disconnected account", { account: null, isSwitchNetwork: true }],
  ])("hides the balance and disables sending for %s", (_description, wallet) => {
    const { handleSubmit, rerender } = renderModal({ amount: "2" });
    expect(screen.getByRole("button", { name: "common:max" })).toBeInTheDocument();

    useWallet.mockReturnValue(wallet);
    rerender();

    expect(screen.queryByRole("button", { name: "common:max" })).not.toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Wallet:assets.col.assetSend" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(handleSubmit).not.toHaveBeenCalled();
  });

  it("does not use an alias balance when the selected token's balance is unavailable", () => {
    const selectedToken = { ...token, path: "selected", priceID: "shared" };
    const { handleSubmit, rerender } = renderModal({ amount: "2", withdrawInfo: selectedToken });
    useTokenData.mockReturnValue({
      tokenPrices: {},
      displayBalanceStringMap: { [selectedToken.path]: null, [selectedToken.priceID]: "100" },
    });
    rerender();

    expect(screen.queryByRole("button", { name: "common:max" })).not.toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Wallet:assets.col.assetSend" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(handleSubmit).not.toHaveBeenCalled();
  });

  it.each(["0", "0.000"])("shows a known zero balance (%s) without a MAX button", balance => {
    const { handleSubmit } = renderModal({ amount: "2", balance });

    expect(screen.getByText("0", { selector: ".balance-text" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "common:max" })).not.toBeInTheDocument();
    const button = screen.getByRole("button", { name: "common:btn.insuffiBal" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(handleSubmit).not.toHaveBeenCalled();
  });

  it("keeps an unavailable balance hidden without a MAX button", () => {
    const { handleSubmit } = renderModal({ amount: "2", balance: null });

    expect(screen.getByText("-", { selector: ".balance-text" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "common:max" })).not.toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Wallet:assets.col.assetSend" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(handleSubmit).not.toHaveBeenCalled();
  });

  it("does not round a large balance up when validating a send", () => {
    const { rerender } = renderModal({ amount: "900719925474.0994" });
    useTokenData.mockReturnValue({
      tokenPrices: {},
      displayBalanceStringMap: { [token.path]: "900719925474.0993" },
    });
    rerender();
    expect(screen.getByRole("button", { name: "common:btn.insuffiBal" })).toBeDisabled();
  });

  describe("token tradability", () => {
    const xgns: TokenModel = {
      ...token,
      path: "gno.land/r/gnoswap/gov/xgns.xGNS",
      symbol: "xGNS",
      displaySymbol: "xGNS",
      tradable: false,
    };
    const otherNonTradable: TokenModel = { ...token, path: "gno.land/r/test/ntd", tradable: false };

    it.each([xgns, otherNonTradable])("rejects a preselected non-tradable token ($path)", restrictedToken => {
      const { handleSubmit } = renderModal({ amount: "1", withdrawInfo: restrictedToken });

      expect(screen.getByText("Select")).toBeInTheDocument();
      const button = screen.getByRole("button", { name: "Wallet:assetSendModal.btn.selectToken" });
      expect(button).toBeDisabled();
      fireEvent.click(button);
      expect(handleSubmit).not.toHaveBeenCalled();
    });

    it("ignores stale non-tradable choices and accepts a tradable choice", () => {
      const changeToken = jest.fn();
      renderModal({ amount: "1", changeToken });

      mockPickedToken = xgns;
      fireEvent.click(screen.getByText("pick"));
      expect(changeToken).not.toHaveBeenCalled();

      mockPickedToken = otherNonTradable;
      fireEvent.click(screen.getByText("pick"));
      expect(changeToken).not.toHaveBeenCalled();

      mockPickedToken = { ...token, tradable: true };
      fireEvent.click(screen.getByText("pick"));
      expect(changeToken).toHaveBeenCalledWith(mockPickedToken);
    });

    it("still accepts tokens whose metadata does not specify tradability", () => {
      const { handleSubmit } = renderModal({ amount: "1", withdrawInfo: token });

      fireEvent.click(screen.getByRole("button", { name: "Wallet:assets.col.assetSend" }));
      expect(handleSubmit).toHaveBeenCalledWith("1", validAddress);
    });
  });

  it("compares and fills MAX using the exact available balance", async () => {
    const balance = "900719925474.0993";
    const { setAmount } = renderModal({ amount: "900719925474.0994", balance });
    expect(screen.getByRole("button", { name: "common:btn.insuffiBal" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "common:max" }));
    await waitFor(() => expect(setAmount).toHaveBeenCalledWith(balance));
  });
});
