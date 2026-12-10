import { fireEvent, render, screen } from "@testing-library/react";
import GnoswapThemeProvider from "@providers/gnoswap-theme-provider/GnoswapThemeProvider";
import type { PoolPositionModel } from "@models/position/pool-position-model";
import StakePosition from "./StakePosition";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@components/common/video-guide-trigger/VideoGuideTrigger", () => () => null);
jest.mock("./select-liquidity/select-liquidity-list/select-lilquidity-list-item/SelectLiquidityListItem", () => () => null);
jest.mock("./select-stake-result/SelectStakeResult", () => ({ positions }: { positions: PoolPositionModel[] }) => (
  <div data-testid="selection">{positions.map(position => position.lpTokenId).join(",")}</div>
));

const position = { id: 21, lpTokenId: "21" } as PoolPositionModel;
const props = {
  unstakedPositions: [],
  selectedPositions: [position],
  checkedList: ["21"],
  onCheckedItem: jest.fn(),
  onCheckedAll: jest.fn(),
  checkedAll: false,
  submitPosition: jest.fn(),
  isEmpty: false,
  isLoading: false,
  isError: false,
  onRetry: jest.fn(),
  isSelectingAll: false,
  connected: true,
  currentPage: 1,
  totalPages: 3,
  onPageChange: jest.fn(),
  onOpenVideoGuide: jest.fn(),
};

it("renders numbered navigation while an off-page selection remains actionable", () => {
  render(<GnoswapThemeProvider><StakePosition {...props} /></GnoswapThemeProvider>);
  expect(screen.getByTestId("selection")).toHaveTextContent("21");
  fireEvent.click(screen.getByRole("button", { name: "2" }));
  expect(props.onPageChange).toHaveBeenCalledWith(2);
  fireEvent.click(screen.getByRole("button", { name: "StakePosition:title" }));
  expect(props.submitPosition).toHaveBeenCalledTimes(1);
});

it("disables pagination and submission while Select All is loading", () => {
  render(<GnoswapThemeProvider><StakePosition {...props} isSelectingAll /></GnoswapThemeProvider>);
  expect(screen.getByRole("button", { name: "2" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "StakePosition:title" })).toBeDisabled();
});

it("offers a retry when positions or their pools could not be loaded", () => {
  render(<GnoswapThemeProvider><StakePosition {...props} isError /></GnoswapThemeProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Modal:connectWallet.tryAgain" }));
  expect(props.onRetry).toHaveBeenCalledTimes(1);
});
