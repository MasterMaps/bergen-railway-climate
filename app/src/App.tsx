import { useEffect, useState } from 'react'
import { api, COLLECTION, PROFILE } from './api/client'
import { ElevationProfile } from './ElevationProfile'
import { loadRoute, type Route } from './route'
import { RouteMap } from './RouteMap'
import { StationTable } from './StationTable'

// The feature profile's JSON (`GET /profiles/{id}/{collection}/features/{feature}`). The route
// declares a plain object, so the fields the app reads are typed here.
type Point = { period: string | null; value: number | null; comparison: number | null; difference: number | null }
type Card = { id: string; label: string; unit: string | null; latest: Point | null; series: Point[] }
type FeatureProfile = {
    title: string
    sections: { title: string; cards: Card[] }[]
    left_out: { card: string; reason: string }[]
}

export function App() {
    const [names, setNames] = useState<Record<string, string>>({})
    const [feature, setFeature] = useState<string>()
    const [profile, setProfile] = useState<FeatureProfile>()
    const [error, setError] = useState<string>()
    const [route, setRoute] = useState<Route>()
    // The position along the line, in km from Bergen, that the map and the chart both mark.
    const [hoverKm, setHoverKm] = useState<number | null>(null)

    useEffect(() => {
        loadRoute()
            .then(setRoute)
            .catch((reason: unknown) => setError(String(reason)))
    }, [])

    useEffect(() => {
        api.GET('/features/{collection_id}/names', { params: { path: { collection_id: COLLECTION } } }).then(
            ({ data, error }) => (data ? setNames((data as { names: Record<string, string> }).names) : setError(String(error)))
        )
    }, [])

    useEffect(() => {
        if (!feature) return
        api.GET('/profiles/{profile_id}/{collection_id}/features/{feature_id}', {
            params: { path: { profile_id: PROFILE, collection_id: COLLECTION, feature_id: feature } },
        }).then(({ data, error }) => (data ? setProfile(data as FeatureProfile) : setError(String(error))))
    }, [feature])

    const kommuner = Object.entries(names).sort(([, a], [, b]) => a.localeCompare(b, 'nb'))
    return (
        <main>
            <h1>Climate along the Bergen Line</h1>
            {error && <p role="alert">{error}</p>}
            {route ? (
                <>
                    <RouteMap route={route} hoverKm={hoverKm} onHover={setHoverKm} />
                    <ElevationProfile route={route} hoverKm={hoverKm} onHover={setHoverKm} />
                    <StationTable route={route} hoverKm={hoverKm} onHover={setHoverKm} />
                </>
            ) : (
                <p>Loading the line and its elevation...</p>
            )}
            <select value={feature ?? ''} onChange={(event) => setFeature(event.target.value)}>
                <option value="" disabled>
                    Choose a kommune
                </option>
                {kommuner.map(([id, name]) => (
                    <option key={id} value={id}>
                        {name}
                    </option>
                ))}
            </select>
            {profile?.sections.map((section) => (
                <section key={section.title}>
                    <h2>{section.title}</h2>
                    {section.cards.map((card) => (
                        <p key={card.id}>
                            {card.label}: {card.latest?.value?.toFixed(1)} {card.unit} ({card.latest?.period})
                        </p>
                    ))}
                </section>
            ))}
            {profile && profile.left_out.length > 0 && (
                <p>Not shown: {profile.left_out.map((card) => `${card.card} (${card.reason})`).join(', ')}</p>
            )}
        </main>
    )
}
