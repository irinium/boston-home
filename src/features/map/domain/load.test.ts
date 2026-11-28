import { listing } from '../../../../test/fixtures';
import type { ListingSummary } from '@/lib/types';

import { CARD_BATCH, loadCards, loadMapPoints, MAP_LIMIT, mapFilters } from './load';

const bounds = { south: 1, west: 2, north: 3, east: 4 };

function memoryStore(initial: ListingSummary[] = []) {
  const items = new Map(initial.map((i) => [i.id, i]));
  return {
    put: jest.fn((list: ListingSummary[]) => list.forEach((i) => items.set(i.id, i))),
    get: (id: string) => items.get(id),
  };
}

it('drops paging and sorting from the filters', () => {
  expect(mapFilters({ country: 'IT', offset: 40, sort: 'nearest', noPets: true })).toEqual({ country: 'IT', noPets: true });
});

it('loads the points in view and reports whether the area was capped', async () => {
  const source = jest.fn(async () => [{ id: 'a', latitude: 1, longitude: 2 }]);
  expect(await loadMapPoints(source, bounds, { country: 'PT', offset: 20 })).toEqual({
    points: [{ id: 'a', latitude: 1, longitude: 2 }],
    capped: false,
  });
  expect(source).toHaveBeenCalledWith(bounds, { country: 'PT' });

  source.mockResolvedValueOnce(Array.from({ length: MAP_LIMIT }, (_, i) => ({ id: `l${i}`, latitude: 1, longitude: 1 })));
  expect((await loadMapPoints(source, bounds, {})).capped).toBe(true);
});

it('loads only the cards it does not have, and keeps the order of the points', async () => {
  const store = memoryStore([listing({ id: 'b' })]);
  const cards = jest.fn(async () => [listing({ id: 'a' }), listing({ id: 'c' })]);
  const result = await loadCards({ cards, store }, ['c', 'b', 'a', 'gone'], { lat: 41.9, lng: 12.5, country: 'IT' });
  expect(cards).toHaveBeenCalledWith(['c', 'a', 'gone'], { lat: 41.9, lng: 12.5 });
  expect(result.map((i) => i.id)).toEqual(['c', 'b', 'a']);
});

it('asks for nothing when every card is cached, and at most one batch otherwise', async () => {
  const cards = jest.fn(async (_ids: string[]) => [] as ListingSummary[]);
  await loadCards({ cards, store: memoryStore([listing({ id: 'a' })]) }, ['a'], {});
  expect(cards).not.toHaveBeenCalled();

  const many = Array.from({ length: CARD_BATCH + 5 }, (_, i) => `id${i}`);
  await loadCards({ cards, store: memoryStore() }, many, {});
  expect(cards.mock.calls[0][0]).toHaveLength(CARD_BATCH);
});
