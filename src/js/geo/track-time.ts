/*
 * The times of the points of a track: the 4th coordinate of a geom_detail, in seconds since 1970. Some tracks have them
 * in milliseconds (outing 1970616: 1796033604000), and some points have 0, no time (outing 1970950).
 */

// before 1973 in seconds: no time (0, or a bogus one)
const MIN_SECONDS = 1e8;
// after the year 5138 in seconds: milliseconds (1e11 ms is in 1973)
const MAX_SECONDS = 1e11;

/** The time of a point in seconds, or null when it has none */
export function pointTime(coord: number[]): number | null {
  const time = coord[3];
  if (typeof time !== 'number' || !Number.isFinite(time) || time <= MIN_SECONDS) return null;
  return time > MAX_SECONDS ? time / 1000 : time;
}

/**
 * The lines of a track with their times in seconds, those of the points without time interpolated between the nearest
 * points with one (those before the first, or after the last, take its time). Null when the track has no time: a point
 * without a 4th coordinate, or fewer than two points with a time.
 */
export function linesWithSeconds(lines: number[][][]): number[][][] | null {
  const coords = lines.flat();
  if (!coords.length || !coords.every((coord) => coord.length > 3)) return null;
  const times = coords.map(pointTime);
  const known = times.flatMap((time, i) => (time === null ? [] : [i]));
  if (known.length < 2) return null;
  // the index in known of the first point with a time after i
  let next = 0;
  const filled = times.map((time, i) => {
    if (time !== null) return time;
    while (next < known.length && known[next] < i) next++;
    const before = known[next - 1];
    const after = known[next];
    if (before === undefined) return times[after]!;
    if (after === undefined) return times[before]!;
    return times[before]! + ((times[after]! - times[before]!) * (i - before)) / (after - before);
  });
  let k = 0;
  return lines.map((line) => line.map((coord) => [coord[0], coord[1], coord[2], filled[k++]]));
}

/** The time of the first point of a line, in seconds, or null */
export const startTime = (line: number[][]): number | null => (line.length ? pointTime(line[0]) : null);

/** The time of the last point of a line, in seconds, or null */
export const endTime = (line: number[][]): number | null => (line.length ? pointTime(line[line.length - 1]) : null);

/**
 * The items (lines, tracks) in the order of their start times when all of them have one, else as they are: a copy.
 * `start` gives the start time of an item (startTime of its first line).
 */
export function byStartTime<T>(items: T[], start: (item: T) => number | null): T[] {
  const starts = items.map(start);
  if (!starts.every((time) => time !== null)) return [...items];
  return items
    .map((item, i) => ({ item, time: starts[i]! }))
    .sort((a, b) => a.time - b.time)
    .map(({ item }) => item);
}
