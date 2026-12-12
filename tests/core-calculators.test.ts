// @vitest-environment happy-dom
/* Shared core, step 1: speed and size, percent, subnets, time zones. Each is worked out, never stored or guessed, and a
   question it can't settle is said so. */
import { it, expect, beforeEach } from 'vitest';
import { percentOf } from '../src/percent';
import { zoneAnswer, placeZone, offsetAt } from '../src/zones';
import { createMindBot } from '../src/index';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
const WINTER = new Date('2026-12-12T20:00:00Z'), SUMMER = new Date('2026-07-01T16:00:00Z');

it('percent: change, share, from a share, raised or lowered, before a discount', () => {
  expect(percentOf('percent change from 80 to 100')).toMatch(/rise of 25%/);
  expect(percentOf('% decrease from 200 to 150')).toMatch(/fall of 25%/);
  expect(percentOf('what percent is 30 of 120')).toMatch(/30 is 25% of 120/);
  expect(percentOf('45 out of 60 as a percentage')).toMatch(/75%/);
  expect(percentOf('30 is 20% of what')).toMatch(/of 150/);
  expect(percentOf('increase 80 by 15%')).toMatch(/is 92/);
  expect(percentOf('decrease 200 by 10 percent')).toMatch(/is 180/);
  expect(percentOf('after 20% off it is 40, what was it before')).toMatch(/was 50/);
  expect(percentOf('1,250 is what percent of 5,000')).toMatch(/25%/);
});

it('percent: what cannot be worked out is said, not guessed', () => {
  expect(percentOf('percent change from 0 to 10')).toMatch(/can't be a percent/);
  expect(percentOf('what percent is 5 of 0')).toMatch(/can't be worked out/);
  expect(percentOf('what percent of my salary should I save')).toBeNull();
});

it('time zones: offsets with summer time, places by city, abbreviations that are unclear', () => {
  expect(placeZone('Toronto')).toEqual({ zone: 'America/Toronto', name: 'Toronto' });
  expect(placeZone('Ottawa')).toEqual({ zone: 'America/Toronto', name: 'Ottawa' });
  expect(placeZone('dhaka')).toEqual({ zone: 'Asia/Dhaka', name: 'Dhaka' });
  expect(placeZone('IST')).toMatchObject({ unclear: expect.stringMatching(/India/) });
  expect(placeZone('Narnia')).toBeNull();
  expect(offsetAt('America/Toronto', WINTER)).toBe(-300);
  expect(offsetAt('America/Toronto', SUMMER)).toBe(-240);
  expect(offsetAt('Asia/Dhaka', SUMMER)).toBe(360);
  expect(offsetAt('Asia/Kolkata', WINTER)).toBe(330);
});

it('time zones: the time there, the difference, and a time converted', () => {
  expect(zoneAnswer('what time is it in Dhaka?', WINTER)).toMatch(/December 13.*2:00 a\.m\..*UTC\+6/);
  expect(zoneAnswer('time difference between Toronto and Dhaka', WINTER)).toMatch(/11 hours behind/);
  expect(zoneAnswer('time difference between Toronto and Dhaka', SUMMER)).toMatch(/10 hours behind/);
  expect(zoneAnswer('3pm Toronto in Dhaka', WINTER)).toMatch(/2:00 a\.m\. in Dhaka/);
  expect(zoneAnswer('3pm Toronto in Dhaka', SUMMER)).toMatch(/1:00 a\.m\. in Dhaka/);
  expect(zoneAnswer('what is the UTC offset of Toronto', WINTER)).toMatch(/UTC−5 now, UTC−4/);
  expect(zoneAnswer('time difference between Delhi and Dhaka', WINTER)).toMatch(/30 minutes behind/);
  expect(zoneAnswer('what time is it in Narnia', WINTER)).toBeNull();
});

it('in a conversation: speed and size, subnets, percent and time, each with its working', async () => {
  const bot = createMindBot({ space: 'core-calc', autoStudy: false });
  const src = { docs: async () => [], attached: [], model: false, now: WINTER } as never;
  const say = async (q: string) => ((await bot.respond(q, src)) as { text: string }).text;
  expect(await say('convert 100 Mbps to MB/s')).toMatch(/12\.5 MB\/s/);
  expect(await say('how long to move 4 GB at 50 Mbps')).toMatch(/10 minutes 40 seconds/);
  expect(await say('is 10.1.2.3 in 10.1.0.0/16')).toMatch(/^Yes/);
  expect(await say('how many hosts in a /27')).toMatch(/30 usable/);
  expect(await say('percent change from 80 to 100')).toMatch(/25%/);
  expect(await say('what time is it in Dhaka')).toMatch(/UTC\+6/);
  expect(await say('what time is it in Narnia')).not.toMatch(/Narnia it is/);
});
