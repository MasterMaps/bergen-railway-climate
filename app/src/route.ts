import { parquetReadObjects } from 'hyparquet'
import { compressors } from 'hyparquet-compressors'
import { baseUrl } from './api/client'
import { aggregate } from './sample'

export type Structure = { kind: 'tunnel' | 'bridge'; name: string | null; from: number; to: number }
export type Point = { km: number; coordinates: [number, number]; elevation: number | null; structure: Structure | null }
export type Station = {
    // The station's name in lower case, which its page's address carries.
    slug: string
    name: string
    // Its OpenStreetMap node, as `node/<id>`.
    osm: string
    coordinates: [number, number]
    km: number
    elevation: number | null
    // False for a station the Oslo-Bergen trains pass without stopping.
    served: boolean
}
export type Route = { line: [number, number][]; points: Point[]; stations: Station[]; structures: Structure[] }

// The DEM the profile is sampled from, and the distance between samples along the line.
const DEM = 'kartverket_dtm_static'
const STEP_M = 500
// The DEM reads the ground beside the track too: cuttings, embankments and the slopes at tunnel
// portals. A track climbs at most about 2.5 %, so a mean over this distance each way stays true to it.
const SMOOTH_KM = 1

/**
 * The Bergen Line from Bergen to Oslo, its stations, and the track's elevation along it.
 *
 * The ground is sampled every 500 m and at both ends of each tunnel and bridge. Within a tunnel
 * or bridge the track runs straight from one end to the other, so its elevation there is
 * interpolated between the ends rather than read from the ground above or below it.
 */
export async function loadRoute(): Promise<Route> {
    const [[route], stationRows, structureRows] = await Promise.all([
        features('bergen_line'),
        features('bergen_line_stations'),
        features('bergen_line_structures'),
    ])
    if (!route || route.geometry.type !== 'LineString') {
        throw new Error('bergen_line holds no line')
    }
    // Stored from Oslo S to Bergen; the profile reads from Bergen.
    const line = [...(route.geometry.coordinates as [number, number][])].reverse()
    const vertexKm = new Map<string, number>()
    let travelled = 0
    line.forEach((vertex, index) => {
        if (index > 0) travelled += metres(line[index - 1] as [number, number], vertex)
        vertexKm.set(key(vertex), travelled / 1000)
    })

    // A structure's ends are nodes of the track, so their distance along it is known exactly.
    const structures: Structure[] = []
    for (const row of structureRows) {
        const coordinates = row.geometry.coordinates as [number, number][]
        const ends = [coordinates[0], coordinates.at(-1)].map((end) => (end ? vertexKm.get(key(end)) : undefined))
        if (ends[0] === undefined || ends[1] === undefined) continue
        structures.push({
            kind: row.structure === 'bridge' ? 'bridge' : 'tunnel',
            name: typeof row.name === 'string' ? row.name : null,
            from: Math.min(ends[0], ends[1]),
            to: Math.max(ends[0], ends[1]),
        })
    }
    structures.sort((a, b) => a.from - b.from)

    const marks = structures.flatMap((structure) => [structure.from, structure.to])
    const points = along(line, STEP_M, marks)
    const ground = await sample(points.map((point) => point.coordinates))
    const route_points: Point[] = points.map((point, index) => ({
        ...point,
        elevation: ground[index] ?? null,
        structure: null,
    }))
    for (const structure of structures) {
        const start = route_points.find((point) => point.km === structure.from)
        const end = route_points.find((point) => point.km === structure.to)
        for (const point of route_points) {
            if (point.km <= structure.from || point.km >= structure.to) continue
            point.structure = structure
            if (start?.elevation != null && end?.elevation != null) {
                const t = (point.km - structure.from) / (structure.to - structure.from)
                point.elevation = start.elevation + t * (end.elevation - start.elevation)
            }
        }
    }

    smooth(route_points, SMOOTH_KM)

    const stations = stationRows.map((row) => {
        const coordinates = row.geometry.coordinates as [number, number]
        const nearest = route_points[closest(route_points, coordinates)]
        // The station's official height where the collection has one, else the profile's.
        // Whole metres are int64 in the GeoParquet, which hyparquet reads as a bigint.
        const official = typeof row.elevation === 'bigint' ? Number(row.elevation) : row.elevation
        const elevation = typeof official === 'number' ? official : (nearest?.elevation ?? null)
        const name = String(row.name)
        return {
            slug: name.toLowerCase().replaceAll(' ', '-'),
            name,
            osm: String(row.id),
            coordinates,
            km: nearest?.km ?? 0,
            elevation,
            served: row.boarding !== 'not served',
        }
    })
    return { line, points: route_points, stations: stations.sort((a, b) => a.km - b.km), structures }
}

/** Replaces each point's elevation with the mean of those within *radius* km of it along the line. */
function smooth(points: Point[], radius: number) {
    const elevations = points.map((point) => point.elevation)
    let first = 0
    points.forEach((point, index) => {
        while ((points[first]?.km ?? 0) < point.km - radius) first++
        let sum = 0
        let count = 0
        for (let other = first; other < points.length && (points[other]?.km ?? 0) <= point.km + radius; other++) {
            const elevation = elevations[other]
            if (elevation == null) continue
            sum += elevation
            count++
        }
        if (elevations[index] != null && count > 0) point.elevation = sum / count
    })
}

/** The point of the route nearest to *km* along it. */
export function pointAt(route: Route, km: number): Point | undefined {
    let low = 0
    let high = route.points.length - 1
    while (low < high) {
        const middle = Math.floor((low + high) / 2)
        if ((route.points[middle]?.km ?? 0) < km) low = middle + 1
        else high = middle
    }
    const after = route.points[low]
    const before = route.points[Math.max(0, low - 1)]
    if (!after || !before) return after ?? before
    return km - before.km < after.km - km ? before : after
}

type Row = { id?: unknown; boarding?: unknown; name?: unknown; structure?: unknown; elevation?: unknown; geometry: { type: string; coordinates: unknown } }

/** A feature collection's rows, read from its GeoParquet file, geometries as GeoJSON. */
async function features(collection: string): Promise<Row[]> {
    // GeoService sends no Cache-Control, so a browser may reuse an old copy after a refresh; ask
    // it to check (a 304 when the collection has not changed).
    const response = await fetch(`${baseUrl}/features/${collection}/data.parquet`, { cache: 'no-cache' })
    if (!response.ok) {
        throw new Error(`${collection}: ${response.status}`)
    }
    return (await parquetReadObjects({ file: await response.arrayBuffer(), compressors })) as Row[]
}

/** The DEM's value at each point, through one synchronous openEO request. */
async function sample(points: [number, number][]): Promise<(number | null)[]> {
    const values: (number | null)[] = points.map(() => null)
    for (const row of await aggregate(DEM, points)) {
        values[row.index] = row.properties.elevation as number | null
    }
    return values
}

/** Points every *step* metres along *line*, and at each of *marks* (km), in order along it. */
function along(line: [number, number][], step: number, marks: number[]): { km: number; coordinates: [number, number] }[] {
    const wanted = [...marks.map((km) => km * 1000)].sort((a, b) => a - b)
    const points: { km: number; coordinates: [number, number] }[] = []
    let travelled = 0
    let next = 0
    let mark = 0
    for (let index = 1; index < line.length; index++) {
        const a = line[index - 1] as [number, number]
        const b = line[index] as [number, number]
        const length = metres(a, b)
        const at = (distance: number): [number, number] => {
            const t = length ? (distance - travelled) / length : 0
            return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
        }
        while (true) {
            const regular = next <= travelled + length ? next : Infinity
            const marked = mark < wanted.length && (wanted[mark] ?? Infinity) <= travelled + length ? (wanted[mark] ?? Infinity) : Infinity
            if (regular === Infinity && marked === Infinity) break
            if (marked <= regular) {
                // A structure's end keeps the exact km it was found at, so the interpolation finds it.
                points.push({ km: (marks.find((km) => km * 1000 === marked) ?? marked / 1000), coordinates: at(marked) })
                mark++
            } else {
                points.push({ km: regular / 1000, coordinates: at(regular) })
                next += step
            }
        }
        travelled += length
    }
    return points
}

function closest(points: { coordinates: [number, number] }[], target: [number, number]): number {
    let best = 0
    let shortest = Infinity
    points.forEach((point, index) => {
        const distance = metres(point.coordinates, target)
        if (distance < shortest) {
            shortest = distance
            best = index
        }
    })
    return best
}

function key(coordinates: [number, number]): string {
    return `${coordinates[0]},${coordinates[1]}`
}

/** The distance between two lon/lat points in metres, flat at this scale. */
function metres(a: [number, number], b: [number, number]): number {
    const latitude = (((a[1] + b[1]) / 2) * Math.PI) / 180
    const x = (((b[0] - a[0]) * Math.PI) / 180) * Math.cos(latitude)
    const y = ((b[1] - a[1]) * Math.PI) / 180
    return 6_371_000 * Math.hypot(x, y)
}
