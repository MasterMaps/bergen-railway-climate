import 'maplibre-gl/dist/maplibre-gl.css'
import { LngLatBounds, Map as MapLibreMap, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl'
// MapLibre looks for its worker beside its own file, which a bundle moves; this is the worker
// Vite builds, as GeoService's own app sets it.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useEffect, useRef, useState } from 'react'
import { openStation } from './pages'
import { addTerrain, TERRAIN_LAYER, type TerrainStyle } from './terrain'
import { pointAt, type Route, type Station } from './route'

setWorkerUrl(workerUrl)

const LINE = '#333333'
const TERRAIN_OPACITY = 0.6
// How near the line, in pixels, the pointer must be to mark a position on it.
const REACH_PX = 30

// How near a station, in pixels, a click must be to open its page.
const STATION_PX = 12

type Props = {
    route: Route
    hoverKm: number | null
    onHover: (km: number | null) => void
    // The station whose page is open: the map zooms to it.
    station?: Station
}

/** The Bergen Line and its stations, on OpenFreeMap's Positron base map, marking the hovered position. */
export function RouteMap({ route, hoverKm, onHover, station }: Props) {
    const container = useRef<HTMLDivElement>(null)
    const hover = useRef(onHover)
    hover.current = onHover
    const [map, setMap] = useState<MapLibreMap>()
    const bounds = useRef<LngLatBounds>(undefined)
    const [terrain, setTerrain] = useState<TerrainStyle>()
    const [showTerrain, setShowTerrain] = useState(true)

    useEffect(() => {
        if (!container.current) return
        const first = route.line[0] as [number, number]
        bounds.current = route.line.reduce((box, point) => box.extend(point), new LngLatBounds(first, first))
        const created = new MapLibreMap({
            container: container.current,
            style: 'https://tiles.openfreemap.org/styles/positron',
            bounds: bounds.current,
            fitBoundsOptions: { padding: 40 },
            attributionControl: { compact: true },
            // The wheel and one finger scroll the page; Cmd/Ctrl and the wheel, or two fingers, move the map.
            cooperativeGestures: true,
        })
        created.on('load', () => {
            // Closed until its button is clicked; a compact attribution opens on a wide map.
            const attribution = container.current?.querySelector('.maplibregl-ctrl-attrib')
            attribution?.classList.remove('maplibregl-compact-show')
            attribution?.removeAttribute('open')
            addTerrain(created, TERRAIN_OPACITY)
                .then(setTerrain)
                .catch((reason: unknown) => console.error('terrain', reason))
            created.addSource('line', {
                type: 'geojson',
                data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.line } },
            })
            created.addSource('stations', {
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
            created.addSource('hover', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
            created.addLayer({ id: 'line', type: 'line', source: 'line', paint: { 'line-color': LINE, 'line-width': 3 } })
            created.addLayer({
                id: 'stations',
                type: 'circle',
                source: 'stations',
                paint: {
                    'circle-radius': 4,
                    'circle-color': '#ffffff',
                    'circle-stroke-color': LINE,
                    'circle-stroke-width': 2,
                },
            })
            created.addLayer({
                id: 'station-names',
                type: 'symbol',
                source: 'stations',
                layout: {
                    'text-field': ['get', 'name'],
                    'text-font': ['Noto Sans Regular'],
                    'text-size': 12,
                    // The first of these places that is free of the line and the other labels.
                    'text-variable-anchor': ['left', 'right', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right'],
                    'text-radial-offset': 1.1,
                    'text-padding': 0,
                },
                paint: { 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
            })
            // Invisible glyphs along the line, placed before the station names (a higher layer is
            // placed first), which labels avoid as they avoid each other.
            created.addLayer({
                id: 'line-keep-clear',
                type: 'symbol',
                source: 'line',
                layout: {
                    'symbol-placement': 'line',
                    'symbol-spacing': 4,
                    'text-field': '•',
                    'text-font': ['Noto Sans Regular'],
                    'text-size': 4,
                    'text-padding': 0,
                    'text-allow-overlap': true,
                    'text-rotation-alignment': 'map',
                },
                paint: { 'text-opacity': 0 },
            })
            created.addLayer({
                id: 'hover',
                type: 'circle',
                source: 'hover',
                paint: {
                    'circle-radius': 7,
                    'circle-color': '#000000',
                    'circle-stroke-color': '#ffffff',
                    'circle-stroke-width': 2,
                },
            })
            setMap(created)
        })
        const stationAt = (point: { x: number; y: number }) =>
            route.stations.find((candidate) => {
                const screen = created.project(candidate.coordinates)
                return Math.hypot(screen.x - point.x, screen.y - point.y) < STATION_PX
            })
        created.on('click', (event) => {
            const clicked = stationAt(event.point)
            if (clicked) openStation(clicked)
        })
        // The position on the line nearest the pointer, when the pointer is near the line.
        created.on('mousemove', (event) => {
            created.getCanvas().style.cursor = stationAt(event.point) ? 'pointer' : ''
            let nearest: number | null = null
            let shortest = REACH_PX
            for (const point of route.points) {
                const screen = created.project(point.coordinates)
                const distance = Math.hypot(screen.x - event.point.x, screen.y - event.point.y)
                if (distance < shortest) {
                    shortest = distance
                    nearest = point.km
                }
            }
            hover.current(nearest)
        })
        created.on('mouseout', () => hover.current(null))
        return () => {
            setMap(undefined)
            created.remove()
        }
    }, [route])

    useEffect(() => {
        const source = map?.getSource<GeoJSONSource>('hover')
        const point = hoverKm === null ? undefined : pointAt(route, hoverKm)
        source?.setData({
            type: 'FeatureCollection',
            features: point
                ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: point.coordinates } }]
                : [],
        })
    }, [map, route, hoverKm])

    // The map fills its box, which a station's panel narrows.
    useEffect(() => {
        if (!map || !container.current) return
        const observer = new ResizeObserver(() => map.resize())
        observer.observe(container.current)
        return () => observer.disconnect()
    }, [map])

    useEffect(() => {
        if (map?.getLayer(TERRAIN_LAYER)) map.setLayoutProperty(TERRAIN_LAYER, 'visibility', showTerrain ? 'visible' : 'none')
    }, [map, terrain, showTerrain])

    useEffect(() => {
        if (!map) return
        if (station) map.flyTo({ center: station.coordinates, zoom: 10 })
        else if (bounds.current) map.fitBounds(bounds.current, { padding: 40 })
    }, [map, station])

    return (
        <div style={{ position: 'relative', height: '100%' }}>
            <div ref={container} style={{ height: '100%' }} />
            {terrain && (
                <div
                    style={{
                        position: 'absolute',
                        left: 10,
                        bottom: 10,
                        background: 'rgba(255, 255, 255, 0.9)',
                        padding: '6px 8px',
                        borderRadius: 4,
                        fontSize: 12,
                    }}
                >
                    <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <input type="checkbox" checked={showTerrain} onChange={(event) => setShowTerrain(event.target.checked)} />
                        Elevation (Kartverket)
                    </label>
                    {showTerrain && (
                        <>
                            <div
                                style={{
                                    width: 160,
                                    height: 8,
                                    marginTop: 4,
                                    opacity: TERRAIN_OPACITY,
                                    background: `linear-gradient(to right, ${terrain.colours.join(', ')})`,
                                }}
                            />
                            <div style={{ display: 'flex', justifyContent: 'space-between', width: 160 }}>
                                <span>{terrain.range[0]} m</span>
                                <span>{terrain.range[1]} m</span>
                            </div>
                        </>
                    )}
                </div>
            )}
        </div>
    )
}
