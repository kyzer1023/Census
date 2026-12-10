# Census

Census is a CoinGecko hackathon project for researching publicly traded companies with digital asset treasuries.

Its research objective is to investigate whether a company's digital asset treasury strategy translates into meaningful economic value and cryptocurrency exposure for shareholders, and to identify the factors that influence that outcome.

In the Analytics MVP, a backend agent researches each company with read-only tools, checks its figures against the sources, and publishes insight reports with evidence and source links. DFDV is the first company and the benchmark the team verifies by hand. The [MVP plan](docs/mvp.md) records the agent design, team assignments, and follow-up work.

## Run the mobile starter

Run these commands from the repository root.

```sh
cd mobile
npm ci
npm start
```

Scan the development server's QR code on a phone with Expo Go installed and connected to the same network. For a browser preview, run `npm run web` from `mobile/`.

## API credentials

The starter runs without credentials. The [environment template](.env.example) lists the planned backend variables. Set real values in the backend's environment or in a local Git-ignored `.env` file. Expo calls the Census backend and receives the data it needs to render the dashboard.
