import { writeFile } from "node:fs/promises";

const sourceResponse = await fetch("https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson");
if (!sourceResponse.ok) throw new Error(`Could not download boundary data (${sourceResponse.status})`);
const source = await sourceResponse.json();
const maps = [
  { iso: "DE", name: "Germany", file: "public/germany-map.svg", bounds: { west: 5.8, east: 15.1, south: 47.2, north: 55.1 }, width: 900, height: 780, padding: 18 },
  { iso: "IE", name: "Ireland", file: "public/ireland-map.svg", bounds: { west: -10.75, east: -5.35, south: 51.35, north: 55.5 }, width: 720, height: 900, padding: 18 },
];

function squaredDistance(point, start, end) {
  let x = start[0];
  let y = start[1];
  let dx = end[0] - x;
  let dy = end[1] - y;
  if (dx || dy) {
    const t = ((point[0] - x) * dx + (point[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) [x, y] = end;
    else if (t > 0) { x += dx * t; y += dy * t; }
  }
  dx = point[0] - x;
  dy = point[1] - y;
  return dx * dx + dy * dy;
}

function simplify(points, tolerance = 0.012) {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    let furthest = 0;
    let index = 0;
    for (let i = start + 1; i < end; i += 1) {
      const distance = squaredDistance(points[i], points[start], points[end]);
      if (distance > furthest) { furthest = distance; index = i; }
    }
    if (furthest > tolerance * tolerance) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  return points.filter((_, index) => keep[index]);
}

function project([lon, lat], map) {
  const x = map.padding + ((lon - map.bounds.west) / (map.bounds.east - map.bounds.west)) * (map.width - map.padding * 2);
  const y = map.padding + (1 - (lat - map.bounds.south) / (map.bounds.north - map.bounds.south)) * (map.height - map.padding * 2);
  return `${x.toFixed(1)} ${y.toFixed(1)}`;
}

for (const map of maps) {
  const feature = source.features.find((item) => item.properties["ISO3166-1-Alpha-2"] === map.iso);
  if (!feature) throw new Error(`${map.name} was not found in the source GeoJSON`);
  const polygons = feature.geometry.type === "MultiPolygon" ? feature.geometry.coordinates : [feature.geometry.coordinates];
  const path = polygons.flatMap((polygon) => polygon.map((ring) => {
    const points = simplify(ring);
    return `M ${points.map((point) => project(point, map)).join(" L ")} Z`;
  })).join(" ");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${map.width} ${map.height}" role="img" aria-labelledby="title desc">\n  <title id="title">Map outline of ${map.name}</title>\n  <desc id="desc">A simplified map based on Natural Earth public-domain boundary data.</desc>\n  <path d="${path}" fill="#e8eaec" stroke="#747b81" stroke-width="3" stroke-linejoin="round"/>\n</svg>\n`;
  await writeFile(map.file, svg);
}
