import { Vec3, add3, cross3, dot3, norm3, scale3, sub3 } from './vec3';

export interface GeodesicCell {
  id: number;
  center: Vec3;
  corners: Vec3[];
  neighbors: number[];
  isPentagon: boolean;
}

export interface GeodesicSphere {
  subdivisions: number;
  cells: GeodesicCell[];
}

/**
 * Generates the dual of a frequency-subdivided icosahedron (a Goldberg polyhedron GP(N, 0)):
 * - frequency = 8  (subdivisions = 3) -> 642 tiles (12 pentagons, 630 hexagons)
 * - frequency = 16 (subdivisions = 4) -> 2,562 tiles (12 pentagons, 2,550 hexagons)
 * - frequency = 18 -> 3,242 tiles (12 pentagons, 3,230 hexagons)
 * - frequency = 20 -> 4,002 tiles (12 pentagons, 3,990 hexagons)
 * Every tile has CCW-ordered corners and symmetric neighbors, with zero pole distortion.
 */
export function buildGeodesicSphereByFrequency(frequency: number): GeodesicSphere {
  const n = Math.max(1, Math.floor(frequency));
  const phi = (1 + Math.sqrt(5)) / 2;

  const baseVertices: Vec3[] = [
    norm3({ x: -1, y: phi, z: 0 }),
    norm3({ x: 1, y: phi, z: 0 }),
    norm3({ x: -1, y: -phi, z: 0 }),
    norm3({ x: 1, y: -phi, z: 0 }),
    norm3({ x: 0, y: -1, z: phi }),
    norm3({ x: 0, y: 1, z: phi }),
    norm3({ x: 0, y: -1, z: -phi }),
    norm3({ x: 0, y: 1, z: -phi }),
    norm3({ x: phi, y: 0, z: -1 }),
    norm3({ x: phi, y: 0, z: 1 }),
    norm3({ x: -phi, y: 0, z: -1 }),
    norm3({ x: -phi, y: 0, z: 1 }),
  ];

  const baseFaces: [number, number, number][] = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];

  const vertices: Vec3[] = [];
  const vertexCache = new Map<string, number>();
  const faces: [number, number, number][] = [];

  // 5-decimal quantization safely deduplicates shared edges/corners (min vertex distance at N=20 is ~0.05)
  const quantize = (v: number): number => Math.round(v * 100_000) || 0;
  const getOrAddVertex = (raw: Vec3): number => {
    const unit = norm3(raw);
    const key = `${quantize(unit.x)},${quantize(unit.y)},${quantize(unit.z)}`;
    const existing = vertexCache.get(key);
    if (existing !== undefined) return existing;
    const idx = vertices.length;
    vertices.push(unit);
    vertexCache.set(key, idx);
    return idx;
  };

  // Seed the 12 icosahedron vertices first so pentagon IDs stay 0..11 (scattered symmetrically across the globe)
  for (const bv of baseVertices) {
    getOrAddVertex(bv);
  }

  for (const [ia, ib, ic] of baseFaces) {
    const va = baseVertices[ia];
    const vb = baseVertices[ib];
    const vc = baseVertices[ic];
    const grid: number[][] = Array.from({ length: n + 1 }, () => []);

    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n - i; j++) {
        const k = n - i - j;
        const p = add3(add3(scale3(va, k / n), scale3(vb, j / n)), scale3(vc, i / n));
        grid[i][j] = getOrAddVertex(p);
      }
    }

    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n - i; j++) {
        const v00 = grid[i][j];
        const v10 = grid[i + 1][j];
        const v01 = grid[i][j + 1];
        faces.push([v00, v01, v10]);
        if (i + j + 1 < n) {
          const v11 = grid[i + 1][j + 1];
          faces.push([v10, v01, v11]);
        }
      }
    }
  }

  // Compute normalized centroid for every triangle (becomes a dual cell corner)
  const faceCentroids: Vec3[] = faces.map(([a, b, c]) =>
    norm3({
      x: (vertices[a].x + vertices[b].x + vertices[c].x) / 3,
      y: (vertices[a].y + vertices[b].y + vertices[c].y) / 3,
      z: (vertices[a].z + vertices[b].z + vertices[c].z) / 3,
    }),
  );

  // Collect incident faces and neighbor vertices per icosphere vertex
  const incidentFaces: number[][] = Array.from({ length: vertices.length }, () => []);
  const neighborSets: Set<number>[] = Array.from({ length: vertices.length }, () => new Set<number>());

  for (let fIdx = 0; fIdx < faces.length; fIdx++) {
    const [a, b, c] = faces[fIdx];
    incidentFaces[a].push(fIdx);
    incidentFaces[b].push(fIdx);
    incidentFaces[c].push(fIdx);

    neighborSets[a].add(b).add(c);
    neighborSets[b].add(a).add(c);
    neighborSets[c].add(a).add(b);
  }

  const cells: GeodesicCell[] = vertices.map((center, id) => {
    // Build tangent orthonormal basis around outward normal `center`
    const ref = Math.abs(center.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    const tangentU = norm3(cross3(ref, center));
    const tangentV = cross3(center, tangentU);

    const angleOf = (p: Vec3): number => {
      const rel = sub3(p, center);
      return Math.atan2(dot3(rel, tangentV), dot3(rel, tangentU));
    };

    const sortedCorners = incidentFaces[id]
      .map((fIdx) => faceCentroids[fIdx])
      .sort((p1, p2) => angleOf(p1) - angleOf(p2));

    const sortedNeighbors = Array.from(neighborSets[id]).sort(
      (n1, n2) => angleOf(vertices[n1]) - angleOf(vertices[n2]),
    );

    return {
      id,
      center,
      corners: sortedCorners,
      neighbors: sortedNeighbors,
      isPentagon: sortedNeighbors.length === 5,
    };
  });

  return { subdivisions: Math.round(Math.log2(n)), cells };
}

/**
 * Generates the dual of a recursively subdivided icosahedron (a Goldberg polyhedron):
 * - subdivisions = 3 -> 642 tiles (12 pentagons, 630 hexagons)
 * - subdivisions = 4 -> 2,562 tiles (12 pentagons, 2,550 hexagons)
 * Every tile has CCW-ordered corners and neighbors, with zero pole distortion.
 */
export function buildGeodesicSphere(subdivisions = 4): GeodesicSphere {
  const sphere = buildGeodesicSphereByFrequency(1 << subdivisions);
  return { subdivisions, cells: sphere.cells };
}
