import { ZarrLayer } from '@carbonplan/zarr-layer'
import { IcechunkStore } from 'icechunk-js'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { baseUrl } from './api/client'

// The terrain model drawn under the line, as GeoService's own map draws a raster.
const DATASET = 'kartverket_dtm_static'
const WATER = '#a3c8e6'
export const TERRAIN_LAYER = 'terrain'

type Collection = {
    'proj:code'?: string
    assets: { icechunk: { href: string } }
    'cube:variables': Record<string, { type?: string }>
    renders: { default: { colormap: Record<string, string>; rescale: [number, number][] } }
}

export type TerrainStyle = { colours: string[]; range: [number, number] }

/**
 * Adds the terrain model, reading its Icechunk repository in the browser as GeoService's map does
 * (no tiles from GeoService), and returns its colours and range for a legend. It goes below the
 * base map's water, coloured blue, so the sea and lakes, the roads and the labels stay on top.
 */
export async function addTerrain(map: MapLibreMap, opacity: number): Promise<TerrainStyle> {
    const collectionUrl = new URL(`${baseUrl}/stac/rasters/${DATASET}/collection.json`, window.location.href)
    const response = await fetch(collectionUrl)
    if (!response.ok) throw new Error(`${DATASET}: ${response.status}`)
    const collection = (await response.json()) as Collection
    const render = collection.renders.default
    // The model's one data variable, as GeoService's map finds it.
    const variables = Object.entries(collection['cube:variables'])
    const variable = variables.find(([, described]) => described.type === 'data')?.[0]
    if (!variable) throw new Error(`${DATASET}: no data variable`)
    const colours = Object.values(render.colormap)
    // Sea level up: the sea is 0 in the model, and a few cells read just below it.
    const range: [number, number] = [0, Math.ceil(render.rescale[0]?.[1] ?? 2000)]
    const store = await IcechunkStore.open(new URL(collection.assets.icechunk.href, collectionUrl).href, {
        branch: 'main',
    })
    const layers = map.getStyle().layers
    const water = layers.filter((layer) => 'source-layer' in layer && layer['source-layer'] === 'water')
    for (const layer of water) {
        if (layer.type === 'fill') map.setPaintProperty(layer.id, 'fill-color', WATER)
    }
    const below = water[0]?.id ?? layers.find((layer) => layer.type === 'symbol')?.id
    map.addLayer(
        new ZarrLayer({
            id: TERRAIN_LAYER,
            store,
            variable,
            clim: range,
            colormap: colours,
            opacity,
            zarrVersion: 3,
            // As in GeoService's map: proj4 has no EPSG:25833, so ZarrLayer places the store from
            // its own GeoZarr attributes (with a warning in the console).
            crs: collection['proj:code'] ?? 'EPSG:4326',
        }),
        below
    )
    return { colours, range }
}
