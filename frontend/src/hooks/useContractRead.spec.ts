import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDayConfig } from "./useContractRead";
import { diagnoseRegistryMismatch, formatRegistryMismatchDiagnostics } from "@dewordle/soroban-sdk";

const getDayConfig = vi.hoisted(() => vi.fn());

vi.mock("@dewordle/soroban-sdk", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  NETWORKS: { testnet: {} },
  loadContractRegistry: vi.fn().mockResolvedValue({}),
  CoreGameClient: { fromRegistry: () => ({ getDayConfig }) },
}));
vi.mock("@/lib/performance/projection-timing", () => ({
  measureProjectionFetch: (_key: string, run: () => Promise<unknown>) => run(),
}));

describe("registry diagnostics helper", () => {
  it("describes a network mismatch with remediation guidance", () => {
    const diagnostics = diagnoseRegistryMismatch({
      expectedNetwork: "testnet",
      actualNetwork: "mainnet",
    });

    expect(diagnostics).toEqual({
      cause: "network_mismatch",
      expectedNetwork: "testnet",
      actualNetwork: "mainnet",
      remediation:
        "Load the registry for the active network or switch SOROBAN_NETWORK before resolving contract IDs.",
    });
    expect(formatRegistryMismatchDiagnostics(diagnostics!)).toContain("cause=network_mismatch");
  });
});

describe("useDayConfig", () => {
  beforeEach(() => getDayConfig.mockReset());

  it("goes through loading, keeps data while refetching and clears errors", async () => {
    getDayConfig.mockRejectedValueOnce(new Error("transient"));
    const { result } = renderHook(() => useDayConfig(1));
    await waitFor(() => expect(result.current.error).toBe("transient"));

    getDayConfig.mockResolvedValueOnce({ id: 1 });
    act(() => result.current.refetch());
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual({ id: 1 }));
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("ignores a result that arrives after unmount", async () => {
    let resolve: (value: unknown) => void = () => {};
    getDayConfig.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const { result, unmount } = renderHook(() => useDayConfig(1));
    await waitFor(() => expect(getDayConfig).toHaveBeenCalled());
    unmount();
    await act(async () => resolve({ id: 1 }));
    expect(result.current.data).toBeNull();
  });
});
