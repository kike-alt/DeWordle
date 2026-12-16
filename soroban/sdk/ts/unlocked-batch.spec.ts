import { nativeToScVal } from "@stellar/stellar-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AchievementsClient } from "./achievements-client";
import { CONTRACT_IDS, SOURCE_KEY, TESTNET, resetRpcMocks, rpc, simulationSuccess } from "./testing/rpc-mock";

vi.mock("@stellar/stellar-sdk/rpc", async (importOriginal) =>
  (await import("./testing/rpc-mock")).withMockedRpc(await importOriginal<Record<string, unknown>>()),
);

const opts = { skipCompatibilityCheck: true };

beforeEach(() => resetRpcMocks());

describe("getUnlockedBatch", () => {
  const client = () => new AchievementsClient(CONTRACT_IDS.achievements, TESTNET, opts);

  it("maps every requested id", async () => {
    rpc.simulateTransaction
      .mockResolvedValueOnce(simulationSuccess(nativeToScVal(1)))
      .mockResolvedValueOnce(simulationSuccess(nativeToScVal(null)));
    await expect(client().getUnlockedBatch(SOURCE_KEY, ["first", "second"])).resolves.toEqual({
      first: true,
      second: false,
    });
  });

  it("returns an empty map without calling RPC", async () => {
    await expect(client().getUnlockedBatch(SOURCE_KEY, [])).resolves.toEqual({});
    expect(rpc.simulateTransaction).not.toHaveBeenCalled();
  });
});
