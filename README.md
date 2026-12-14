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
