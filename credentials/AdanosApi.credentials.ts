import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

const ADANOS_API_BASE_URL = 'https://api.adanos.org';

export class AdanosApi implements ICredentialType {
	name = 'adanosApi';

	displayName = 'Adanos API';

	icon: Icon = {
		light: 'file:../nodes/MarketSentiment/marketSentiment.svg',
		dark: 'file:../nodes/MarketSentiment/marketSentiment.dark.svg',
	};

	documentationUrl = 'https://adanos.com/docs';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: {
				password: true,
			},
			default: '',
			required: true,
			description: 'API key for Adanos market sentiment endpoints',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic' as const,
		properties: {
			headers: {
				'X-API-Key': '={{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: ADANOS_API_BASE_URL,
			// Health answers without a key, so it would accept a wrong one.
			url: '/reddit/stocks/v1/stats',
			method: 'GET' as const,
		},
	};
}
