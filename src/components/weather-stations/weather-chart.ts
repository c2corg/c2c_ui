// The geometry of the weather charts (WeatherChart.vue): runs of values, days of France, paths
import { TIME_ZONE } from './weather-stations';

export type Sample = { time: number; value: number };
export type Series = (number | null)[];

const HOUR = 60 * 60 * 1000;

// the usual step between two times
export function cadence(times: number[]) {
  const steps = times
    .slice(1)
    .map((time, i) => time - times[i])
    .sort((a, b) => a - b);
  return steps.length ? steps[Math.floor(steps.length / 2)] : HOUR;
}

// the values as runs a line can join: a null ends a run, as a time missing does (a step longer than the usual one)
export function runs(times: number[], values: Series): Sample[][] {
  const maxStep = cadence(times) * 1.5;
  const result: Sample[][] = [];
  let run: Sample[] = [];
  times.forEach((time, i) => {
    const value = values[i];
    if (run.length && (value === null || value === undefined || time - run[run.length - 1].time > maxStep)) {
      result.push(run);
      run = [];
    }
    if (value !== null && value !== undefined) run.push({ time, value });
  });
  if (run.length) result.push(run);
  return result;
}

export function extremes(samples: Sample[]) {
  if (!samples.length) return null;
  let min = samples[0];
  let max = samples[0];
  // the first time a value was reached
  for (const sample of samples) {
    if (sample.value < min.value) min = sample;
    if (sample.value > max.value) max = sample;
  }
  return { min, max };
}

const hourInParis = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', hourCycle: 'h23' });

// the midnights of France between two times: its offsets are whole hours, summer time or not
export function parisMidnights(start: number, end: number) {
  const midnights: number[] = [];
  for (let time = Math.ceil(start / HOUR) * HOUR; time <= end; time += HOUR) {
    if (Number(hourInParis.format(time)) === 0) midnights.push(time);
  }
  return midnights;
}

export function nearestIndex(times: number[], time: number) {
  let nearest = 0;
  times.forEach((other, i) => {
    if (Math.abs(other - time) < Math.abs(times[nearest] - time)) nearest = i;
  });
  return nearest;
}

type Scale = (value: number) => number;

const point = (x: Scale, y: Scale) => (sample: Sample) => `${x(sample.time).toFixed(1)},${y(sample.value).toFixed(1)}`;

export const linePath = (run: Sample[], x: Scale, y: Scale) => `M${run.map(point(x, y)).join('L')}`;

// from the line of a run to the value of the baseline
export const areaPath = (run: Sample[], x: Scale, y: Scale, baseline = 0) =>
  `${linePath(run, x, y)}L${x(run[run.length - 1].time).toFixed(1)},${y(baseline).toFixed(1)}` +
  `L${x(run[0].time).toFixed(1)},${y(baseline).toFixed(1)}Z`;
