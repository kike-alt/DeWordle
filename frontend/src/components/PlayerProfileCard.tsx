"use client";

import { useEffect, useRef, useState } from "react";

export interface PlayerStats {
  gamesPlayed: number;
  wins: number;
  currentStreak: number;
  bestStreak: number;
}

function hash(address: string): number[] {
  let h = 2166136261;
  const out: number[] = [];
  for (let i = 0; i < 15; i++) {
    for (let j = 0; j < address.length; j++) {
      h = Math.imul(h ^ (address.charCodeAt(j) + i), 16777619) >>> 0;
    }
    out.push(h);
  }
  return out;
}

/** Deterministic 5x5 mirrored identicon derived from the wallet address. */
export function Identicon({ address, size = 64 }: { address: string; size?: number }) {
  const bits = hash(address);
  const hue = bits[0] % 360;
  const cells: Array<[number, number]> = [];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      if (bits[1 + y * 3 + x] % 2 === 0) {
        cells.push([x, y]);
        if (x < 2) cells.push([4 - x, y]);
      }
    }
  }
  return (
    <svg
      role="img"
      aria-label="Wallet identicon"
      width={size}
      height={size}
      viewBox="0 0 5 5"
      className="rounded-full bg-white/10"
    >
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={`hsl(${hue} 70% 55%)`} />
      ))}
    </svg>
  );
}

export function shortenAddress(address: string): string {
  return address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address;
}

export function PlayerProfileCard({ address, stats }: { address: string; stats: PlayerStats }) {
  const winRate = stats.gamesPlayed > 0 ? Math.round((stats.wins / stats.gamesPlayed) * 100) : 0;
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(address);
    } catch {
      // Clipboard access may be blocked; still show transient feedback.
    }
    setCopied(true);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section aria-label="Player profile" className="flex w-64 flex-col items-center gap-3 text-white">
      <Identicon address={address} />
      <div className="flex items-center gap-1.5">
        <p className="font-mono text-sm" title={address}>{shortenAddress(address)}</p>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy wallet address"
          title={copied ? "Copied" : "Copy wallet address"}
          className={`inline-flex h-6 w-6 items-center justify-center rounded text-xs transition-colors focus:outline-none focus:ring-2 focus:ring-white/60 ${
            copied ? "text-green-400" : "text-gray-300 hover:text-white"
          }`}
        >
          {copied ? (
            <span aria-hidden="true">✓</span>
          ) : (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="9" y="9" width="11" height="11" rx="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          )}
        </button>
      </div>
      <dl className="grid w-full grid-cols-2 gap-2 text-center text-sm">
        <div><dt className="text-gray-400">Games</dt><dd>{stats.gamesPlayed}</dd></div>
        <div><dt className="text-gray-400">Win rate</dt><dd>{winRate}%</dd></div>
        <div><dt className="text-gray-400">Streak</dt><dd>{stats.currentStreak}</dd></div>
        <div><dt className="text-gray-400">Best</dt><dd>{stats.bestStreak}</dd></div>
      </dl>
    </section>
  );
}
