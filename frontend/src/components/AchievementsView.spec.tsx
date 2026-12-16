import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AchievementsView } from "./AchievementsView";

const wallet = vi.hoisted(() => ({ address: "GABC", readOnly: false, connect: vi.fn() }));
vi.mock("@/hooks/useStellarWallet", () => ({ useStellarWallet: () => wallet }));

function respond(achievements: object[], unlocked: number) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ achievements, total: achievements.length, unlocked }),
    }),
  );
}

const list = [
  { id: "a", name: "First win", state: "unlocked", unlockedAt: "2026-01-15T12:00:00Z" },
  { id: "b", name: "Streak", state: "pending" },
];

describe("AchievementsView", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("renders unlocked and locked entries with progress", async () => {
    respond(list, 1);
    render(<AchievementsView />);
    expect(await screen.findByText("First win")).toBeDefined();
    expect(screen.getByText(new Date(list[0].unlockedAt!).toLocaleDateString())).toBeDefined();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("1");
  });

  it("filters by state", async () => {
    respond(list, 1);
    render(<AchievementsView />);
    await screen.findByText("First win");
    fireEvent.click(screen.getByRole("button", { name: "locked" }));
    expect(screen.queryByText("First win")).toBeNull();
    expect(screen.getByText("Streak")).toBeDefined();
  });

  it("shows a fallback for an empty list", async () => {
    respond([], 0);
    render(<AchievementsView />);
    expect(await screen.findByText("No achievements to show yet.")).toBeDefined();
  });
});
