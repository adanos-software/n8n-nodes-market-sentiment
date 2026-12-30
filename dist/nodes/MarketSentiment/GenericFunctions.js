"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getSourceCompareRows = getSourceCompareRows;
exports.getTrendingRows = getTrendingRows;
const helpers_1 = require("./helpers");
async function getSourceCompareRows(context, itemIndex, source, tickers, days) {
    const compare = async (symbols) => (0, helpers_1.extractStockRows)(await adanosGet(context, itemIndex, `/${source}/stocks/v1/compare`, {
        tickers: symbols.join(','),
        days,
    }));
    const byTicker = new Map();
    // Compare takes at most 10 tickers.
    for (let start = 0; start < tickers.length; start += 10) {
        for (const row of await compare(tickers.slice(start, start + 10))) {
            byTicker.set(row.ticker, row);
        }
    }
    const rows = [];
    for (const ticker of tickers) {
        // Compare names an alias by its main symbol (GOOG arrives as GOOGL) without saying which
        // ticker it answers. Asked alone, the only row is the answer.
        const row = byTicker.get(ticker) ?? (await compare([ticker]))[0];
        if (row) {
            rows.push({ ...row, ticker });
        }
    }
    return rows;
}
async function getTrendingRows(context, itemIndex, source, days, limit, offset, assetType) {
    const response = await adanosGet(context, itemIndex, `/${source}/stocks/v1/trending`, {
        days,
        limit,
        offset,
        type: assetType,
    });
    return (0, helpers_1.extractStockRows)(response);
}
async function adanosGet(context, itemIndex, path, qs) {
    await context.getCredentials('adanosApi', itemIndex);
    return context.helpers.httpRequestWithAuthentication.call(context, 'adanosApi', {
        method: 'GET',
        url: `${helpers_1.ADANOS_API_BASE_URL}${path}`,
        qs,
        json: true,
    });
}
