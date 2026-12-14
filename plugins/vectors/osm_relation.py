"""Feature provider for one OpenStreetMap route relation: its track as one line, or its stops.

Fetched in one request from the OpenStreetMap API (`/relation/<id>/full`), which returns the
relation with every way and node it references. The relation's OSM version is reported as the
collection's version, so a refresh can tell when the route has been edited.
"""

from __future__ import annotations

import xml.etree.ElementTree as ET
from typing import Any

import httpx
from shapely.geometry import MultiLineString, Point, mapping
from shapely.ops import linemerge

from open_geo_service.features.providers import feature_provider

_API = "https://api.openstreetmap.org/api/0.6"

# Members that are track: the route's ways carry no role, or a direction. Stops are nodes with a
# `stop`, `stop_entry_only` or `stop_exit_only` role, in the order the route calls at them.
_TRACK_ROLES = {"", "forward", "backward"}
_STOP_ROLES = {"stop", "stop_entry_only", "stop_exit_only"}


@feature_provider("osm_relation")
def osm_relation(
    *, relation_id: int, members: str = "track", name: str | None = None
) -> tuple[dict[str, Any], str]:
    """Return the relation's track merged into one line feature, or with `members: stops` its stops.

    Stops are points in route order, with `sequence` from 1 and `boarding` saying whether
    passengers may board (`entry_only` roles) or only alight (`exit_only`) there.
    """
    if members not in ("track", "stops"):
        raise ValueError(f"members must be 'track' or 'stops', not {members!r}")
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

    version = str(relation.get("version"))
    if members == "stops":
        return _stops(relation, root, relation_id), version

    lines = [
        ways[m.get("ref")]
        for m in relation.iter("member")
        if m.get("type") == "way" and m.get("role", "") in _TRACK_ROLES and len(ways.get(m.get("ref"), [])) > 1
    ]
    if not lines:
        raise ValueError(f"OpenStreetMap relation {relation_id} has no track ways")

    tags = {t.get("k"): t.get("v") for t in relation.iter("tag")}
    geometry = linemerge(MultiLineString(lines))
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


def _stops(relation: ET.Element, root: ET.Element, relation_id: int) -> dict[str, Any]:
    nodes = {n.get("id"): n for n in root.iter("node")}
    features: list[dict[str, Any]] = []
    for member in relation.iter("member"):
        role = member.get("role", "")
        node = nodes.get(member.get("ref"))
        if member.get("type") != "node" or role not in _STOP_ROLES or node is None:
            continue
        tags = {t.get("k"): t.get("v") for t in node.iter("tag")}
        features.append(
            {
                "type": "Feature",
                "geometry": mapping(Point(float(node.get("lon", 0)), float(node.get("lat", 0)))),
                "properties": {
                    "id": f"node/{node.get('id')}",
                    "name": tags.get("name"),
                    "sequence": len(features) + 1,
                    "boarding": {"stop_entry_only": "board only", "stop_exit_only": "alight only"}.get(
                        role, "board and alight"
                    ),
                },
            }
        )
    if not features:
        raise ValueError(f"OpenStreetMap relation {relation_id} has no stops")
    return {"type": "FeatureCollection", "features": features}
