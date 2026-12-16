import { nativeToScVal } from "@stellar/stellar-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminRegistryClient } from "./admin-registry-client";
import { CONTRACT_IDS, SOURCE_KEY, TESTNET, resetRpcMocks, rpc, simulationSuccess } from "./testing/rpc-mock";

vi.mock("@stellar/stellar-sdk/rpc", async (importOriginal) =>
  (await import("./testing/rpc-mock")).withMockedRpc(await importOriginal<Record<string, unknown>>()),
);

const opts = { skipCompatibilityCheck: true };

beforeEach(() => resetRpcMocks());

describe("resolveAllContracts", () => {
  it("returns null for a missing key without failing the batch", async () => {
    rpc.simulateTransaction
      .mockResolvedValueOnce(simulationSuccess(nativeToScVal(CONTRACT_IDS.core_game, { type: "address" })))
      .mockResolvedValueOnce({ id: "1", latestLedger: 1, error: "Error(Contract, #4)" });
    const client = new AdminRegistryClient(CONTRACT_IDS.admin_registry, TESTNET, opts);
    await expect(client.resolveAllContracts(["core_game", "rewards"])).resolves.toEqual({
      core_game: CONTRACT_IDS.core_game,
      rewards: null,
    });
  });
});
