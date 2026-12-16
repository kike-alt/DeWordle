import { BadRequestException } from '@nestjs/common';
import { SessionAnalyticsService } from './analytics.module';

const range = {
  from: '2026-01-01T00:00:00.000Z',
  to: '2026-02-01T00:00:00.000Z',
};

describe('SessionAnalyticsService', () => {
  let createQueryBuilder: jest.Mock;
  let service: SessionAnalyticsService;

  beforeEach(() => {
    jest.useFakeTimers();
    createQueryBuilder = jest.fn(() => {
      const builder: Record<string, jest.Mock> = {};
      for (const method of [
        'where', 'andWhere', 'innerJoin', 'leftJoin', 'select', 'addSelect', 'groupBy', 'orderBy',
      ]) {
        builder[method] = jest.fn(() => builder);
      }
      builder.getCount = jest.fn().mockResolvedValue(0);
      builder.getRawMany = jest.fn().mockResolvedValue([]);
      return builder;
    });
    service = new SessionAnalyticsService({ createQueryBuilder } as never);
  });

  afterEach(() => jest.useRealTimers());

  it('serves repeat calls from cache and recomputes after ten minutes', async () => {
    await service.getSummary(range);
    const firstRun = createQueryBuilder.mock.calls.length;

    jest.advanceTimersByTime(9 * 60 * 1000);
    await service.getSummary(range);
    expect(createQueryBuilder).toHaveBeenCalledTimes(firstRun);

    jest.advanceTimersByTime(2 * 60 * 1000);
    await service.getSummary(range);
    expect(createQueryBuilder).toHaveBeenCalledTimes(firstRun * 2);
  });

  it('rejects a range where from is after to', async () => {
    await expect(
      service.getSummary({ from: range.to, to: range.from }),
    ).rejects.toThrow(BadRequestException);
  });
});
