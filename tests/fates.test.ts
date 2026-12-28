import { expect, it } from 'vitest';
import { fatesOf, scenesOf } from '../src/game/fates';

it('gives everyone what they deserve', () => {
  expect(fatesOf([3, 10])).toEqual(['star', 'homework']);
  expect(fatesOf([5, 10, 2])).toEqual(['warning', 'homework', 'star']);
  expect(fatesOf([5, 10, 2, 7])).toEqual(['warning', 'homework', 'star', 'chicken']);
  expect(fatesOf([1, 2, 3, 4, 5, 6])).toEqual(['star', 'warning', 'warning', 'warning', 'chicken', 'homework']);
  expect(fatesOf([8, 8, 3, 1])).toEqual(['homework', 'homework', 'chicken', 'star']); // both started it
  expect(fatesOf([0, 0, 0])).toEqual(['homework', 'homework', 'homework']);
  expect(scenesOf([3, 10]).map((s) => s.kind)).toEqual(['angry', 'homework', 'star']);
  expect(scenesOf([5, 10, 2, 7]).at(-1)!.to).toBeLessThan(16);
});
