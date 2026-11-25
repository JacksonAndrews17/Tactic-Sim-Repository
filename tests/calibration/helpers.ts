import validation from '../../src/engine/calibration/engine_validation.json';

export const REAL_CURVE: number[] = validation.real_points_by_position_since_2015;

/** Mean points by finishing position from points[season][team]. */
export function curveByPosition(points: number[][]): number[] {
  const n = points[0].length;
  const acc = new Array<number>(n).fill(0);
  for (const s of points) {
    const sorted = [...s].sort((a, b) => b - a);
    sorted.forEach((v, i) => (acc[i] += v));
  }
  return acc.map((v) => v / points.length);
}

export function rmse(a: number[], b: number[]): number {
  return Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0) / a.length);
}

export const fmt = (xs: number[], d = 1) => xs.map((x) => x.toFixed(d)).join(' ');
