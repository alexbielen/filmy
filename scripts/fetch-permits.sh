#!/bin/sh
# Saves today's copy of the city's film permits where `pnpm build-data` looks for it.
set -eu
cd "$(dirname "$0")/.."
out="data/Film_Permits_$(date +%Y%m%d).csv"
curl -fsSL --retry 3 --max-time 300 \
  'https://data.cityofnewyork.us/api/v3/views/tg4x-b46p/export.csv?accessType=DOWNLOAD' -o "$out.tmp"
mv "$out.tmp" "$out"
echo "Saved $out"
