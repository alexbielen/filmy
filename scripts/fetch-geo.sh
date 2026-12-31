#!/bin/sh
# Street and zip geometry from NYC Open Data. Changes rarely; run once per checkout.
set -eu
cd "$(dirname "$0")/.."
mkdir -p data/geo
base=https://data.cityofnewyork.us/resource
curl -fsS "$base/inkn-q76z.json?\$select=full_street_name,street_name,boroughcode,l_zip,r_zip,rw_type,the_geom&\$limit=200000&\$order=physicalid" -o data/geo/centerline.json.tmp
mv data/geo/centerline.json.tmp data/geo/centerline.json
curl -fsS "$base/pri4-ifjk.geojson?\$select=modzcta,label,zcta,the_geom&\$limit=300" -o data/geo/modzcta.geojson.tmp
mv data/geo/modzcta.geojson.tmp data/geo/modzcta.geojson
