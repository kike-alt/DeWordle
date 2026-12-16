import { Account, Keypair, StrKey, nativeToScVal, scValToNative, type xdr } from "@stellar/stellar-sdk";
import { Server } from "@stellar/stellar-sdk/rpc";
import type { ContractRegistry, SorobanNetworkConfig } from "./network";
import { resolveContractId } from "./registry";
import { CompatibilityGuard, type CompatibilityOptions } from "./contract-compat";
import { buildContractTx, simulateAndAssemble } from "./tx-builder";

const READ_ONLY_SOURCE_KEY = Keypair.fromRawEd25519Seed(Buffer.alloc(32)).publicKey();

export class AdminRegistryClient {
  private readonly server: Server;
  private readonly compat: CompatibilityGuard;

  constructor(
    private readonly contractId: string,
    private readonly network: SorobanNetworkConfig,
    compatibility?: CompatibilityOptions,
  ) {
    this.server = new Server(network.rpcUrl);
    this.compat = new CompatibilityGuard({
      contractName: "admin_registry",
      contractId,
      server: this.server,
      network,
      options: compatibility,
    });
  }

  static fromRegistry(
    network: SorobanNetworkConfig,
    registry: ContractRegistry,
    compatibility?: CompatibilityOptions,
  ) {
    return new AdminRegistryClient(resolveContractId(registry, "admin_registry"), network, compatibility);
  }

  async buildGetContractTx(sourcePublicKey: string, key: string) {
    await this.compat.ensure();
    const account = await this.server.getAccount(sourcePublicKey);
    const tx = await buildContractTx({
      server: this.server,
      source: account,
      network: this.network,
      contractId: this.contractId,
      method: "get_contract",
      args: [nativeToScVal(key, { type: "symbol" })],
    });

    return simulateAndAssemble({ server: this.server, tx });
  }

  /**
   * Resolves several registry keys in parallel. Unregistered keys map to null;
   * transport errors and malformed addresses reject.
   */
  async resolveAllContracts(keys: string[]): Promise<Record<string, string | null>> {
    await this.compat.ensure();
    const settled = await Promise.allSettled(keys.map((key) => this.readContract(key)));

    const resolved: Record<string, string | null> = {};
    settled.forEach((outcome, index) => {
      if (outcome.status === "fulfilled") {
        resolved[keys[index]] = outcome.value;
        return;
      }
      const message = outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason);
      // MissingContract (#4): the key is not registered.
      if (!/Error\(Contract,\s*#4\)/.test(message)) throw outcome.reason;
      resolved[keys[index]] = null;
    });
    return resolved;
  }

  private async readContract(key: string): Promise<string | null> {
    const tx = await buildContractTx({
      server: this.server,
      source: new Account(READ_ONLY_SOURCE_KEY, "0"),
      network: this.network,
      contractId: this.contractId,
      method: "get_contract",
      args: [nativeToScVal(key, { type: "symbol" })],
    });
    const { simulated } = await simulateAndAssemble({ server: this.server, tx });
    const retval = (simulated as { result?: { retval: xdr.ScVal } }).result?.retval;
    if (!retval) return null;
    const address = String(scValToNative(retval));
    if (!StrKey.isValidContract(address)) {
      throw new Error(`Registry returned an invalid contract address for "${key}": ${address}`);
    }
    return address;
  }
}
