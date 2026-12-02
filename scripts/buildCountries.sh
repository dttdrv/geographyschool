#!/bin/sh
# Rebuilds, from Natural Earth 10m (public domain):
#   public/data/countries.json     political map tints
#   public/data/countryIndex.json  where each country is and how big, for search
#   public/data/capitals.json      every national capital, for search
# usage: scripts/buildCountries.sh [simplify-percent]
set -eu
tmp=$(mktemp -d)
out="$(dirname "$0")/../public/data"
curl -fsSL -o "$tmp/ne.geojson" https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_0_countries.geojson
npx -y mapshaper@0.6.102 "$tmp/ne.geojson" \
  -filter-fields ADM0_A3,MAPCOLOR7 -rename-fields iso=ADM0_A3,color=MAPCOLOR7 \
  -simplify "${1:-10}%" keep-shapes -clean \
  -o precision=0.001 format=geojson "$out/countries.json"
# km is the side of a square with the country's area: search turns it into a zoom level
npx -y mapshaper@0.6.102 "$tmp/ne.geojson" \
  -filter 'ISO_A2_EH != "-99"' \
  -each 'code=ISO_A2_EH, lat=+LABEL_Y.toFixed(2), lng=+LABEL_X.toFixed(2), km=Math.round(Math.sqrt(this.area) / 1000), pop=POP_EST' \
  -filter-fields code,lat,lng,km,pop \
  -o format=json "$out/countryIndex.json"
curl -fsSL -o "$tmp/places.geojson" https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_110m_populated_places.geojson
npx -y mapshaper@0.6.102 "$tmp/places.geojson" \
  -filter 'ADM0CAP == 1 && ISO_A2 != "-99"' \
  -each 'code=ISO_A2, name=NAME, it=NAME_IT, lat=+LATITUDE.toFixed(4), lng=+LONGITUDE.toFixed(4), pop=POP_MAX' \
  -filter-fields code,name,it,lat,lng,pop \
  -o format=json "$out/capitals.json"
rm -r "$tmp"
