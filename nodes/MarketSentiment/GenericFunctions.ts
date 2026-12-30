import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';

import { ADANOS_API_BASE_URL, extractStockRows, type AdanosSource, type SourceRow } from './helpers';

export async function getSourceCompareRows(
	context: IExecuteFunctions,
	itemIndex: number,
	source: AdanosSource,
	tickers: string[],
	days: number,
): Promise<SourceRow[]> {
	const compare = async (symbols: string[]) =>
		extractStockRows(
			await adanosGet(context, itemIndex, `/${source}/stocks/v1/compare`, {
				tickers: symbols.join(','),
				days,
			}),
		);
	const byTicker = new Map<string, SourceRow>();

	// Compare takes at most 10 tickers.
	for (let start = 0; start < tickers.length; start += 10) {
		for (const row of await compare(tickers.slice(start, start + 10))) {
			byTicker.set(row.ticker, row);
		}
	}

	const rows: SourceRow[] = [];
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

export async function getTrendingRows(
	context: IExecuteFunctions,
	itemIndex: number,
	source: AdanosSource,
	days: number,
	limit: number,
	offset: number,
	assetType: 'all' | 'stock' | 'etf',
): Promise<SourceRow[]> {
	const response = await adanosGet(context, itemIndex, `/${source}/stocks/v1/trending`, {
		days,
		limit,
		offset,
		type: assetType,
	});

	return extractStockRows(response);
}

async function adanosGet(
	context: IExecuteFunctions,
	itemIndex: number,
	path: string,
	qs: IDataObject,
): Promise<unknown> {
	await context.getCredentials('adanosApi', itemIndex);

	return context.helpers.httpRequestWithAuthentication.call(
		context,
		'adanosApi',
		{
			method: 'GET',
			url: `${ADANOS_API_BASE_URL}${path}`,
			qs,
			json: true,
		},
	);
}
