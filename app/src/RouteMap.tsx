import 'maplibre-gl/dist/maplibre-gl.css'
import { LngLatBounds, Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl'
// MapLibre looks for its worker beside its own file, which a bundle moves; this is the worker
// Vite builds, as GeoService's own app sets it.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useEffect, useRef } from 'react'
import type { Route } from './route'

setWorkerUrl(workerUrl)

/** The Bergen Line and its stations, on OpenFreeMap's Positron base map. */
export function RouteMap({ route }: { route: Route }) {
    const container = useRef<HTMLDivElement>(null)

    useEffect(() => {
        if (!container.current) return
        const bounds = route.line.reduce((box, point) => box.extend(point), new LngLatBounds(route.line[0], route.line[0]))
        const map = new MapLibreMap({
            container: container.current,
            style: 'https://tiles.openfreemap.org/styles/positron',
            bounds,
            fitBoundsOptions: { padding: 40 },
        })
        map.on('load', () => {
            map.addSource('line', {
                type: 'geojson',
                data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.line } },
            })
            map.addSource('stations', {
                type: 'geojson',
                data: {
                    type: 'FeatureCollection',
                    features: route.stations.map((station) => ({
                        type: 'Feature',
                        properties: { name: station.name },
                        geometry: { type: 'Point', coordinates: station.coordinates },
                    })),
                },
            })
            map.addLayer({ id: 'line', type: 'line', source: 'line', paint: { 'line-color': '#b5121b', 'line-width': 3 } })
            map.addLayer({
                id: 'stations',
                type: 'circle',
                source: 'stations',
                paint: {
                    'circle-radius': 4,
                    'circle-color': '#ffffff',
                    'circle-stroke-color': '#b5121b',
                    'circle-stroke-width': 2,
                },
            })
            map.addLayer({
                id: 'station-names',
                type: 'symbol',
                source: 'stations',
                layout: {
                    'text-field': ['get', 'name'],
                    'text-font': ['Noto Sans Regular'],
                    'text-size': 12,
                    'text-offset': [0, 1],
                    'text-anchor': 'top',
                },
                paint: { 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
            })
        })
        return () => map.remove()
    }, [route])

    return <div ref={container} style={{ height: 420 }} />
}
