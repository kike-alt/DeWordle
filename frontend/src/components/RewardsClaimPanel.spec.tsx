import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RewardsClaimPanel } from "./RewardsClaimPanel";

const wallet = vi.hoisted(() => ({ connected: true, readOnly: false, ensureConnected: vi.fn() }));
vi.mock("@/hooks/useStellarWallet", () => ({ useStellarWallet: () => wallet }));
vi.mock("@/components/TxStatusTimeline", () => ({ TxStatusTimeline: () => null }));

const reward = (amount: string) => [{ id: "r1", label: "Daily win", amount, status: "claimable" as const }];
const button = () => screen.getByRole("button", { name: "Claim" }) as HTMLButtonElement;

describe("RewardsClaimPanel", () => {
  beforeEach(() => wallet.ensureConnected.mockReset());

  it("disables Claim for a zero balance", () => {
    render(<RewardsClaimPanel rewards={reward("0 WRD")} />);
    expect(button().disabled).toBe(true);
  });

  it("calls the transaction and disables Claim while pending", () => {
    wallet.ensureConnected.mockReturnValue(new Promise(() => {}));
    render(<RewardsClaimPanel rewards={reward("5 WRD")} />);
    expect(button().disabled).toBe(false);
    fireEvent.click(button());
    expect(wallet.ensureConnected).toHaveBeenCalled();
    expect(button().disabled).toBe(true);
  });

  it("shows an alert when the claim rejects", async () => {
    wallet.ensureConnected.mockRejectedValue(new Error("rejected"));
    render(<RewardsClaimPanel rewards={reward("5 WRD")} />);
    fireEvent.click(button());
    expect((await screen.findByRole("alert")).textContent).toMatch(/claim failed/i);
  });
});
