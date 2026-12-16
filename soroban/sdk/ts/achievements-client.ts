import { Account, Address, Keypair, nativeToScVal, scValToNative, type xdr } from "@stellar/stellar-sdk";
import { Server } from "@stellar/stellar-sdk/rpc";
import type { ContractRegistry, SorobanNetworkConfig } from "./network";
import { resolveContractId } from "./registry";
import { CompatibilityGuard, type CompatibilityOptions } from "./contract-compat";
import { buildContractTx, simulateAndAssemble } from "./tx-builder";

const READ_ONLY_SOURCE_KEY = Keypair.fromRawEd25519Seed(Buffer.alloc(32)).publicKey();
const MAX_IN_FLIGHT = 5;

export class AchievementsClient {
  private readonly server: Server;
  private readonly compat: CompatibilityGuard;

  constructor(
    private readonly contractId: string,
    private readonly network: SorobanNetworkConfig,
    compatibility?: CompatibilityOptions,
  ) {
    this.server = new Server(network.rpcUrl);
    this.compat = new CompatibilityGuard({
      contractName: "achievements",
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
    return new AchievementsClient(resolveContractId(registry, "achievements"), network, compatibility);
  }

  async buildGetUnlockedTx(sourcePublicKey: string, achievementId: string) {
    await this.compat.ensure();
    const account = await this.server.getAccount(sourcePublicKey);
    const tx = await buildContractTx({
      server: this.server,
      source: account,
      network: this.network,
      contractId: this.contractId,
      method: "get_unlocked",
      args: [new Address(sourcePublicKey).toScVal(), nativeToScVal(achievementId, { type: "symbol" })],
    });

    return simulateAndAssemble({ server: this.server, tx });
  }

  /**
   * Unlock status for each requested id, with at most 5 simulations in flight.
   * Any failed lookup rejects the whole batch.
   */
  async getUnlockedBatch(player: string, ids: string[]): Promise<Record<string, boolean>> {
    const result: Record<string, boolean> = {};
    if (ids.length === 0) return result;
    await this.compat.ensure();

    const queue = [...new Set(ids)];
    const worker = async () => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        const tx = await buildContractTx({
          server: this.server,
          source: new Account(READ_ONLY_SOURCE_KEY, "0"),
          network: this.network,
          contractId: this.contractId,
          method: "get_unlocked",
          args: [new Address(player).toScVal(), nativeToScVal(id, { type: "symbol" })],
        });
        const { simulated } = await simulateAndAssemble({ server: this.server, tx });
        const retval = (simulated as { result?: { retval: xdr.ScVal } }).result?.retval;
        result[id] = retval ? scValToNative(retval) != null : false;
      }
    };
    await Promise.all(Array.from({ length: Math.min(MAX_IN_FLIGHT, queue.length) }, worker));
    return result;
  }
}
