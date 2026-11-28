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
 * Generates the dual of a subdivided icosahedron (a Goldberg polyhedron):
 * - subdivisions = 3 -> 642 tiles (12 pentagons, 630 hexagons)
 * - subdivisions = 4 -> 2,562 tiles (12 pentagons, 2,550 hexagons)
 * Every tile has CCW-ordered corners and neighbors, with zero pole distortion.
 */
export function buildGeodesicSphere(subdivisions = 4): GeodesicSphere {
  const phi = (1 + Math.sqrt(5)) / 2;

  const vertices: Vec3[] = [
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

  let faces: [number, number, number][] = [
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

  for (let s = 0; s < subdivisions; s++) {
    const midpointCache = new Map<string, number>();
    const nextFaces: [number, number, number][] = [];

    const getMidpoint = (i1: number, i2: number): number => {
      const key = i1 < i2 ? `${i1}_${i2}` : `${i2}_${i1}`;
      const existing = midpointCache.get(key);
      if (existing !== undefined) return existing;
      const mid = norm3(scale3(add3(vertices[i1], vertices[i2]), 0.5));
      const idx = vertices.length;
      vertices.push(mid);
      midpointCache.set(key, idx);
      return idx;
    };

    for (const [a, b, c] of faces) {
      const ab = getMidpoint(a, b);
      const bc = getMidpoint(b, c);
      const ca = getMidpoint(c, a);
      nextFaces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = nextFaces;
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

  return { subdivisions, cells };
}
