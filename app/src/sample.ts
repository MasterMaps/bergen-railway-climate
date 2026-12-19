import { baseUrl } from './api/client'

/**
 * The values of *dataset* at each of *points*, through one synchronous openEO request: one row per
 * point and period, with the point's index and the GeoJSON properties GeoService returns (the
 * variable, and `t` for a dataset with time).
 */
export async function aggregate(
    dataset: string,
    points: [number, number][],
    temporal: [string, string] | null = null
): Promise<{ index: number; properties: Record<string, unknown> }[]> {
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
        load: { process_id: 'load_collection', arguments: { id: dataset, spatial_extent: null, temporal_extent: temporal } },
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
        throw new Error(`${dataset}: ${response.status}`)
    }
    const result = (await response.json()) as { features: { properties: Record<string, unknown> }[] }
    return result.features.map(({ properties }) => ({ index: Number(properties.feature_id), properties }))
}
