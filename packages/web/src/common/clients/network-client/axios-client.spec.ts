import axios from "axios";

import { AxiosClient } from "./axios-client";

jest.mock("axios", () => ({ __esModule: true, default: { create: jest.fn() } }));

describe("AxiosClient response parser", () => {
  it("lets an individual POST parse its raw response before Axios rounds JSON numbers", async () => {
    const raw = "{\"amount\":9007199254740993}";
    const parser = jest.fn((text: string) => ({ raw: text }));
    const post = jest.fn(async (_url: string, _body: unknown, options: {
      responseType: string;
      transformResponse: ((text: string) => unknown)[];
    }) => ({
      status: 200,
      statusText: "OK",
      data: options.transformResponse[0](raw),
    }));
    (axios.create as jest.Mock).mockReturnValue({ post });

    const client = new AxiosClient();
    const result = await client.post({ url: "/route", body: {}, responseParser: parser });

    expect(post.mock.calls[0][2].responseType).toBe("text");
    expect(parser).toHaveBeenCalledWith(raw);
    expect(result.data).toEqual({ raw });
  });

  it("leaves ordinary POST response handling unchanged", async () => {
    const post = jest.fn().mockResolvedValue({
      status: 200,
      statusText: "OK",
      data: { count: 2 },
    });
    (axios.create as jest.Mock).mockReturnValue({ post });

    const result = await new AxiosClient().post({ url: "/other", body: {} });

    expect(post).toHaveBeenCalledWith("/other", {}, { headers: { "Content-Type": "application/json" } });
    expect(result.data).toEqual({ count: 2 });
  });
});
