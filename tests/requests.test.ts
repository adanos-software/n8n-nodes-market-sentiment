import type { IExecuteFunctions } from 'n8n-workflow';
import { describe, expect, it, vi } from 'vitest';

import { AdanosApi } from '../credentials/AdanosApi.credentials';
import { getSourceCompareRows } from '../nodes/MarketSentiment/GenericFunctions';

describe('compare requests', () => {
	it('splits a long watchlist and matches a ticker that Adanos lists under another symbol', async () => {
		const request = vi.fn(async (_credential: string, { qs }: { qs: { tickers: string } }) => ({
			stocks: qs.tickers
				.split(',')
				.map((ticker) => ({ ticker: ticker === 'GOOG' ? 'GOOGL' : ticker, mentions: 5 }))
				.reverse(),
		}));
		const context = {
			getCredentials: async () => ({}),
			helpers: { httpRequestWithAuthentication: request },
		} as unknown as IExecuteFunctions;
		const watchlist = ['GOOG', ...Array.from({ length: 11 }, (_, index) => `STK${index}`)];

		const rows = await getSourceCompareRows(context, 0, 'reddit', watchlist, 7);

		expect(rows.map((row) => row.ticker)).toEqual(watchlist);
		expect(request.mock.calls.map(([, options]) => options.qs.tickers.split(',').length)).toEqual([10, 2, 1]);
	});

	it('tests the credential against an endpoint that needs a key', () => {
		expect(new AdanosApi().test.request.url).toBe('/reddit/stocks/v1/stats');
	});
});
