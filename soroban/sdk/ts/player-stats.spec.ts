import { nativeToScVal } from "@stellar/stellar-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RewardsClient } from "./rewards-client";
import { CONTRACT_IDS, SOURCE_KEY, TESTNET, resetRpcMocks, rpc, simulationSuccess } from "./testing/rpc-mock";

vi.mock("@stellar/stellar-sdk/rpc", async (importOriginal) =>
  (await import("./testing/rpc-mock")).withMockedRpc(await importOriginal<Record<string, unknown>>()),
);

const opts = { skipCompatibilityCheck: true };

beforeEach(() => resetRpcMocks());

describe("getPlayerStatsSafe", () => {
  const client = () => new RewardsClient(CONTRACT_IDS.rewards, TESTNET, opts);

  it("returns zeroed stats when there is no entry", async () => {
    rpc.simulateTransaction.mockResolvedValueOnce({ id: "1", latestLedger: 1, error: "Error(Contract, #2)" });
    await expect(client().getPlayerStatsSafe(SOURCE_KEY)).resolves.toEqual({ gamesWon: 0, tokensEarned: 0n, rank: 0 });
  });

  it("propagates transport errors", async () => {
    rpc.simulateTransaction.mockRejectedValue(new Error("socket hang up"));
    await expect(client().getPlayerStatsSafe(SOURCE_KEY)).rejects.toThrow("socket hang up");
  });
});
