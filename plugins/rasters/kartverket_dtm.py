"""Terrain elevation from Kartverket's national height model (DTM), through its WCS.

The model is 1 m; the plugin reads it at a coarser resolution in tiles of up to 3000 x 3000
cells, one request each, since a larger request times out. Only WCS 1.0.0 GetCoverage works on
this service. The sea is 0, with no nodata value, so a cell at sea level and one at sea read alike.
"""

from __future__ import annotations

import io
import math
import time
from typing import Any

import httpx
import numpy as np
import pyproj
import rioxarray
import xarray as xr
from open_geo_service.streaming import BaseDatasetPlugin, normalize_period

WCS_URL = "https://wcs.geonorge.no/skwms1/wcs.hoyde-dtm-nhm-25833"
COVERAGE = "nhm_dtm_topo_25833"
# The service allows 3000 cells a side, but times out (504) on such tiles under load.
TILE_CELLS = 1500
TIMEOUT_S = 120
RETRY_AFTER_S = 30


class KartverketDtmPlugin(BaseDatasetPlugin):
    """Terrain elevation in metres above sea level on a UTM 33 grid; static, so the store is (y, x)."""

    crs = 25833

    def __init__(self, resolution: int = 25, **kwargs: Any) -> None:
        super().__init__(**kwargs)
        self.resolution = resolution

    def fetch(self, bbox: list[float], **_: Any) -> xr.Dataset:
        res = self.resolution
        to_utm = pyproj.Transformer.from_crs(4326, self.crs, always_xy=True)
        xmin, ymin, xmax, ymax = to_utm.transform_bounds(*bbox)
        # Snapped outward to the resolution, so every ingest of an extent gives the same grid.
        x0, y0 = math.floor(xmin / res) * res, math.floor(ymin / res) * res
        width, height = math.ceil((xmax - x0) / res), math.ceil((ymax - y0) / res)
        elevation = np.empty((height, width), dtype="float32")
        with httpx.Client(
            timeout=TIMEOUT_S, headers={"User-Agent": "open-geo-service"}
        ) as client:
            for row in range(0, height, TILE_CELLS):
                for col in range(0, width, TILE_CELLS):
                    rows, cols = (
                        min(TILE_CELLS, height - row),
                        min(TILE_CELLS, width - col),
                    )
                    # Rows count down from the top edge, as the array is stored.
                    top = y0 + (height - row) * res
                    left = x0 + col * res
                    tile = _tile(
                        client,
                        left,
                        top - rows * res,
                        left + cols * res,
                        top,
                        cols,
                        rows,
                    )
                    elevation[row : row + rows, col : col + cols] = tile
        x = x0 + (np.arange(width) + 0.5) * res
        y = y0 + (height - np.arange(height) - 0.5) * res
        da = xr.DataArray(
            elevation, dims=("y", "x"), coords={"y": y, "x": x}
        ).rio.write_crs(self.crs)
        return normalize_period(da, variable="elevation", bbox=bbox)


def _tile(
    client: httpx.Client,
    xmin: float,
    ymin: float,
    xmax: float,
    ymax: float,
    cols: int,
    rows: int,
) -> np.ndarray:
    """One GeoTIFF from the WCS, read once more after RETRY_AFTER_S before failing the ingest."""
    params = {
        "service": "WCS",
        "version": "1.0.0",
        "request": "GetCoverage",
        "coverage": COVERAGE,
        "crs": "EPSG:25833",
        "bbox": f"{xmin},{ymin},{xmax},{ymax}",
        "width": cols,
        "height": rows,
        "format": "GeoTIFF",
    }
    for attempt in (1, 2):
        try:
            response = client.get(WCS_URL, params=params)
            response.raise_for_status()
            if not response.headers.get("content-type", "").startswith("image/tiff"):
                raise ValueError(f"Kartverket's WCS answered {response.text[:200]!r}")
            with rioxarray.open_rasterio(io.BytesIO(response.content)) as source:
                tile = source.squeeze().values.astype("float32")
            if tile.shape != (rows, cols):
                raise ValueError(
                    f"Kartverket's WCS returned {tile.shape}, not {(rows, cols)}"
                )
            return tile
        except (httpx.HTTPError, ValueError):
            if attempt == 2:
                raise
            time.sleep(RETRY_AFTER_S)
    raise AssertionError("unreachable")
