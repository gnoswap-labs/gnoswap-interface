import { useEffect, useState } from "react";

export const useRetainedPoolTotal = (filterKey: string, successfulTotal: number | undefined) => {
  const [lastTotal, setLastTotal] = useState<{ filterKey: string; total: number }>();

  useEffect(() => {
    if (successfulTotal !== undefined) {
      setLastTotal(previous =>
        previous?.filterKey === filterKey && previous.total === successfulTotal
          ? previous
          : { filterKey, total: successfulTotal },
      );
    }
  }, [filterKey, successfulTotal]);

  return successfulTotal ?? (lastTotal?.filterKey === filterKey ? lastTotal.total : 0);
};
