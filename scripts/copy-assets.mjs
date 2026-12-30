import { cpSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const sourceDir = resolve('nodes/MarketSentiment');
const targetDir = resolve('dist/nodes/MarketSentiment');

mkdirSync(targetDir, { recursive: true });
for (const icon of ['marketSentiment.svg', 'marketSentiment.dark.svg']) {
	cpSync(resolve(sourceDir, icon), resolve(targetDir, icon));
}
