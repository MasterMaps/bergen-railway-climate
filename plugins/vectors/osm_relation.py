"""Feature provider for one OpenStreetMap route relation: its track as one line, its stops, or its structures.

Fetched in one request from the OpenStreetMap API (`/relation/<id>/full`), which returns the
relation with every way and node it references. The relation's OSM version is reported as the
collection's version, so a refresh can tell when the route has been edited.
"""

from __future__ import annotations

import xml.etree.ElementTree as ET
from typing import Any

import httpx
from open_geo_service.features.providers import feature_provider
from shapely.geometry import LineString, MultiLineString, Point, mapping
from shapely.ops import linemerge

_API = "https://api.openstreetmap.org/api/0.6"

# Members that are track: the route's ways carry no role, or a direction. Stops are nodes with a
# `stop`, `stop_entry_only` or `stop_exit_only` role, in the order the route calls at them.
_TRACK_ROLES = {"", "forward", "backward"}
_STOP_ROLES = {"stop", "stop_entry_only", "stop_exit_only"}

# Structures that carry the track off the ground: tunnels under it, bridges over it. An
# avalanche shed (`tunnel=avalanche_protector`) or a building passage keeps the track on the ground.
_STRUCTURES = {"tunnel": {"yes"}, "bridge": {"yes", "viaduct", "trestle", "cantilever"}}


@feature_provider("osm_relation")
def osm_relation(
    *,
    relation_id: int,
    members: str = "track",
    name: str | None = None,
    extra_stops: list[int] | None = None,
    elevations: dict[int, float] | None = None,
) -> tuple[dict[str, Any], str]:
    """Return the relation's track merged into one line feature, its stops, or its structures.

    With `members: stops`, stops are points in route order, with `sequence` from 1 and `boarding`
    saying whether passengers may board (`entry_only` roles) or only alight (`exit_only`) there.
    *extra_stops* adds stations on the track that the route passes without stopping, by OSM node
    id, with no `sequence` and `boarding: not served`. Each stop's `elevation`, in metres above sea
    level to the nearest metre, comes from *elevations* (by node id), else from its `ele` tag. With `members:
    structures`, each tunnel and bridge is a line, adjoining ways of one kind merged, with `structure` (`tunnel` or `bridge`) and its `name`. Their ends are nodes of the
    track, so a reader finds where each starts and ends along it.
    """
    if members not in ("track", "stops", "structures"):
        raise ValueError(
            f"members must be 'track', 'stops' or 'structures', not {members!r}"
        )
    response = httpx.get(
        f"{_API}/relation/{relation_id}/full",
        headers={"User-Agent": "open-geo-service"},
        timeout=120,
    )
    response.raise_for_status()
    root = ET.fromstring(response.content)

    nodes = {
        n.get("id"): (float(n.get("lon", 0)), float(n.get("lat", 0)))
        for n in root.iter("node")
    }
    ways = {
        w.get("id"): [nodes[nd.get("ref")] for nd in w.iter("nd")]
        for w in root.iter("way")
    }
    relation = root.find(f"relation[@id='{relation_id}']")
    if relation is None:
        raise ValueError(f"OpenStreetMap returned no relation {relation_id}")

    version = str(relation.get("version"))
    if members == "stops":
        return _stops(
            relation,
            root,
            relation_id,
            extra_stops or [],
            {int(node): metres for node, metres in (elevations or {}).items()},
        ), version

    track = [
        m.get("ref")
        for m in relation.iter("member")
        if m.get("type") == "way"
        and m.get("role", "") in _TRACK_ROLES
        and len(ways.get(m.get("ref"), [])) > 1
    ]
    if not track:
        raise ValueError(f"OpenStreetMap relation {relation_id} has no track ways")
    if members == "structures":
        way_tags = {
            w.get("id"): {t.get("k"): t.get("v") for t in w.iter("tag")}
            for w in root.iter("way")
        }
        return _structures(track, ways, way_tags), version
    lines = [ways[ref] for ref in track]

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


def _structures(
    track: list[str | None],
    ways: dict[str | None, list[tuple[float, float]]],
    way_tags: dict[str | None, dict[str, str | None]],
) -> dict[str, Any]:
    features: list[dict[str, Any]] = []
    for kind, values in _STRUCTURES.items():
        refs = [ref for ref in track if way_tags.get(ref, {}).get(kind) in values]
        names = {}
        for ref in refs:
            tags = way_tags[ref]
            names[ref] = tags.get(f"{kind}:name") or tags.get("name")
        merged = (
            linemerge(MultiLineString([ways[ref] for ref in refs])) if refs else None
        )
        parts = (
            list(merged.geoms)
            if isinstance(merged, MultiLineString)
            else [merged]
            if merged
            else []
        )
        for part in parts:
            # The name of a way of the merged line, matched by a shared end.
            ends = {part.coords[0], part.coords[-1]}
            name = next(
                (names[ref] for ref in refs if names[ref] and set(ways[ref]) & ends),
                None,
            )
            features.append(
                {
                    "type": "Feature",
                    "geometry": mapping(LineString(part.coords)),
                    "properties": {
                        "id": f"{kind}/{len(features) + 1}",
                        "structure": kind,
                        "name": name,
                    },
                }
            )
    if not features:
        raise ValueError("the route has no tunnels or bridges")
    return {"type": "FeatureCollection", "features": features}


def _stops(
    relation: ET.Element,
    root: ET.Element,
    relation_id: int,
    extra_stops: list[int],
    elevations: dict[int, float],
) -> dict[str, Any]:
    nodes = {n.get("id"): n for n in root.iter("node")}
    features: list[dict[str, Any]] = []
    for member in relation.iter("member"):
        role = member.get("role", "")
        node = nodes.get(member.get("ref"))
        if member.get("type") != "node" or role not in _STOP_ROLES or node is None:
            continue
        boarding = {
            "stop_entry_only": "board only",
            "stop_exit_only": "alight only",
        }.get(role, "board and alight")
        features.append(_stop(node, len(features) + 1, boarding, elevations))
    if not features:
        raise ValueError(f"OpenStreetMap relation {relation_id} has no stops")
    for node_id in extra_stops:
        node = nodes.get(str(node_id))
        if node is None:
            raise ValueError(
                f"node {node_id} is not on OpenStreetMap relation {relation_id}'s track"
            )
        features.append(_stop(node, None, "not served", elevations))
    return {"type": "FeatureCollection", "features": features}


def _stop(
    node: ET.Element, sequence: int | None, boarding: str, elevations: dict[int, float]
) -> dict[str, Any]:
    tags = {t.get("k"): t.get("v") for t in node.iter("tag")}
    elevation = elevations.get(int(node.get("id", 0)))
    if elevation is None and tags.get("ele"):
        try:
            elevation = float(str(tags["ele"]).removesuffix(" m"))
        except ValueError:
            elevation = None
    return {
        "type": "Feature",
        "geometry": mapping(
            Point(float(node.get("lon", 0)), float(node.get("lat", 0)))
        ),
        "properties": {
            "id": f"node/{node.get('id')}",
            "name": tags.get("name"),
            "sequence": sequence,
            "boarding": boarding,
            "elevation": None if elevation is None else round(elevation),
        },
    }
