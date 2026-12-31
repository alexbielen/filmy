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
pnpm fetch-geo      # street and zip geometry from NYC Open Data
pnpm fetch-permits  # today's permits, from dataset tg4x-b46p
pnpm build-data     # uses the newest data/Film_Permits_YYYYMMDD.csv
```

GitHub Actions does this daily (`.github/workflows/site.yml`), commits `public/data` when it changes, and redeploys.
You can also start it by hand from the repository's Actions tab. If a download looks wrong, such as far fewer
permits than before, the job fails and the published data stays as it was.

The city [releases permits about three months late](https://data.cityofnewyork.us/City-Government/Film-Permits/tg4x-b46p),
and the site only counts complete months, so most of the visible change comes once a month.

The script prints how many blocks it placed; `SHOW_MISSED=1 pnpm build-data` lists the ones it couldn't.

## Hosting

The same workflow publishes the site to GitHub Pages after every push to `main` and every data refresh. In a new
repository, first set Settings > Pages > Source to "GitHub Actions".

## Accessibility

The site aims for WCAG 2.2 AA. After `pnpm build`, `pnpm test:a11y` checks it at desktop and phone sizes, day and night, with axe,
plus tests for focus, screen reader announcements, target size, narrow screens and text spacing. It needs Google
Chrome, and the site isn't deployed if it fails. Automated checks can't find everything, so also try changes with a
keyboard and a screen reader.

## How permits are counted

- Each permit counts as one shoot, once in every zip code it names. Visitors can filter by permit type; all start on.
- Theater load-in and load-out permits are left out, since nothing is being filmed.
- A listed zip is ignored when every block on the permit was mapped and all are over a mile from it.
- Only complete months are used. Permits with no start date are filed under the month they ended.
- Comparisons use the median zip of all 177 zip code areas, including those with no permits. Length is the
  median permit's. A zip's own yearly and monthly rates are its total divided by the time covered.
- Length is end minus start. Permits missing a time, or ending before they start, are left out of it.
- Zip areas are the city's MODZCTAs. Single-building zips are counted with the area around them.
- For the map, each parking entry ("X between Y and Z") is matched to the city's street centerlines. Each permit
  has a total weight of 1, split evenly across its blocks.

The basemap tiles come from [OpenFreeMap](https://openfreemap.org).
