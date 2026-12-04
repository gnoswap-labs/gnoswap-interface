import { NetworkClient } from "@common/clients/network-client";
import { LaunchpadRepositoryImpl } from "./launchpad-repository-impl";

function createRepository(get: jest.Mock) {
  return new LaunchpadRepositoryImpl({ get } as unknown as NetworkClient, null, null);
}

describe("LaunchpadRepositoryImpl.getLaunchpadParticipationInfos", () => {
  it.each([
    ["an empty list", { participationInfos: [] }],
    ["a null list", { participationInfos: null }],
    ["an absent list", {}],
  ])("reports %s as no deposits", async (_, data) => {
    const get = jest.fn().mockResolvedValue({ status: 200, message: "OK", data: { data } });

    await expect(createRepository(get).getLaunchpadParticipationInfos("project", "g1account")).resolves.toEqual({
      participationInfos: [],
    });
  });

  it("propagates a failed request instead of reporting no deposits", async () => {
    const get = jest.fn().mockRejectedValue(new Error("Network Error"));

    await expect(createRepository(get).getLaunchpadParticipationInfos("project", "g1account")).rejects.toThrow(
      "Network Error",
    );
  });

  it.each([
    ["has no data", { status: 200, message: "OK", data: {} }],
    ["has a malformed list", { status: 200, message: "OK", data: { data: { participationInfos: "none" } } }],
  ])("rejects a successful response that %s instead of reporting no deposits", async (_, response) => {
    const get = jest.fn().mockResolvedValue(response);

    await expect(createRepository(get).getLaunchpadParticipationInfos("project", "g1account")).rejects.toThrow(
      "Invalid launchpad participation response",
    );
  });
});
