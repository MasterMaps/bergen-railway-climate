import { useEffect, useState } from 'react'
import { BarChart } from './BarChart'
import { ClimateChange } from './ClimateChange'
import { loadRecent, type Recent } from './daily'
import { DayCounts, RecentWeather, Records } from './DailySections'
import { FIRST_YEAR, loadStationClimate, type StationClimate } from './stationClimate'
import type { Station } from './route'

const WARM = '#c8553d'
const COLD = '#3b75af'
const WET = '#1f9e89'

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const degrees = (value: number) => `${value.toFixed(1)} °C`
const millimetres = (value: number) => `${Math.round(value)} mm`

/**
 * A station's facts, its 1991-2020 climate month by month, and how its climate has changed since,
 * from the values GeoService stores for the station; the last days are read from the daily data.
 */
export function StationPage({ station }: { station: Station }) {
    const [stored, setStored] = useState<StationClimate | null>()
    const [error, setError] = useState<string>()
    const [recent, setRecent] = useState<Recent | null>()
    const { osm, coordinates } = station
    useEffect(() => {
        // Keyed on the id, as the route can be loaded again with equal stations; a reply for a
        // station no longer shown is dropped.
        let shown = true
        setStored(undefined)
        setRecent(undefined)
        loadStationClimate(osm)
            .then((loaded) => {
                if (!shown) return
                setStored(loaded)
                if (!loaded) return setRecent(null)
                return loadRecent(coordinates, loaded.climate.months).then((days) => shown && setRecent(days))
            })
            .catch((reason: unknown) => shown && setError(String(reason)))
        return () => {
            shown = false
        }
    }, [osm])
    const climate = stored === undefined ? undefined : (stored?.climate ?? null)

    const [lon, lat] = station.coordinates
    const facts: [string, React.ReactNode][] = [
        ['Elevation', station.elevation === null ? 'unknown' : `${Math.round(station.elevation)} m above sea level`],
        ['Along the line', `${station.km.toFixed(1)} km from Bergen`],
        ['Oslo-Bergen trains', station.served ? 'stop here' : 'pass without stopping'],
        [
            'Location',
            <a key="osm" href={`https://www.openstreetmap.org/${station.osm}`}>
                {`${lat.toFixed(4)}° N, ${lon.toFixed(4)}° E`}
            </a>,
        ],
    ]

    return (
        <article>
            <h1 style={{ marginBottom: 8 }}>{station.name}</h1>
            <dl style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '4px 16px', fontSize: 14 }}>
                {facts.map(([term, value]) => (
                    <div key={term} style={{ display: 'contents' }}>
                        <dt style={{ color: '#555' }}>{term}</dt>
                        <dd style={{ margin: 0 }}>{value}</dd>
                    </div>
                ))}
            </dl>

            {recent === undefined && !error && <p style={{ fontSize: 14, color: '#555' }}>Loading the last days...</p>}
            {recent && <RecentWeather recent={recent} />}

            <h2>Climate, 1991-2020</h2>
            {error && <p role="alert">{error}</p>}
            {climate === undefined && !error && <p>Loading the climate...</p>}
            {climate === null && <p>No climate values for this station.</p>}
            {climate && (
                <>
                    <p style={{ fontSize: 14 }}>
                        Mean temperature {degrees(climate.year)}, from {degrees(climate.january)} in January to{' '}
                        {degrees(climate.july)} in July; {millimetres(climate.precipitation)} of precipitation a year.
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32 }}>
                        <BarChart
                            title="Mean temperature"
                            values={climate.months.map((month) => month.temperature)}
                            labels={MONTHS}
                            names={MONTH_NAMES}
                            format={degrees}
                            colour={(value) => (value < 0 ? COLD : WARM)}
                            step={5}
                        />
                        <BarChart
                            title="Precipitation"
                            values={climate.months.map((month) => month.precipitation)}
                            labels={MONTHS}
                            names={MONTH_NAMES}
                            format={millimetres}
                            colour={() => WET}
                            step={100}
                        />
                    </div>
                    <details style={{ marginTop: 12, fontSize: 13 }}>
                        <summary>As a table</summary>
                        <table style={{ borderCollapse: 'collapse', marginTop: 8 }}>
                            <thead>
                                <tr>
                                    <th style={{ textAlign: 'left', padding: '2px 12px' }}>Month</th>
                                    <th style={{ textAlign: 'right', padding: '2px 12px' }}>Mean temperature</th>
                                    <th style={{ textAlign: 'right', padding: '2px 12px' }}>Precipitation</th>
                                </tr>
                            </thead>
                            <tbody>
                                {climate.months.map((month, index) => (
                                    <tr key={index}>
                                        <td style={{ padding: '2px 12px' }}>{MONTH_NAMES[index]}</td>
                                        <td style={{ textAlign: 'right', padding: '2px 12px' }}>{degrees(month.temperature)}</td>
                                        <td style={{ textAlign: 'right', padding: '2px 12px' }}>
                                            {millimetres(month.precipitation)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </details>
                    <p style={{ fontSize: 13, color: '#555' }}>
                        From seNorge 2018 (MET Norway), for the 1 km cell around the station, whose mean height can
                        differ from the station’s.
                    </p>
                    <ClimateChange climate={climate} />
                    {stored && <DayCounts years={stored.days} />}
                    {stored && <Records records={stored.records} first={FIRST_YEAR} />}
                </>
            )}
        </article>
    )
}
