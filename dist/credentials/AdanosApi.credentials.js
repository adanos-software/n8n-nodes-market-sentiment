"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdanosApi = void 0;
const ADANOS_API_BASE_URL = 'https://api.adanos.org';
class AdanosApi {
    constructor() {
        this.name = 'adanosApi';
        this.displayName = 'Adanos API';
        this.icon = {
            light: 'file:../nodes/MarketSentiment/marketSentiment.svg',
            dark: 'file:../nodes/MarketSentiment/marketSentiment.dark.svg',
        };
        this.documentationUrl = 'https://adanos.com/docs';
        this.properties = [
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
        this.authenticate = {
            type: 'generic',
            properties: {
                headers: {
                    'X-API-Key': '={{$credentials.apiKey}}',
                },
            },
        };
        this.test = {
            request: {
                baseURL: ADANOS_API_BASE_URL,
                // Health answers without a key, so it would accept a wrong one.
                url: '/reddit/stocks/v1/stats',
                method: 'GET',
            },
        };
    }
}
exports.AdanosApi = AdanosApi;
