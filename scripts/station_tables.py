"""Create and run the pipelines that store seNorge's values at each station, for the station profile.

Each pipeline samples one dataset at the stations of bergen_line_stations and delivers the values
to a table, senorge_<name>_stations. Run it once the datasets in plugins/rasters/senorge_monthly.yaml
and senorge_yearly.yaml are made; a pipeline that exists is run again.

    uv run python scripts/station_tables.py [instance URL]
"""

import json
import sys
import time
import urllib.error
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8002"
MONTHS = ("1990-01", "2026-11")
YEARS = ("1990", "2025")
SOURCES = {
    "senorge_temperature_monthly": ("Monthly mean temperature", MONTHS),
    "senorge_precipitation_monthly": ("Monthly precipitation", MONTHS),
    "senorge_temperature_yearly": ("Yearly mean temperature", YEARS),
    "senorge_precipitation_yearly": ("Yearly precipitation", YEARS),
    "senorge_freezing_days_yearly": ("Freezing days a year", YEARS),
    "senorge_growing_days_yearly": ("Growing-season days a year", YEARS),
    "senorge_heavy_precipitation_days_yearly": ("Heavy-precipitation days a year", YEARS),
    "senorge_warmest_day_yearly": ("Warmest day of the year", YEARS),
    "senorge_coldest_day_yearly": ("Coldest day of the year", YEARS),
    "senorge_wettest_day_yearly": ("Wettest day of the year", YEARS),
}


def call(method: str, path: str, body: object = None) -> tuple[int, dict]:
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(BASE + path, data=data, method=method, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        return error.code, json.loads(error.read() or b"{}")


def run(source: str, label: str, start: str, end: str) -> str:
    table = f"{source}_stations"
    pipeline = table.replace("_", "-")
    name = f"{label} per station (seNorge 2018)"
    status, body = call(
        "POST",
        "/pipelines",
        {
            "id": pipeline,
            "name": name,
            "workflow": {
                "id": "aggregate_by_features",
                "arguments": {"dataset_id": source, "geometries": {"from_features": "bergen_line_stations"}, "method": "mean"},
            },
            "destination": {"plugin": "table", "settings": {"dataset_id": table, "name": name}},
            "delivery": {"mode": "dry_run", "policy": "manual"},
        },
    )
    if status >= 300 and status != 409:
        return f"not created: {status} {body}"
    # A pipeline goes live only after a dry run over the periods it will deliver.
    status, body = call("POST", f"/pipelines/{pipeline}/dry-run", {"start": start, "end": end})
    if status >= 300:
        return f"dry run failed: {status} {body}"
    call("POST", f"/pipelines/{pipeline}/mode/live")
    status, body = call("POST", f"/pipelines/{pipeline}/runs", {"start": start, "end": end, "mode": "live"})
    if status >= 300:
        return f"not run: {status} {body}"
    while body.get("status") in ("queued", "running", "submitted", "pending", "delivering"):
        time.sleep(3)
        _, body = call("GET", f"/pipelines/{pipeline}/runs/{body['run_id']}")
    return str(body.get("status"))


for source, (label, (start, end)) in SOURCES.items():
    print(f"{source}_stations:", run(source, label, start, end))
