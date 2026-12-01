#!/usr/bin/env python3
"""Fetch static snapshot of San Francisco ZCTA health prevalence from CDC PLACES and US Census TIGERweb."""

import json
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

SF_ZCTAS = {
    "94102": "Tenderloin / Civic Center / Hayes Valley",
    "94103": "SoMa / Mission (North)",
    "94104": "Financial District",
    "94105": "Rincon Hill / South Beach",
    "94107": "Potrero Hill / Dogpatch",
    "94108": "Chinatown / Nob Hill (East)",
    "94109": "Nob Hill / Russian Hill / Polk",
    "94110": "Mission / Bernal Heights",
    "94111": "Embarcadero / Jackson Square",
    "94112": "Excelsior / Ingleside / Outer Mission",
    "94114": "Castro / Noe Valley",
    "94115": "Pacific Heights / Western Addition / Japantown",
    "94116": "Sunset (Inner/Outer) / Parkside",
    "94117": "Haight-Ashbury / Cole Valley",
    "94118": "Inner Richmond / Lone Mountain",
    "94121": "Outer Richmond / Sea Cliff",
    "94122": "Outer Sunset / Golden Gate Park",
    "94123": "Marina / Cow Hollow",
    "94124": "Bayview / Hunters Point",
    "94127": "West Portal / St. Francis Wood / Miraloma",
    "94129": "Presidio",
    "94130": "Treasure Island / Yerba Buena",
    "94131": "Twin Peaks / Diamond Heights / Glen Park",
    "94132": "Lake Merced / Stonestown / SFSU",
    "94133": "North Beach / Telegraph Hill",
    "94134": "Visitacion Valley / Portola",
    "94158": "Mission Bay",
}

def fetch_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": "sf-kidney-map/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))

def fetch_places(dataset_id: str, measures: list[str]):
    z_clause = ",".join(f"'{z}'" for z in SF_ZCTAS)
    m_clause = ",".join(f"'{m}'" for m in measures)
    url = f"https://data.cdc.gov/resource/{dataset_id}.json?" + urllib.parse.urlencode({
        "$where": f"locationid in ({z_clause}) AND measureid in ({m_clause})",
        "$limit": 5000,
    })
    return fetch_json(url)

def fetch_boundaries():
    z_clause = ",".join(f"'{z}'" for z in SF_ZCTAS)
    url = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/PUMA_TAD_TAZ_UGA_ZCTA/MapServer/1/query?" + urllib.parse.urlencode({
        "where": f"ZCTA5 in ({z_clause})",
        "outFields": "ZCTA5,AREALAND,CENTLAT,CENTLON,POP100",
        "outSR": "4326",
        "maxAllowableOffset": "0.0001",
        "f": "geojson",
    })
    return fetch_json(url)

def main():
    places_2023 = fetch_places("9umn-c3jf", ["KIDNEY", "DIABETES", "BPHIGH"])
    places_2025 = fetch_places("qnzd-25i4", ["DIABETES", "BPHIGH"])
    geo = fetch_boundaries()

    metrics_by_zip = {z: {} for z in SF_ZCTAS}

    for row in places_2023:
        z = row["locationid"]
        m = row["measureid"]
        if z in metrics_by_zip and m == "KIDNEY":
            metrics_by_zip[z]["kidney_2023"] = {
                "value": float(row["data_value"]),
                "low_ci": float(row["low_confidence_limit"]),
                "high_ci": float(row["high_confidence_limit"]),
                "year": row["year"],
                "release": "PLACES 2023",
                "dataset_id": "9umn-c3jf",
                "pop_ref": int(row["totalpopulation"]),
            }
        elif z in metrics_by_zip and m in ("DIABETES", "BPHIGH"):
            metrics_by_zip[z][f"{m.lower()}_2023"] = {
                "value": float(row["data_value"]),
                "low_ci": float(row["low_confidence_limit"]),
                "high_ci": float(row["high_confidence_limit"]),
                "year": row["year"],
                "release": "PLACES 2023",
                "dataset_id": "9umn-c3jf",
            }

    for row in places_2025:
        z = row["locationid"]
        m = row["measureid"]
        if z in metrics_by_zip:
            metrics_by_zip[z][f"{m.lower()}_2025"] = {
                "value": float(row["data_value"]),
                "low_ci": float(row["low_confidence_limit"]),
                "high_ci": float(row["high_confidence_limit"]),
                "year": row["year"],
                "release": "PLACES 2025",
                "dataset_id": "qnzd-25i4",
                "total_pop": int(row["totalpopulation"]),
                "adult_pop_18plus": int(row["totalpop18plus"]),
            }

    features = []
    for feat in sorted(geo["features"], key=lambda f: f["properties"]["ZCTA5"]):
        p = feat["properties"]
        z = p["ZCTA5"]
        m = metrics_by_zip.get(z, {})
        bp25 = m.get("bphigh_2025", {})
        features.append({
            "type": "Feature",
            "properties": {
                "zcta": z,
                "neighborhood": SF_ZCTAS.get(z, ""),
                "total_pop": bp25.get("total_pop") or p.get("POP100"),
                "adult_pop_18plus": bp25.get("adult_pop_18plus"),
                "area_sq_km": round(float(p["AREALAND"]) / 1_000_000, 2),
                "centroid": [float(p["CENTLAT"]), float(p["CENTLON"])],
                "metrics": m,
            },
            "geometry": feat["geometry"],
        })

    out = {
        "type": "FeatureCollection",
        "metadata": {
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "city": "San Francisco, CA",
            "zcta_count": len(features),
            "sources": {
                "kidney_2023": {
                    "title": "CDC PLACES: Local Data for Better Health, ZCTA Data 2023 Release",
                    "dataset_id": "9umn-c3jf",
                    "brfss_year": "2021",
                    "note": "Chronic Kidney Disease (KIDNEY) was discontinued starting with the PLACES 2024 release.",
                },
                "places_2025": {
                    "title": "CDC PLACES: Local Data for Better Health, ZCTA Data 2025 Release",
                    "dataset_id": "qnzd-25i4",
                    "brfss_year": "2023",
                    "measures": ["DIABETES", "BPHIGH"],
                },
                "boundaries": {
                    "title": "US Census TIGERweb 2020 Census ZCTA Boundaries",
                    "layer": "PUMA_TAD_TAZ_UGA_ZCTA/MapServer/1",
                },
            },
        },
        "features": features,
    }

    out_path = Path(__file__).resolve().parent.parent / "data" / "sf_health_zcta.geojson"
    out_path.write_text(json.dumps(out, separators=(",", ":")))
    print(f"Wrote {out_path} ({out_path.stat().st_size} bytes, {len(features)} ZCTAs)")

if __name__ == "__main__":
    main()
