# Workflow templates

These workflows are written for the [n8n template library](https://n8n.io/workflows/). Each file imports into n8n as it is. The yellow note in the workflow holds the setup steps.

| File | What it does | Sends to | Adanos requests per month |
| --- | --- | --- | --- |
| [watchlist-brief.json](./watchlist-brief.json) | Compares your watchlist with the last brief every weekday morning | Email (SMTP) | about 70 for up to 10 tickers |
| [rising-stock-alert.json](./rising-stock-alert.json) | Alerts when a stock is rising on at least two of Reddit, X and news | Telegram | up to about 220 |
| [reddit-vs-news.json](./reddit-vs-news.json) | Finds stocks where Reddit and the news have opposite moods | Discord | up to about 180 |
| [crypto-unusual-mood.json](./crypto-unusual-mood.json) | Alerts when Reddit crypto talk is unusually loud, quiet, bullish or bearish | Email (SMTP) | about 30, plus 28 on the first run |

The first three need this community node. The crypto workflow calls the API with the HTTP Request node.

## Change a template

Edit `build.mjs`, not the JSON files, then run `node templates/build.mjs`. Before you submit a changed file, import it into a fresh n8n and run it. n8n's [submission guidelines](https://docs.n8n.io/contribute/create-templates/submission-guidelines) apply. A new creator can submit one template at a time and waits for its approval before the next one.
