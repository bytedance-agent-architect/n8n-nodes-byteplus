import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';
import { apHost, euHost } from '../nodes/BytePlus/regions';

const SALES_INVITATION = 'utm_source=SFCRM&utm_content=8a45f4d6-85ff-e67d-2f68-dd2be72ea3a5';
const REGISTRATION_URL = `https://console.byteplus.com/auth/signup/?${SALES_INVITATION}`;
const API_KEYS_URL = `https://console.byteplus.com/ark/region:ap-southeast-1/apiKey?${SALES_INVITATION}`;

export class BytePlusApi implements ICredentialType {
	name = 'bytePlusApi';
	displayName = 'BytePlus API';
	icon = {
		light: 'file:../nodes/BytePlus/byteplus.svg',
		dark: 'file:../nodes/BytePlus/byteplus.svg',
	} as const;
	documentationUrl = 'https://docs.byteplus.com/en/docs/modelark/api-key';
	properties: INodeProperties[] = [
		{
			displayName: `New to BytePlus? <a href="${REGISTRATION_URL}" target="_blank" rel="noopener noreferrer">Sign up for BytePlus</a>. Already registered? <a href="${API_KEYS_URL}" target="_blank" rel="noopener noreferrer">Open ModelArk API keys</a>.`,
			name: 'registrationNotice',
			type: 'notice',
			default: '',
		},
		{
			displayName: 'Region',
			name: 'region',
			type: 'options',
			options: [
				{ name: 'Asia Pacific (Johor)', value: 'ap-southeast-1' },
				{ name: 'Europe (Dublin)', value: 'eu-west-1' },
			],
			default: 'ap-southeast-1',
			description: 'Use the region where you created the API key and enabled the model',
		},
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: {
				password: true,
			},
			default: '',
			required: true,
			description: 'Your BytePlus ModelArk API Key',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '={{"Bearer " + $credentials.apiKey}}',
				'Content-Type': 'application/json',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: `={{$credentials.region === "eu-west-1" ? "${euHost}" : "${apHost}"}}`,
			url: '/api/v3/models',
			method: 'GET',
		},
	};
}
