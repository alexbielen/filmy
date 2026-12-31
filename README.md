# filmy

A Vue site that maps New York City film permits and compares any zip code with the median one.

## Run it

```sh
pnpm install
pnpm dev
```

## Update the data

There is no database. A script turns the permit CSV into three static files in `public/data`, which the site loads.

```sh
pnpm fetch-geo    # once per checkout: street and zip geometry from NYC Open Data
pnpm build-data   # uses the newest data/Film_Permits_YYYYMMDD.csv
```

A scheduled job only needs to save a new CSV under that name, run `pnpm build-data`, and redeploy. The CSV comes
from [dataset tg4x-b46p](https://data.cityofnewyork.us/City-Government/Film-Permits/tg4x-b46p).
The script prints how many blocks it placed; `SHOW_MISSED=1 pnpm build-data` lists the ones it couldn't.

## How permits are counted

- Each permit counts once in every zip code it names. Visitors can filter by permit type; all types start on.
- A listed zip is ignored when every block on the permit was mapped and all are over a mile from it. (320 theater
  permits on East 11 Street also list East Harlem's zip.)
- Only complete months are used. Permits with no start date are filed under the month they ended.
- Comparisons use the median zip of all 177 zip code areas, including those with no permits. Length is the
  median permit's. A zip's own yearly and monthly rates are its total divided by the time covered.
- Length is end minus start. Permits missing a time, or ending before they start, are left out of it.
- Zip areas are the city's MODZCTAs. Single-building zips are counted with the area around them.
- For the map, each parking entry ("X between Y and Z") is matched to the city's street centerlines. Each permit
  has a total weight of 1, split evenly across its blocks.

The basemap tiles come from [OpenFreeMap](https://openfreemap.org).
