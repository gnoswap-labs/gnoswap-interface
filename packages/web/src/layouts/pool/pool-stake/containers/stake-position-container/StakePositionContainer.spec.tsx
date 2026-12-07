import { fireEvent, render, screen } from "@testing-library/react";
import type StakePosition from "../../components/stake-position/StakePosition";
import StakePositionContainer from "./StakePositionContainer";

const positions = [
  { id: 1, poolPath: "pool", staked: false },
  { id: 2, poolPath: "pool", staked: false },
  { id: 3, poolPath: "other", staked: false },
  { id: 4, poolPath: "pool", staked: true },
];
let mockId: string | null;
let mockPositions: typeof positions;
let mockConnected: boolean;
let mockFetched: boolean;
const mockOpenModal = jest.fn();
jest.mock("@hooks/common/use-custom-router", () => () => ({ getPoolPath: () => "pool", getPositionId: () => mockId }));
jest.mock("@hooks/wallet/data/use-wallet", () => ({
  useWallet: () => ({ connected: mockConnected, account: mockConnected ? { address: "wallet" } : null }),
}));
jest.mock("@hooks/pool/data/use-position-data", () => ({
  usePositionData: () => ({ positions: mockPositions, isFetchedPosition: mockFetched }),
}));
jest.mock("@services/converters/position", () => ({ PositionConverter: { convertPositions: (value: unknown) => value } }));
jest.mock("@hooks/pool/ui/use-stake-position-modal", () => ({
  useStakePositionModal: ({ selectedIds }: { selectedIds: number[] }) => ({ openModal: () => mockOpenModal(selectedIds) }),
}));
jest.mock("../../components/stake-position/StakePosition", () => function MockStakePosition(props: React.ComponentProps<typeof StakePosition>) {
  return (
  <>
    {props.unstakedPositions.map(({ id }) => (
      <input key={id} aria-label={String(id)} type="checkbox" checked={props.checkedList.includes(id)}
        onChange={event => props.onCheckedItem(event.target.checked, id)} />
    ))}
    <button onClick={() => props.onCheckedAll(!props.checkedAll)}>All</button>
    <button onClick={props.submitPosition}>Stake</button>
  </>
  );
});

function enter(id: string | null, initial = { connected: true, fetched: false, positions: [] as typeof positions }) {
  mockId = id;
  mockPositions = initial.positions;
  mockConnected = initial.connected;
  mockFetched = initial.fetched;
  const page = () => <StakePositionContainer onOpenVideoGuide={jest.fn()} />;
  const { rerender } = render(page());
  const deliverPositions = () => {
    mockConnected = true;
    mockFetched = true;
    mockPositions = [...positions];
    rerender(page());
  };
  deliverPositions();
  return deliverPositions;
}

it.each([
  ["a delayed response", { connected: true, fetched: false, positions: [] }],
  ["a settled empty result before wallet connection", { connected: false, fetched: true, positions: [] }],
  ["a cached list missing the target", { connected: true, fetched: true, positions: [positions[0]] }],
] as const)("selects after %s without undoing a later uncheck", (_, initial) => {
  const refetch = enter("2", { ...initial, positions: [...initial.positions] });
  expect(screen.getByLabelText("1")).not.toBeChecked();
  expect(screen.getByLabelText("2")).toBeChecked();
  fireEvent.click(screen.getByLabelText("2"));
  refetch();
  expect(screen.getByLabelText("2")).not.toBeChecked();
});

it.each([null, "3", "4"])("does not preselect for %s and submits manual selections", id => {
  enter(id);
  expect(screen.getByLabelText("1")).not.toBeChecked();
  expect(screen.getByLabelText("2")).not.toBeChecked();
  fireEvent.click(screen.getByLabelText("1"));
  fireEvent.click(screen.getByText("Stake"));
  expect(mockOpenModal).toHaveBeenLastCalledWith([1]);
  fireEvent.click(screen.getByText("All"));
  fireEvent.click(screen.getByText("Stake"));
  expect(mockOpenModal).toHaveBeenLastCalledWith([1, 2]);
});
