import { AmountConverter } from "@services/converters/common/amount";

import { GNS_TOKEN, XGNS_TOKEN } from "@common/values/token-constant";
import { DashboardTokenResponse, GovernanceOverviewResponse } from "@repositories/dashboard";
import { DEFAULT_DASHBOARD_TOKEN_INFO } from "@common/values/default-object/explore-dashboard/dashboard-token-info";
import { ActivityData, emptyToken } from "@repositories/activity/responses/activity-responses";
import { DEFAULT_GOVERNANCE_OVERVIEW_INFO } from "@common/values/default-object/explore-dashboard/governance-overview-info";

type ConvertedGovernanceOverview = Omit<GovernanceOverviewResponse, "totalDelegated" | "xgnsTotalSupply"> & {
  totalDelegated: string | null;
  xgnsTotalSupply: string | null;
};

/**
 * Utility class responsible for converting dashboard token data
 * Converts raw GNS token amounts from API responses to display format
 */
export class ExploreDashboardConverter {
  /**
   * Convert raw dashboard token data to display format
   * Converts all GNS-related amounts using AmountConverter while preserving price fields
   *
   * @param data - raw dashboard token response from API (can be null/undefined)
   * @returns dashboard token data with converted GNS amounts (default values if input is invalid)
   */
  static convertDashboardToken(data: DashboardTokenResponse | null | undefined): DashboardTokenResponse {
    if (!data) {
      return DEFAULT_DASHBOARD_TOKEN_INFO;
    }

    return {
      ...data,
      gnsCirculatingSupply: AmountConverter.convertSingle(GNS_TOKEN, data.gnsCirculatingSupply),
      gnsDailyBlockEmissions: AmountConverter.convertSingle(GNS_TOKEN, data.gnsDailyBlockEmissions),
      gnsMaxSupply: AmountConverter.convertSingle(GNS_TOKEN, data.gnsMaxSupply),
      gnsTotalStaked: AmountConverter.convertSingle(GNS_TOKEN, data.gnsTotalStaked),
    };
  }

  /**
   * Convert raw governance token amounts without rounding through a number.
   * An unsafe JSON number has already lost precision and cannot be recovered.
   */
  static convertGovernanceOverview(data: GovernanceOverviewResponse | null): ConvertedGovernanceOverview {
    if (!data) {
      data = DEFAULT_GOVERNANCE_OVERVIEW_INFO;
    }

    return {
      ...data,
      totalDelegated: this.convertGovernanceAmount(data.totalDelegated),
      xgnsTotalSupply: this.convertGovernanceAmount(data.xgnsTotalSupply),
    };
  }

  /**
   * Convert dashboard activity list with token amounts to display format
   * Converts raw token amounts for both tokenA and tokenB in each activity using their respective token models
   *
   * @param activityList - array of activity data from API (can be null/undefined)
   * @returns array of activity data with converted token amounts (empty array if input is invalid)
   */
  static convertDashboardActivityList(activityList: ActivityData[] | null | undefined): ActivityData[] {
    if (!activityList) return [];

    return [...activityList].map((activity: ActivityData) => {
      return {
        ...activity,
        tokenAAmount: AmountConverter.convertSingle(activity.tokenA, activity.tokenAAmount),
        tokenBAmount: AmountConverter.convertSingle(activity.tokenB ?? emptyToken, activity.tokenBAmount),
      };
    });
  }

  private static convertGovernanceAmount(value: string | number): string | null {
    if (typeof value === "number" && !Number.isSafeInteger(value)) return null;
    return AmountConverter.convertSingle(XGNS_TOKEN, value);
  }
}
