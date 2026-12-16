import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchActiveSession } from "@/lib/session-sync";
import { useSessionSync } from "./useSessionSync";

vi.mock("@/lib/session-sync", () => ({
  fetchActiveSession: vi.fn().mockResolvedValue(null),
  pushSessionState: vi.fn(),
  resolveConflict: vi.fn().mockReturnValue(null),
}));

const fetchMock = vi.mocked(fetchActiveSession);
const render = () =>
  renderHook(() => useSessionSync({ local: null, onRemoteState: vi.fn(), intervalMs: 1000 }));
const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe("useSessionSync polling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("polls at the interval and stops on unmount", async () => {
    const { unmount } = render();
    await tick(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await tick(2000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    await tick(2000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("pauses while offline", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render();
    await tick(3000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("pauses while the tab is hidden", async () => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    render();
    await tick(3000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
