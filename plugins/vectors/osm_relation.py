"""Feature provider for one OpenStreetMap relation, such as a railway route, as a single line.

Fetched in one request from the OpenStreetMap API (`/relation/<id>/full`), which returns the
relation with every way and node it references. The relation's OSM version is reported as the
collection's version, so a refresh can tell when the route has been edited.
"""

from __future__ import annotations

import xml.etree.ElementTree as ET
from typing import Any

import httpx
from shapely.geometry import MultiLineString, mapping
from shapely.ops import linemerge

from open_geo_service.features.providers import feature_provider

_API = "https://api.openstreetmap.org/api/0.6"

# Members that are track: the route's ways carry no role, or a direction. Stops and platforms
# are nodes or ways with a `stop` or `platform` role.
_TRACK_ROLES = {"", "forward", "backward"}


@feature_provider("osm_relation")
def osm_relation(*, relation_id: int, name: str | None = None) -> tuple[dict[str, Any], str]:
    """Return the relation's track ways merged into one (Multi)LineString feature."""
    response = httpx.get(
        f"{_API}/relation/{relation_id}/full",
        headers={"User-Agent": "open-geo-service"},
        timeout=120,
    )
    response.raise_for_status()
    root = ET.fromstring(response.content)

    nodes = {n.get("id"): (float(n.get("lon", 0)), float(n.get("lat", 0))) for n in root.iter("node")}
    ways = {w.get("id"): [nodes[nd.get("ref")] for nd in w.iter("nd")] for w in root.iter("way")}
    relation = root.find(f"relation[@id='{relation_id}']")
    if relation is None:
        raise ValueError(f"OpenStreetMap returned no relation {relation_id}")

    lines = [
        ways[m.get("ref")]
        for m in relation.iter("member")
        if m.get("type") == "way" and m.get("role", "") in _TRACK_ROLES and len(ways.get(m.get("ref"), [])) > 1
    ]
    if not lines:
        raise ValueError(f"OpenStreetMap relation {relation_id} has no track ways")

    tags = {t.get("k"): t.get("v") for t in relation.iter("tag")}
    geometry = linemerge(MultiLineString(lines))
    version = str(relation.get("version"))
    feature = {
        "type": "Feature",
        "geometry": mapping(geometry),
        "properties": {
            "id": f"relation/{relation_id}",
            "name": name or tags.get("name"),
            "from": tags.get("from"),
            "to": tags.get("to"),
            "osm_version": version,
        },
    }
    return {"type": "FeatureCollection", "features": [feature]}, version
