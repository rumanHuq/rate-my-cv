import { describe, expect, it } from "vitest";
import { fetchCurrentKeyInfo } from "./key-info.ts";

const input = { origin: "http://localhost:3000", apiKey: "sk-or-test" };

describe("fetchCurrentKeyInfo (003 T006)", () => {
  it("normalizes a future Date expiry to an ISO string", async () => {
    const expiry = new Date("2030-01-01T00:00:00.000Z");
    const outcome = await fetchCurrentKeyInfo(input, {
      getKeyData: async () => ({ expiresAt: expiry }),
    });
    expect(outcome).toEqual({
      status: "ok",
      info: { expiresAt: "2030-01-01T00:00:00.000Z" },
    });
  });

  it("maps null/absent expiry to null (unbounded)", async () => {
    expect(
      await fetchCurrentKeyInfo(input, { getKeyData: async () => ({ expiresAt: null }) }),
    ).toEqual({ status: "ok", info: { expiresAt: null } });
    expect(await fetchCurrentKeyInfo(input, { getKeyData: async () => ({}) })).toEqual({
      status: "ok",
      info: { expiresAt: null },
    });
  });

  it("classifies HTTP 401 as auth_error", async () => {
    const err = Object.assign(new Error("Unauthorized"), {
      name: "UnauthorizedResponseError",
      statusCode: 401,
    });
    const outcome = await fetchCurrentKeyInfo(input, {
      getKeyData: async () => {
        throw err;
      },
    });
    expect(outcome).toEqual({ status: "auth_error" });
  });

  it("classifies network and 5xx failures as unavailable, never throwing", async () => {
    const serverErr = Object.assign(new Error("boom"), { statusCode: 500 });
    expect(
      await fetchCurrentKeyInfo(input, {
        getKeyData: async () => {
          throw serverErr;
        },
      }),
    ).toEqual({ status: "unavailable" });
    expect(
      await fetchCurrentKeyInfo(input, {
        getKeyData: async () => {
          throw new TypeError("fetch failed");
        },
      }),
    ).toEqual({ status: "unavailable" });
  });
});
