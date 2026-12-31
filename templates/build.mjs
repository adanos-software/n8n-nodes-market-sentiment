// Builds the n8n template JSON files in this folder: node templates/build.mjs
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const DIR = new URL('.', import.meta.url);
const uuid = (seed) => createHash('md5').update(seed).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');

const node = (name, type, typeVersion, position, parameters, extra = {}) => ({ name, type, typeVersion, position, parameters, ...extra });
const code = (name, position, jsCode) => node(name, 'n8n-nodes-base.code', 2, position, { jsCode: jsCode.trim() });
const cron = (name, position, expression) =>
	node(name, 'n8n-nodes-base.scheduleTrigger', 1.3, position, { rule: { interval: [{ field: 'cronExpression', expression }] } });
const settings = (name, position, values) =>
	node(name, 'n8n-nodes-base.set', 3.4, position, {
		assignments: {
			assignments: Object.entries(values).map(([key, value]) => ({ id: uuid(name + key), name: key, value, type: typeof value })),
		},
		options: {},
	});
const RETRY = { retryOnFail: true, maxTries: 3, waitBetweenTries: 5000 };
const adanos = (name, position, parameters) =>
	node(name, 'n8n-nodes-market-sentiment.marketSentiment', 1, position, parameters, RETRY);
const explain = (name, position, url) =>
	node(name, 'n8n-nodes-base.httpRequest', 4.2, position,
		{ url, authentication: 'predefinedCredentialType', nodeCredentialType: 'adanosApi', options: {} },
		{ onError: 'continueRegularOutput' });

const tableRef = (table) => ({ __rl: true, mode: 'name', value: table });
const createTable = (name, position, table, columns) =>
	node(name, 'n8n-nodes-base.dataTable', 1.1, position, {
		resource: 'table', operation: 'create', tableName: table,
		columns: { column: Object.entries(columns).map(([key, type]) => ({ name: key, type })) },
		options: { createIfNotExists: true },
	}, { executeOnce: true });
const loadRows = (name, position, table, orderByColumn, limit) =>
	node(name, 'n8n-nodes-base.dataTable', 1.1, position, {
		operation: 'get', dataTableId: tableRef(table), limit, orderBy: true, orderByColumn, orderByDirection: 'DESC',
	}, { executeOnce: true, alwaysOutputData: true });
const saveRows = (name, position, table, columns, keys, value = (key) => `={{ $json.${key} }}`) =>
	node(name, 'n8n-nodes-base.dataTable', 1.1, position, {
		operation: 'upsert', dataTableId: tableRef(table), matchType: 'allConditions',
		filters: { conditions: keys.map((key) => ({ keyName: key, keyValue: value(key) })) },
		columns: {
			mappingMode: 'defineBelow',
			value: Object.fromEntries(Object.keys(columns).map((key) => [key, value(key)])),
			matchingColumns: [],
			schema: Object.entries(columns).map(([id, type]) => ({ id, displayName: id, required: false, defaultMatch: false, display: true, type, readOnly: false, removed: false })),
			attemptToConvertTypes: false, convertFieldsToString: false,
		},
		options: {},
	});
const email = (name, position) =>
	node(name, 'n8n-nodes-base.emailSend', 2.1, position, {
		fromEmail: "={{ $('Settings').first().json.emailFrom }}", toEmail: "={{ $('Settings').first().json.emailTo }}",
		subject: '={{ $json.subject }}', html: '={{ $json.html }}', options: { appendAttribution: false },
	});

const note = (content, [x, y], width, height, color) =>
	node(`Note ${x} ${y}`, 'n8n-nodes-base.stickyNote', 1, [x, y], { content: content.trim(), width, height, ...(color && { color }) });
const section = (content, x, width, y = 0, height = 340) => note(content, [x, y], width, height, 7);

function template(file, name, nodes, edges) {
	const connections = {};
	for (const [from, to, input = 0, output = 0] of edges) {
		connections[from] ??= { main: [[]] };
		(connections[from].main[output] ??= []).push({ node: to, type: 'main', index: input });
	}
	const withIds = nodes.map(({ name: nodeName, ...rest }) => ({ parameters: rest.parameters, id: uuid(file + nodeName), name: nodeName, ...rest }));
	writeFileSync(new URL(`${file}.json`, DIR), `${JSON.stringify({ name, nodes: withIds, connections, settings: { executionOrder: 'v1' } }, null, 2)}\n`);
}
const chain = (...names) => names.slice(1).map((to, index) => [names[index], to]);

// Shared by the Code nodes that write HTML.
const ESCAPE = `const escapeHtml = (text) => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');`;
const PLAN = 'Create a free API key at [adanos.com/register](https://adanos.com/register). The free plan has 250 requests a month and is for personal, non-commercial use.';
const INSTALL = 'Install the verified community node `n8n-nodes-market-sentiment` (tested with 0.1.6 on n8n 2.50.23) from the nodes panel, or on self-hosted n8n in **Settings > Community nodes**. [Installation help](https://docs.n8n.io/integrations/community-nodes/installation-and-management)';

// 1. Watchlist brief ---------------------------------------------------------
{
	const columns = { ticker: 'string', briefDate: 'string', attention: 'number', mood: 'number', mentions: 'number' };
	const table = 'watchlist_sentiment_history';
	template('watchlist-brief', 'Email a morning brief of sentiment changes in your stock watchlist', [
		note(`
### How it works
This workflow is for private investors who want to know what changed around their stocks before the market opens. Every weekday morning it checks your watchlist on Reddit, X and financial news, compares each stock with your last brief and emails you a table.

Stocks with a jump in attention or a swing in mood come first. The readings are saved in an n8n data table for the next comparison.

### Setup
1. ${INSTALL}
2. ${PLAN}
3. Add the key as an **Adanos API** credential in **Get watchlist sentiment**.
4. Add your mail server as an SMTP credential in **Email the brief**.
5. Enter your tickers and email addresses in **Settings**. Use a company's main symbol, such as GOOGL or BRK, not BRK.B.
6. Set your time zone in the workflow settings, run the workflow once, then publish it.

The first brief has no comparison. The workflow creates its data table itself.

### Customization
Attention is a score from 0 to 100, mood the bullish minus the bearish share of mentions. \`attentionJump\` and \`moodSwing\` are the changes in points that get marked. Stocks below \`minMentions\` mentions are never marked. Up to 10 tickers use 3 requests per run, about 70 a month. Each further 10 add 3.

### Limitations
Numbers cover yesterday and today so far (UTC), so keep the run time fixed. A misspelled ticker shows no mentions. This is not investment advice.
`, [-560, -120], 500, 740),
		section('## Settings and watchlist\nYour tickers are cleaned up and checked. The history table is created on the first run.', 0, 880),
		section('## Compare with the last brief\nOne request per source covers 10 tickers. The history holds what you saw last time.', 900, 660),
		section('## Send and remember\nReadings are saved after the email went out. A second run on the same day replaces the readings, but sends the email again.', 1580, 660),
		cron('Every weekday at 8:00', [60, 140], '0 8 * * 1-5'),
		settings('Settings', [280, 140], {
			tickers: 'NVDA, TSLA, AAPL, AMD, PLTR', emailFrom: 'you@example.com', emailTo: 'you@example.com',
			attentionJump: 10, moodSwing: 15, minMentions: 20,
		}),
		createTable('Create history table if missing', [500, 140], table, columns),
		code('Check watchlist', [700, 140], `
const entries = $('Settings').first().json.tickers.split(/[\\s,;]+/).map((entry) => entry.replace(/^\\$/, '').toUpperCase()).filter(Boolean);
const tickers = [...new Set(entries)];
const valid = tickers.filter((ticker) => /^[A-Z0-9]{1,10}([.-][A-Z]{1,3})?$/.test(ticker));
if (valid.length === 0) {
  throw new Error('No valid ticker in Settings. Use a list such as NVDA, TSLA, AAPL.');
}
const skipped = tickers.filter((ticker) => !valid.includes(ticker));
return valid.map((ticker) => ({ json: { ticker, skipped } }));
`),
		adanos('Get watchlist sentiment', [960, 140], {
			operation: 'enrichIncomingItems', tickerField: 'ticker', targetField: 'sentiment', sources: ['reddit', 'x', 'news'], days: 2, includeSources: true,
		}),
		loadRows('Load earlier readings', [1180, 140], table, 'briefDate', 1000),
		code('Build the brief', [1400, 140], `
const { attentionJump, moodSwing, minMentions } = $('Settings').first().json;
const today = $now.toUTC().toISODate();
${ESCAPE}
const signed = (value) => (value > 0 ? '+' : '') + value;

// Rows arrive newest first, so the first earlier row per ticker is the last brief.
const previousByTicker = new Map();
for (const { json: row } of $input.all()) {
  if (row.ticker && row.briefDate < today && !previousByTicker.has(row.ticker)) previousByTicker.set(row.ticker, row);
}

const stocks = $('Get watchlist sentiment').all().map(({ json: { ticker, sentiment } }) => {
  const sources = Object.values(sentiment?.sources ?? {});
  const rated = sources.filter((source) => source.activity > 0 && source.bullishPct !== null && source.bearishPct !== null);
  const mentions = sources.reduce((sum, source) => sum + (source.activity ?? 0), 0);
  const ratedMentions = rated.reduce((sum, source) => sum + source.activity, 0);
  // Mood is bullish minus bearish percent, weighted by mentions.
  const mood = ratedMentions
    ? Math.round(rated.reduce((sum, source) => sum + (source.bullishPct - source.bearishPct) * source.activity, 0) / ratedMentions)
    : null;
  const attention = Math.round(sentiment?.averageBuzz ?? 0);
  const previous = previousByTicker.get(ticker);
  const changes = [];
  if (previous && Math.max(mentions, previous.mentions) >= minMentions) {
    const attentionChange = attention - previous.attention;
    if (Math.abs(attentionChange) >= attentionJump) changes.push('attention ' + signed(attentionChange));
    if (mood !== null && previous.mood !== null && Math.abs(mood - previous.mood) >= moodSwing) {
      changes.push('mood ' + signed(previous.mood) + ' to ' + signed(mood));
    }
  }
  return {
    ticker, company: sentiment?.companyName ?? '', attention, mood, mentions, changes, previousDate: previous?.briefDate,
    bySource: ['reddit', 'x', 'news'].map((key) => sentiment?.sources?.[key]?.activity ?? 0),
  };
}).sort((a, b) => b.changes.length - a.changes.length || b.attention - a.attention);

const moodLabel = (mood) => mood === null ? 'no rating' : (mood > 2 ? 'bullish ' : mood < -2 ? 'bearish ' : 'even ') + signed(mood);
const cell = (content, align = 'left') => '<td style="padding:8px;border-bottom:1px solid #ddd;text-align:' + align + '">' + content + '</td>';
const rows = stocks.map((stock) => '<tr>'
  + cell('<b>' + escapeHtml(stock.ticker) + '</b><br><small>' + escapeHtml(stock.company) + '</small>')
  + cell(stock.attention, 'right')
  + cell(moodLabel(stock.mood))
  + stock.bySource.map((count) => cell(count, 'right')).join('')
  + cell(stock.changes.length ? '<b>' + stock.changes.join(', ') + '</b>' : stock.mentions === 0 ? 'no mentions' : stock.previousDate ? 'no big change' : 'first reading')
  + '</tr>').join('');
const head = ['Stock', 'Attention', 'Mood', 'Reddit', 'X', 'News', 'Since the last brief']
  .map((title) => '<th style="padding:8px;text-align:' + (['Attention', 'Reddit', 'X', 'News'].includes(title) ? 'right' : 'left') + ';border-bottom:2px solid #333">' + title + '</th>').join('');
const changed = stocks.filter((stock) => stock.changes.length).map((stock) => stock.ticker);
const skipped = $('Check watchlist').first().json.skipped;

return [{ json: {
  subject: 'Watchlist brief ' + today + ': ' + (changed.length ? 'changes in ' + changed.join(', ') : previousByTicker.size ? 'no big changes' : 'first readings'),
  html: '<div style="font-family:Arial,sans-serif;font-size:14px;color:#222">'
    + '<table style="border-collapse:collapse"><tr>' + head + '</tr>' + rows + '</table>'
    + '<p><small>Attention is the average Adanos Buzz Score of the three sources, from 0 to 100. Mood is the bullish minus the bearish share of mentions, in points. Reddit, X and News show the number of mentions yesterday and today so far (UTC).</small></p>'
    + (skipped.length ? '<p>Skipped, not a valid ticker: ' + escapeHtml(skipped.join(', ')) + '</p>' : '')
    + '<p><small>Data: <a href="https://adanos.com">Adanos</a>. Not investment advice.</small></p></div>',
  readings: stocks.map(({ ticker, attention, mood, mentions }) => ({ ticker, briefDate: today, attention, mood, mentions })),
} }];
`),
		email('Email the brief', [1640, 140]),
		code('List readings to save', [1860, 140], `return $('Build the brief').first().json.readings.map((json) => ({ json }));`),
		saveRows('Save readings', [2080, 140], table, columns, ['ticker', 'briefDate']),
	], chain('Every weekday at 8:00', 'Settings', 'Create history table if missing', 'Check watchlist', 'Get watchlist sentiment', 'Load earlier readings', 'Build the brief', 'Email the brief', 'List readings to save', 'Save readings'));
}

// 2. Multi-source alert ------------------------------------------------------
{
	const columns = { ticker: 'string', alertedAt: 'string' };
	const table = 'rising_stock_alerts';
	const trending = (name, y, source) => adanos(name, [960, y], { operation: 'getTrendingStocks', source, trendingDays: 2, limit: 100, assetType: 'stock' });
	template('rising-stock-alert', 'Send Telegram alerts when a stock is rising on Reddit, X and in the news', [
		note(`
### How it works
This workflow is for traders who want to notice a stock when several communities pick it up, not after one viral post. Twice every weekday it loads the 100 most discussed stocks on Reddit, X and in financial news. A stock qualifies when its activity is rising on at least two of them. Rising means more activity in the last 3 days than in the 3 days before.

The two strongest go to Telegram with a short explanation of the interest. A data table remembers each alert, so the same stock stays quiet for three days.

### Setup
1. ${INSTALL}
2. ${PLAN}
3. Add the key as an **Adanos API** credential in the three **Get ... stocks** nodes and in **Explain the interest**.
4. Create a bot with [BotFather](https://t.me/botfather) and add its token as a Telegram credential in **Send Telegram alert**. 
5. Send your bot a message, get your [chat ID](https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.telegram/common-issues/) and enter it in **Settings**.
6. Set your time zone in the workflow settings, run the workflow once, then publish it.

### Customization
\`ignoreTickers\` starts with NVDA and TSLA, which people discuss every day. \`minBuzz\` is the lowest Buzz Score (0 to 100) that counts, \`quietDays\` the pause per stock. With \`maxAlerts\` 2 a run uses at most 5 requests, about 220 a month. Each further alert can add 44.

### Limitations
No message means no stock qualified. Counts cover yesterday and today so far (UTC). Explanations are AI-generated from the last 7 days. This is not investment advice.
`, [-560, -220], 500, 700),
		section('## Settings and alert log\nThe log table is created on the first run. It holds the last alert per stock.', 0, 880, -160, 700),
		section('## Find stocks rising on several sources\nOne request per source. Ignored stocks and stocks from recent alerts drop out.', 900, 660, -160, 700),
		section('## Explain, alert and remember\nIf no explanation is available, the alert goes out without one. A stock is logged only after its alert was sent, and a failed alert stops the run with an error.', 1580, 880, -160, 700),
		cron('Weekdays at 9:00 and 13:00', [60, 160], '0 9,13 * * 1-5'),
		settings('Settings', [280, 160], {
			telegramChatId: 'YOUR_CHAT_ID', ignoreTickers: 'NVDA, TSLA', minSources: 2, minBuzz: 50, quietDays: 3, maxAlerts: 2,
		}),
		createTable('Create alert log if missing', [500, 160], table, columns),
		loadRows('Load alert log', [720, 160], table, 'alertedAt', 1000),
		trending('Get rising Reddit stocks', -40, 'reddit'),
		trending('Get rising X stocks', 160, 'x'),
		trending('Get rising news stocks', 360, 'news'),
		node('Combine the three lists', 'n8n-nodes-base.merge', 3.2, [1180, 144], { numberInputs: 3 }),
		code('Pick stocks to alert', [1400, 160], `
const { ignoreTickers, minSources, minBuzz, quietDays, maxAlerts } = $('Settings').first().json;
const ignored = new Set(ignoreTickers.toUpperCase().split(/[\\s,;$]+/));
const quietSince = $now.minus({ days: quietDays }).toMillis();
const recent = new Set($('Load alert log').all().map((item) => item.json)
  .filter((row) => row.ticker && Date.parse(row.alertedAt) > quietSince).map((row) => row.ticker));

const byTicker = new Map();
for (const { json: row } of $input.all()) {
  if (row.trend !== 'rising' || row.buzzScore < minBuzz || ignored.has(row.ticker) || recent.has(row.ticker)) continue;
  byTicker.set(row.ticker, [...(byTicker.get(row.ticker) ?? []), row]);
}

return [...byTicker.values()]
  .filter((rows) => rows.length >= minSources)
  .map((rows) => {
    rows.sort((a, b) => b.buzzScore - a.buzzScore);
    return {
      ticker: rows[0].ticker,
      company: rows[0].companyName,
      strongestSource: rows[0].source,
      averageBuzz: rows.reduce((sum, row) => sum + row.buzzScore, 0) / rows.length,
      sources: rows.map(({ sourceLabel, activity, buzzScore, bullishPct, bearishPct }) => ({ sourceLabel, activity, buzzScore, bullishPct, bearishPct })),
    };
  })
  .sort((a, b) => b.sources.length - a.sources.length || b.averageBuzz - a.averageBuzz)
  .slice(0, maxAlerts)
  .map((json) => ({ json }));
`),
		explain('Explain the interest', [1640, 160], '=https://api.adanos.com/{{ $json.strongestSource }}/stocks/v1/stock/{{ encodeURIComponent($json.ticker) }}/explain'),
		code('Write alert text', [1860, 160], `
${ESCAPE}
return $input.all().map((item, index) => {
  const stock = $('Pick stocks to alert').all()[index].json;
  const lines = stock.sources.map((source) => '• ' + source.sourceLabel + ': ' + source.activity + ' mentions, buzz ' + Math.round(source.buzzScore)
    + (source.bullishPct === null ? '' : ', ' + source.bullishPct + '% bullish, ' + source.bearishPct + '% bearish'));
  const text = [
    '<b>' + escapeHtml(stock.ticker) + '</b> ' + escapeHtml(stock.company) + ' is rising on ' + stock.sources.length + (stock.sources.length === 1 ? ' source' : ' sources'),
    ...lines,
    ...(item.json.explanation ? ['', 'Why (AI summary, last 7 days): ' + escapeHtml(item.json.explanation)] : []),
  ].join('\\n');
  return { json: { ticker: stock.ticker, text }, pairedItem: index };
});
`),
		node('Send Telegram alert', 'n8n-nodes-base.telegram', 1.2, [2080, 160], {
			chatId: "={{ $('Settings').first().json.telegramChatId }}", text: '={{ $json.text }}',
			additionalFields: { parse_mode: 'HTML', appendAttribution: false },
		}, { onError: 'continueErrorOutput' }),
		saveRows('Log the alert', [2300, 160], table, columns, ['ticker'], (key) =>
			key === 'ticker' ? "={{ $('Write alert text').item.json.ticker }}" : '={{ $now.toUTC().toISO() }}'),
		node('Report failed alert', 'n8n-nodes-base.stopAndError', 1, [2300, 340], {
			errorMessage: "=Telegram did not accept the alert for {{ $('Write alert text').item.json.ticker }}: {{ $json.error }}",
		}),
	], [
		...chain('Weekdays at 9:00 and 13:00', 'Settings', 'Create alert log if missing', 'Load alert log'),
		...['Get rising Reddit stocks', 'Get rising X stocks', 'Get rising news stocks'].flatMap((name, input) => [
			['Load alert log', name], [name, 'Combine the three lists', input]]),
		...chain('Combine the three lists', 'Pick stocks to alert', 'Explain the interest', 'Write alert text', 'Send Telegram alert', 'Log the alert'),
		['Send Telegram alert', 'Report failed alert', 0, 1],
	]);
}

// 3. Reddit against the news -------------------------------------------------
{
	const columns = { day: 'string', ticker: 'string', redditMood: 'number', newsMood: 'number', redditSays: 'string', newsSays: 'string' };
	const table = 'reddit_news_disagreements';
	const trending = (name, y, source) => adanos(name, [740, y], { operation: 'getTrendingStocks', source, trendingDays: 2, limit: 100, assetType: 'stock' });
	template('reddit-vs-news', 'Find stocks where Reddit and financial news disagree and post them to Discord', [
		note(`
### How it works
This workflow is for investors looking for research ideas. It finds stocks where Reddit is bullish while the news is bearish, or the other way round.

Every weekday afternoon it loads the 100 most discussed stocks from both sources and compares the mood of stocks on both lists. For the three widest gaps it asks why each side talks about the stock. You get both answers next to each other in Discord, and a data table keeps them so you can check later which side was right.

### Setup
1. ${INSTALL}
2. ${PLAN}
3. Add the key as an **Adanos API** credential in the two **Get ... stocks** nodes and the two **Ask why ...** nodes.
4. In your Discord channel settings, create a webhook under **Integrations**. Add its URL as a Discord Webhook credential in **Post to Discord**.
5. Set your time zone in the workflow settings, run the workflow once, then publish it.

### Customization
\`minGap\` is the smallest difference in mood, in points. Lower it for more results, or raise the mention limits for better supported ones. With \`maxStocks\` 3 a run uses up to 8 requests, about 180 a month.

### Limitations
Without a clear disagreement nothing is posted. Mood is the bullish minus the bearish share of mentions, yesterday and today so far (UTC). The explanations are AI-generated from the last 7 days. This is not investment advice.
`, [-560, -220], 500, 700),
		section('## Settings and history\nThe history table is created on the first run.', 0, 660, -160, 600),
		section('## Find opposite moods\nBoth sources need enough mentions, and one must be bullish while the other is bearish.', 680, 660, -160, 600),
		section('## Ask both sides why\nA missing explanation does not stop the workflow.', 1360, 440, -160, 600),
		section('## Post and keep\nOne message per stock. A second run on the same day replaces the saved row, but posts again.', 1820, 660, -160, 600),
		cron('Every weekday at 17:00', [60, 120], '0 17 * * 1-5'),
		settings('Settings', [280, 120], { minRedditMentions: 15, minNewsMentions: 10, minGap: 20, maxStocks: 3 }),
		createTable('Create history table if missing', [500, 120], table, columns),
		trending('Get Reddit stocks', 20, 'reddit'),
		trending('Get news stocks', 220, 'news'),
		node('Combine both lists', 'n8n-nodes-base.merge', 3.2, [960, 120], {}),
		code('Find disagreements', [1180, 120], `
const { minRedditMentions, minNewsMentions, minGap, maxStocks } = $('Settings').first().json;
const enough = { reddit: minRedditMentions, news: minNewsMentions };
const byTicker = new Map();
for (const { json: row } of $input.all()) {
  if (row.activity < enough[row.source] || row.bullishPct === null || row.bearishPct === null) continue;
  const stock = byTicker.get(row.ticker) ?? { ticker: row.ticker, company: row.companyName };
  stock[row.source] = { mood: row.bullishPct - row.bearishPct, mentions: row.activity };
  byTicker.set(row.ticker, stock);
}
const gap = (stock) => Math.abs(stock.reddit.mood - stock.news.mood);
return [...byTicker.values()]
  .filter((stock) => stock.reddit && stock.news && stock.reddit.mood * stock.news.mood < 0 && gap(stock) >= minGap)
  .sort((a, b) => gap(b) - gap(a))
  .slice(0, maxStocks)
  .map((json) => ({ json }));
`),
		explain('Ask why on Reddit', [1420, 120], "=https://api.adanos.com/reddit/stocks/v1/stock/{{ encodeURIComponent($json.ticker) }}/explain"),
		explain('Ask why in the news', [1640, 120], "=https://api.adanos.com/news/stocks/v1/stock/{{ encodeURIComponent($('Find disagreements').item.json.ticker) }}/explain"),
		code('Write the comparison', [1880, 120], `
const signed = (value) => (value > 0 ? '+' : '') + value;
const day = $now.toUTC().toISODate();
const redditAnswers = $('Ask why on Reddit').all();
return $('Find disagreements').all().map(({ json: stock }, index) => {
  const redditSays = redditAnswers[index].json.explanation ?? 'No explanation available.';
  const newsSays = $input.all()[index].json.explanation ?? 'No explanation available.';
  const side = (name, { mood, mentions }, says) =>
    '**' + name + '** is ' + (mood > 0 ? 'bullish' : 'bearish') + ' (' + signed(mood) + ', ' + mentions + ' mentions)\\n> ' + says.replace(/\\s+/g, ' ').slice(0, 700);
  return {
    json: {
      day, ticker: stock.ticker, redditMood: stock.reddit.mood, newsMood: stock.news.mood, redditSays, newsSays,
      message: '**' + stock.ticker + '** ' + (stock.company ?? '') + ' (why: AI summaries, last 7 days)\\n' + side('Reddit', stock.reddit, redditSays) + '\\n' + side('News', stock.news, newsSays),
    },
    pairedItem: index,
  };
});
`),
		node('Post to Discord', 'n8n-nodes-base.discord', 2, [2100, 120], {
			authentication: 'webhook', operation: 'sendLegacy', content: '={{ $json.message }}', options: {},
		}, { onError: 'continueErrorOutput' }),
		node('Report failed post', 'n8n-nodes-base.stopAndError', 1, [2320, 280], {
			errorMessage: "=Discord did not accept the message for {{ $('Write the comparison').item.json.ticker }}: {{ $json.error }}",
		}),
		saveRows('Save the disagreement', [2320, 120], table, columns, ['day', 'ticker'], (key) => `={{ $('Write the comparison').item.json.${key} }}`),
	], [
		...chain('Every weekday at 17:00', 'Settings', 'Create history table if missing'),
		...['Get Reddit stocks', 'Get news stocks'].flatMap((name, input) => [['Create history table if missing', name], [name, 'Combine both lists', input]]),
		...chain('Combine both lists', 'Find disagreements', 'Ask why on Reddit', 'Ask why in the news', 'Write the comparison', 'Post to Discord', 'Save the disagreement'),
		['Post to Discord', 'Report failed post', 0, 1],
	]);
}

// 4. Unusual days in Reddit crypto talk --------------------------------------
{
	const columns = { day: 'string', mentions: 'number', mood: 'number', topTokens: 'string' };
	const table = 'crypto_reddit_history';
	template('crypto-unusual-mood', 'Email an alert when Reddit crypto talk is unusually loud, quiet, bullish or bearish', [
		note(`
### How it works
This workflow is for crypto holders who want a warning when Reddit gets unusually loud, quiet, bullish or bearish, without reading it every day.

Every morning it saves the previous day's number of crypto mentions and their mood in an n8n data table. It compares that day with the four weeks before. You get an email only when a day becomes unusual, with the five tokens that got the most attention.

The first run fetches the past four weeks, so the comparison works right away. Days missed while n8n was offline are added on the next run.

### Setup
1. ${PLAN}
2. In **Get daily crypto mood**, create a Header Auth credential. Set the name to \`X-API-Key\` and the value to your key.
3. Add your mail server as an SMTP credential in **Email the alert**.
4. Enter your email addresses in **Settings** and set your time zone in the workflow settings.
5. For a test email, set \`mentionsFactor\` to 1 and \`repeatAlerts\` to true, then run the workflow. Change both back and publish.

### Customization
With \`mentionsFactor\` 2 you get an alert at twice or half the usual mentions. \`moodPoints\` is how far the mood must move from its usual value. Raise both for fewer alerts. Set \`repeatAlerts\` to true to hear about every day of a longer spike.

### Limitations
The first run uses 28 requests, each later run one. Free plans see 30 days of history, so keep \`baselineDays\` between 14 and 27. Running it twice on one day sends the alert again. Tested on n8n 2.50.23. This is not investment advice.
`, [-560, -140], 500, 740),
		section('## Find missing days\nOnly days that are not in the table yet are requested, plus yesterday.', 0, 1100),
		section('## Fetch and store\nOne request per day. Days are UTC days.', 1120, 660),
		section('## Compare with usual days\nUsual means the median of the four weeks before, so one extreme day does not distort it.', 1800, 440),
		section('## Alert\nNormal days, and further days of the same spike, end here without an email.', 2260, 440),
		cron('Every day at 7:00', [60, 140], '0 7 * * *'),
		settings('Settings', [280, 140], { emailFrom: 'you@example.com', emailTo: 'you@example.com', baselineDays: 27, mentionsFactor: 2, moodPoints: 10, repeatAlerts: false }),
		createTable('Create history table if missing', [500, 140], table, columns),
		loadRows('Load stored days', [720, 140], table, 'day', 100),
		code('List missing days', [940, 140], `
const stored = new Set($input.all().map((item) => item.json.day));
const yesterday = $now.toUTC().minus({ days: 1 });
const days = Array.from({ length: $('Settings').first().json.baselineDays + 1 }, (_, back) => yesterday.minus({ days: back }).toISODate());
return days.filter((day, back) => back === 0 || !stored.has(day)).map((day) => ({ json: { day } }));
`),
		node('Get daily crypto mood', 'n8n-nodes-base.httpRequest', 4.2, [1180, 140], {
			url: 'https://api.adanos.com/reddit/crypto/v1/market-sentiment', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
			sendQuery: true, queryParameters: { parameters: [{ name: 'from', value: '={{ $json.day }}' }, { name: 'to', value: '={{ $json.day }}' }] },
			options: { batching: { batch: { batchSize: 5, batchInterval: 1000 } } },
		}, RETRY),
		code('Shape daily readings', [1400, 140], `
return $input.all().map(({ json: reading }, index) => ({
  json: {
    day: $('List missing days').all()[index].json.day,
    mentions: reading.mentions,
    // Mood is bullish minus bearish percent.
    mood: reading.bullish_pct === null ? null : reading.bullish_pct - reading.bearish_pct,
    topTokens: reading.drivers.map((token) => token.symbol + ' (' + token.mentions + ')').join(', '),
  },
  pairedItem: index,
}));
`),
		saveRows('Save daily readings', [1620, 140], table, columns, ['day']),
		loadRows('Load four weeks', [1860, 140], table, 'day', 100),
		code('Compare with usual days', [2080, 140], `
const { baselineDays, mentionsFactor, moodPoints, repeatAlerts } = $('Settings').first().json;
const day = $now.toUTC().minus({ days: 1 }).toISODate();
const rows = $input.all().map((item) => item.json);
const current = rows.find((row) => row.day === day);
const baseline = rows.filter((row) => row.day < day).slice(0, baselineDays);
if (!current || baseline.length < 14) {
  throw new Error('Not enough history for ' + day + '. Found ' + baseline.length + ' earlier days, need 14.');
}

const median = (key) => {
  const values = baseline.map((row) => row[key]).filter((value) => value !== null).sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
};
const usualMentions = median('mentions');
const usualMood = median('mood');
const verdictsOf = ({ mentions, mood }) => [
  mentions >= usualMentions * mentionsFactor ? 'unusually loud' : mentions <= usualMentions / mentionsFactor ? 'unusually quiet' : null,
  mood === null ? null : mood >= usualMood + moodPoints ? 'unusually bullish' : mood <= usualMood - moodPoints ? 'unusually bearish' : null,
].filter(Boolean);
// After a gap or on the first run, nobody was told about the day before.
const dayBefore = $('List missing days').all().length > 1 ? [] : verdictsOf(baseline[0]);
const verdicts = verdictsOf(current).filter((verdict) => repeatAlerts || !dayBefore.includes(verdict));

${ESCAPE}
return [{ json: {
  unusual: verdicts.length > 0,
  subject: 'Reddit crypto talk was ' + verdicts.join(' and ') + ' on ' + day,
  html: '<div style="font-family:Arial,sans-serif;font-size:14px;color:#222"><ul>'
    + '<li><b>Mentions: ' + current.mentions + '</b>, usually ' + Math.round(usualMentions) + '</li>'
    + '<li><b>Mood: ' + (current.mood ?? 'no rating') + '</b>, usually ' + Math.round(usualMood) + '</li>'
    + '</ul><p>Tokens with the most attention, with mentions: ' + escapeHtml(current.topTokens) + '</p>'
    + '<p><small>Mood is the bullish minus the bearish share of mentions. The usual value is the median of the ' + baseline.length + ' days before. '
    + 'Data: <a href="https://adanos.com">Adanos</a>. Not investment advice.</small></p></div>',
} }];
`),
		node('Unusual day?', 'n8n-nodes-base.if', 2.2, [2320, 140], {
			conditions: {
				options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 }, combinator: 'and',
				conditions: [{ id: uuid('unusual'), leftValue: '={{ $json.unusual }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
			}, options: {},
		}),
		email('Email the alert', [2540, 140]),
	], chain('Every day at 7:00', 'Settings', 'Create history table if missing', 'Load stored days', 'List missing days', 'Get daily crypto mood', 'Shape daily readings', 'Save daily readings', 'Load four weeks', 'Compare with usual days', 'Unusual day?', 'Email the alert'));
}
