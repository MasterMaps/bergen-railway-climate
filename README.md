# Bergen Railway Climate

This project is based on [Open Geo Service](https://open-geo-service.dhis2.org/) and is used to test it end to end, checking its results against published sources such as Klima i Norge. Its extent covers the 19 kommuner the Bergen Line (Oslo S – Drammen – Hønefoss – Bergen) passes through, from the coast over Hardangervidda to the west coast. It is not a production service.

This repository provides tools and scripts for downloading, processing, and serving Norwegian climate data, including daily temperature and precipitation from seNorge, through the [senorge-geoservice-plugin](https://github.com/MasterMaps/senorge-geoservice-plugin).

## Installation

1. **Clone the repository:**
   ```sh
   git clone https://github.com/MasterMaps/bergen-railway-climate.git
   cd bergen-railway-climate
   ```
2. **Install dependencies:**
   It is recommended to use [uv](https://github.com/astral-sh/uv) for dependency management.

   ```sh
   uv sync
   ```

   This will create a `.venv` and install all dependencies as specified in `pyproject.toml` and `uv.lock`. If you use `make install`, it will also run `uv sync` for you.
3. **Configure:**

   ```sh
   cp .env.example .env
   ```

   Set `GEOSERVICE_CONFIG` in `.env` to the absolute path of this folder's `geoservice.yaml`.

## Usage

### Running the Instance

You can run this instance following the official Open Geo Service pattern:

1. **Install dependencies:**

   ```sh
   make install
   ```

2. **Start the API/service:**
   ```sh
   make run
   ```

This will start the API at http://localhost:8002. Visit `/extent` to confirm the API is running and returning your configured bounding box. The OpenAPI/Swagger UI is typically available at `/docs`.

#### Ingest Data via the API

Once the service is running, you can ingest data by making a POST request to the ingestion endpoint (e.g., `/ingestions`).

Example using `curl`:

```sh
curl -X POST http://localhost:8002/ingestions \
  -H "Content-Type: application/json" \
  -d '{"dataset_id": "senorge_temperature_daily", "start": "1990-01-01", "end": "1990-01-31"}'
```

## The station profile and the app

GeoService computes each station's climate once and stores it, so the app reads it in one request. `plugins/rasters/senorge_yearly.yaml` derives yearly rasters from the ingested daily data, each by its recipe from the data source page: the mean temperature, the precipitation, the freezing days (daily mean below 0 °C), the growing-season days (5 °C or more), the heavy-precipitation days (30 mm or more), and the warmest, coldest and wettest day. A pipeline per dataset (`aggregate_by_features` over `bergen_line_stations`, delivered to a table) stores the value at each station's 1 km cell, as `senorge_<name>_stations`, for the monthly datasets from 1990 and the yearly ones from 1990 to 2025. `plugins/profiles/station_climate.yaml` gathers these tables into a profile (CLIM-1764): a table dataset, `station_climate`, with every card's values for every station. One station's rows are at `/tables/station_climate/rows?feature=<OpenStreetMap id>`, such as `node/33054199` for Mjølfjell, and how its cards are laid out at `/profiles/station_climate`.

`app/` is a React app on the instance's public API about the line and its stations: an alternative to bringing the values into DHIS2. It is a skeleton for now: a map of the line and its stations over the terrain model's elevation (read from its Icechunk repository in the browser, as GeoService's own map does, with the sea and lakes on top), the track's elevation from Bergen to Oslo below it (hovering one marks the position on the other), and a table of the stations with their elevation and 1991-2020 climate from seNorge (mean temperature for the year, January and July, and yearly precipitation), computed from every station's profile, read in one Parquet file (`/tables/station_climate/data.parquet`, about 150 KB). The ground is sampled from `kartverket_dtm_static` every 500 m and at the ends of each tunnel and bridge, through one openEO request (`POST /result`); through tunnels and over bridges, from `bergen_line_structures`, the track runs straight between their ends, and the line is then averaged over 1 km each way, since the terrain model also reads cuttings, embankments and the slopes beside the track. Each station is shown at its official height, which `bergen_line_stations` carries as `elevation` (whole metres, from Wikidata); the profile comes out within a few metres of them (Finse 1224 m against 1222 m, Myrdal 875 m against 867 m). `kartverket_dtm_static` reads Kartverket's national terrain model (NHM DTM, © Kartverket, CC BY 4.0) at 25 m over the instance's extent from Geonorge's WCS, in tiles of 1500 × 1500 cells; one ingest stores about 800 MB. Clicking a station, on the map, the chart or in the table, opens its own page (`#/stations/finse`, so it can be linked to): its height, where it lies along the line, whether the Oslo-Bergen trains stop, its 1991-2020 temperature and precipitation month by month, and how its climate has changed: each year from 1991 to 2025 against the 1991-2020 normal, with the linear trend a decade and the last ten years against the normal. It also shows the freezing, growing-season and heavy-precipitation days of each year with their trends, and the warmest, coldest and wettest day since 1991, with its year. All of these come from the station profiles, from the same Parquet file as the table, read once per visit, so moving between stations needs no request for them; only the last 30 days, against the normal for those days (interpolated between the monthly normals), are read from the daily values, in one small request each. The page loads in about a second. A bar at the top leads back to the line, to the stations either side, and to any station by name. It needs Node.js 22.

```sh
make dev-app        # http://localhost:5173, forwarding the API to the instance on :8002
make app-api-types  # after the instance's API changes: the app's types, from its OpenAPI document
make build-app      # app/dist, for any static host
```

GeoService serves only its own web app, so the built app is hosted on its own. Build it with the instance's address, `VITE_GEOSERVICE_URL=https://... make build-app`; it reads the API across origins, which GeoService allows.

## Comparing with Klima i Norge

The instance computes monthly temperature and precipitation per kommune within the height band of each kommune's profile from the Norwegian Centre for Climate Services (KSS, [klimaservicesenter.no](https://klimaservicesenter.no/kss/klimaprofiler/kommune/oslo)): 0–300 m for most kommuner, 300–600 m for Ål and Hol. Their 1991–2020 normals compare with the profiles as follows:

- **Temperature** matches within 0.05 °C in most kommuner. Ulvik and Aurland differ by up to 0.34 °C, because their band is a narrow strip along the fjord and the mean depends on which shoreline cells count.
- **Precipitation** is higher than in the profiles: by 4% a year in Bergen, 13% in Oslo and 34% in Hol, and most in winter and inland. The profiles use seNorge2018 version 20.05, the version KSS's climate projections were adjusted to. This instance reads version 23.09, the current one, which has more precipitation in winter and less in summer. With KSS's own 1991–2020 grid, the same height-band averaging reproduces the profiles within 1.3%.

So a difference in precipitation from a Klima i Norge figure comes from the seNorge version, not from the processing. For KSS's exact figures, use KSS's reference data on [MET's THREDDS server](https://thredds.met.no/thredds/catalog/KSS/Klima_i_Norge/utgave2025/catalog.html) (`ReferenceIndices` and `DailyReferenceData`).
