import { parquetReadObjects } from 'hyparquet'
import { compressors } from 'hyparquet-compressors'
import { baseUrl } from './api/client'

export type Station = { name: string; coordinates: [number, number]; km: number; elevation: number | null }
export type Sample = { km: number; elevation: number | null }
export type Route = { line: [number, number][]; stations: Station[]; samples: Sample[] }

// The DEM the profile is sampled from, and the distance between samples along the line.
const DEM = 'copdem30_elevation_static'
const STEP_M = 500

/** The Bergen Line from Bergen to Oslo, its stations, and the elevation every 500 m along it. */
export async function loadRoute(): Promise<Route> {
    const [[route], stationRows] = await Promise.all([features('bergen_line'), features('bergen_line_stations')])
    if (!route || route.geometry.type !== 'LineString') {
        throw new Error('bergen_line holds no line')
    }
    // Stored from Oslo S to Bergen; the profile reads from Bergen.
    const line = [...(route.geometry.coordinates as [number, number][])].reverse()
    const points = along(line, STEP_M)
    const elevations = await sample(points.map((point) => point.coordinates))
    const samples = points.map((point, index) => ({ km: point.km, elevation: elevations[index] ?? null }))
    const stations = stationRows.map((row) => {
        const coordinates = row.geometry.coordinates as [number, number]
        const nearest = closest(points, coordinates)
        return {
            name: String(row.name),
            coordinates,
            km: points[nearest]?.km ?? 0,
            elevation: elevations[nearest] ?? null,
        }
    })
    return { line, stations: stations.sort((a, b) => a.km - b.km), samples }
}

type Row = { name?: unknown; geometry: { type: string; coordinates: unknown } }

/** A feature collection's rows, read from its GeoParquet file, geometries as GeoJSON. */
async function features(collection: string): Promise<Row[]> {
    const response = await fetch(`${baseUrl}/features/${collection}/data.parquet`)
    if (!response.ok) {
        throw new Error(`${collection}: ${response.status}`)
    }
    return (await parquetReadObjects({ file: await response.arrayBuffer(), compressors })) as Row[]
}

/** The DEM's value at each point, through one synchronous openEO request. */
async function sample(points: [number, number][]): Promise<(number | null)[]> {
    const geometries = {
        type: 'FeatureCollection',
        features: points.map((coordinates, index) => ({
            type: 'Feature',
            id: String(index),
            properties: {},
            geometry: { type: 'Point', coordinates },
        })),
    }
    const process_graph = {
        load: { process_id: 'load_collection', arguments: { id: DEM, spatial_extent: null, temporal_extent: null } },
        sample: {
            process_id: 'aggregate_spatial_weighted',
            arguments: { data: { from_node: 'load' }, geometries, reducer: 'mean' },
        },
        save: { process_id: 'save_result', arguments: { data: { from_node: 'sample' }, format: 'GeoJSON' }, result: true },
    }
    const response = await fetch(`${baseUrl}/result`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ process: { process_graph } }),
    })
    if (!response.ok) {
        throw new Error(`elevation: ${response.status}`)
    }
    const result = (await response.json()) as {
        features: { properties: { feature_id: string; elevation: number | null } }[]
    }
    const values: (number | null)[] = points.map(() => null)
    for (const feature of result.features) {
        values[Number(feature.properties.feature_id)] = feature.properties.elevation
    }
    return values
}

/** Points every *step* metres along *line*, with their distance from its start in km. */
function along(line: [number, number][], step: number): { km: number; coordinates: [number, number] }[] {
    const points: { km: number; coordinates: [number, number] }[] = []
    let travelled = 0
    let next = 0
    for (let index = 1; index < line.length; index++) {
        const a = line[index - 1] as [number, number]
        const b = line[index] as [number, number]
        const length = metres(a, b)
        while (next <= travelled + length) {
            const t = length ? (next - travelled) / length : 0
            points.push({ km: next / 1000, coordinates: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])] })
            next += step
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

/** The distance between two lon/lat points in metres, flat at this scale. */
function metres(a: [number, number], b: [number, number]): number {
    const latitude = (((a[1] + b[1]) / 2) * Math.PI) / 180
    const x = (((b[0] - a[0]) * Math.PI) / 180) * Math.cos(latitude)
    const y = ((b[1] - a[1]) * Math.PI) / 180
    return 6_371_000 * Math.hypot(x, y)
}
