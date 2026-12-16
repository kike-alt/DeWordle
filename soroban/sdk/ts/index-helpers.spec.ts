import { describe, expect, it } from "vitest";
import {
  SDK_VERSION,
  decodeError,
  deserializeWalletState,
  getNetworkPassphrase,
  serializeWalletState,
  verifyContractCompat,
} from "./index";

const address = `G${"A".repeat(55)}`;
const meta = (minSdkVersion: string) => ({ version: 1, abiHash: "", minSdkVersion });

describe("public helpers", () => {
  it("returns the four network passphrases and rejects others", () => {
    expect(getNetworkPassphrase("testnet")).toBe("Test SDF Network ; September 2015");
    expect(getNetworkPassphrase("mainnet")).toBe("Public Global Stellar Network ; September 2015");
    expect(getNetworkPassphrase("futurenet")).toBe("Test SDF Future Network ; October 2022");
    expect(getNetworkPassphrase("standalone")).toBe("Standalone Network ; February 2017");
    expect(getNetworkPassphrase("standalone", "custom")).toBe("custom");
    expect(() => getNetworkPassphrase("nope" as never)).toThrow(/Unknown network/);
  });

  it("round-trips wallet state and returns null for bad input", () => {
    const state = { network: "testnet" as const, address };
    expect(deserializeWalletState(serializeWalletState(state))).toEqual(state);
    expect(deserializeWalletState("{oops")).toBeNull();
    expect(deserializeWalletState(JSON.stringify({ network: "testnet" }))).toBeNull();
  });

  it("grades compatibility", () => {
    expect(verifyContractCompat(meta(SDK_VERSION)).status).toBe("compatible");
    expect(verifyContractCompat(meta("0.1.0"), "0.2.0").status).toBe("warn");
    expect(verifyContractCompat(meta("0.2.0"), "0.1.0").status).toBe("incompatible");
  });

  it("exports the error helpers", () => {
    expect(decodeError("rewards", 1)).toBe("No rewards available to claim.");
  });
});
