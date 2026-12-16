import { MatchStatus } from './entities/match.entity';
import { MatchmakingService } from './matchmaking.module';

describe('MatchmakingService', () => {
  let save: jest.Mock;
  let service: MatchmakingService;

  // computeSkillScore(winRate, 6) is winRate * 100.
  const player = (playerId: number, winRate: number) => ({
    playerId,
    winRate,
    avgAttempts: 6,
  });

  beforeEach(() => {
    jest.useFakeTimers();
    save = jest.fn(async (match) => ({ id: 1, ...match }));
    service = new MatchmakingService(
      { create: (value: unknown) => value, save } as never,
      { getRandomWord: jest.fn().mockResolvedValue({ word: 'CRANE' }) } as never,
      { emit: jest.fn() } as never,
    );
  });

  afterEach(() => jest.useRealTimers());

  it('pairs players within tolerance into one match', async () => {
    await service.enqueue(player(1, 0.5));
    const result = await service.enqueue(player(2, 0.7));
    expect(result.status).toBe('matched');
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ player1Id: 1, player2Id: 2, status: MatchStatus.ACTIVE }),
    );
    expect(jest.getTimerCount()).toBe(0);
  });

  it('keeps players outside tolerance apart', async () => {
    await service.enqueue(player(1, 0.2));
    const result = await service.enqueue(player(2, 0.9));
    expect(result.status).toBe('queued');
    expect(save).not.toHaveBeenCalled();
  });

  it('creates a solo match after 30 seconds', async () => {
    await service.enqueue(player(1, 0.5));
    await jest.advanceTimersByTimeAsync(30_000);
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ player1Id: 1, player2Id: null, status: MatchStatus.SOLO }),
    );
  });

  it('clears timers on destroy', async () => {
    await service.enqueue(player(1, 0.5));
    service.onModuleDestroy();
    expect(jest.getTimerCount()).toBe(0);
  });
});
