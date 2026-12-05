import surfaces from './plate-surfaces.json';

export function supportedRuns(storm: boolean, y: number, brand = false): number[] {
  if (brand && !storm && y >= 178 && y <= 240) return [379, 621];
  return (storm ? surfaces.storm : surfaces.scooter)[y] ?? [];
}

export function validPrintRows(rows: number[][], storm = false) {
  if (!Array.isArray(rows) || rows.length !== 1000) return false;
  let endpoints = 0;
  for (const [y, row] of rows.entries()) {
    if (!Array.isArray(row) || row.length % 2 || (endpoints += row.length) > 32000) return false;
    const supported = supportedRuns(storm, y, true);
    if (!row.every((v, i) => Number.isInteger(v) && v >= 0 && v <= 1000 && (!i || v > row[i-1]))) return false;
    for (let i = 0; i < row.length; i += 2) {
      if (!supported.some((start, j) => j % 2 === 0 && start <= row[i] && supported[j+1] >= row[i+1])) return false;
    }
  }
  return endpoints > 0;
}
