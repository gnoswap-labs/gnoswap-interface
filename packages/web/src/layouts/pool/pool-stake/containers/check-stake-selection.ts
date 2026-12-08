import axios from "axios";
import type { PositionModel } from "@models/position/position-model";

export async function checkStakeSelection(
  selected: ReadonlyArray<Pick<PositionModel, "lpTokenId" | "poolPath">>,
  address: string,
  getPosition: (id: string) => Promise<PositionModel>,
) {
  const results = await Promise.allSettled(selected.map(position => getPosition(position.lpTokenId)));
  const invalid = new Set<string>();
  let unavailable = false;
  results.forEach((result, index) => {
    const { lpTokenId, poolPath } = selected[index];
    if (result.status === "rejected") {
      if (axios.isAxiosError(result.reason) && result.reason.response?.status === 404) invalid.add(lpTokenId);
      else unavailable = true;
      return;
    }
    const position = result.value;
    if (!position || position.lpTokenId !== lpTokenId || position.poolPath !== poolPath ||
      position.owner.toLowerCase() !== address.toLowerCase() || position.closed || position.staked) {
      invalid.add(lpTokenId);
    }
  });
  return { invalid, unavailable };
}
