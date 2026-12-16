"use client";

import { useState } from "react";

interface OfflineBannerProps {
  isOnline: boolean;
  pendingSyncCount?: number;
  onSyncNow?: () => void | Promise<void>;
}

export function OfflineBanner({
  isOnline,
  pendingSyncCount = 0,
  onSyncNow,
}: OfflineBannerProps) {
  const [isSyncing, setIsSyncing] = useState(false);
  if (isOnline && pendingSyncCount === 0) return null;

  const handleSyncNow = async () => {
    if (!onSyncNow || isSyncing) return;
    setIsSyncing(true);
    try {
      await onSyncNow();
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-black"
    >
      <span>
        {isOnline
          ? `Back online — syncing ${pendingSyncCount} game${pendingSyncCount === 1 ? "" : "s"}…`
          : "You're offline. You can keep playing; results will sync when you reconnect."}
      </span>
      {pendingSyncCount > 0 && (
        <span
          data-testid="pending-sync-badge"
          className="rounded-full bg-black/20 px-2 py-0.5 text-xs font-semibold"
        >
          {pendingSyncCount} session{pendingSyncCount === 1 ? "" : "s"} pending sync
        </span>
      )}
      {isOnline && pendingSyncCount > 0 && (
        <button
          type="button"
          onClick={handleSyncNow}
          disabled={isSyncing || !onSyncNow}
          className="shrink-0 rounded bg-black px-3 py-1 text-xs font-semibold text-amber-200 hover:bg-black/80 focus:outline-none focus:ring-2 focus:ring-black disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSyncing ? "Syncing…" : "Sync Now"}
        </button>
      )}
    </div>
  );
}
