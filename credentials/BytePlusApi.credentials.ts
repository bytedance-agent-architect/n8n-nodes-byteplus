import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';
import { apiKeysLink, signUpLink } from '../nodes/BytePlus/accountLinks';
import { apHost, euHost } from '../nodes/BytePlus/regions';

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
			displayName: `No account? ${signUpLink} · Already registered? ${apiKeysLink}`,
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
