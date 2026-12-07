export interface SourceMetadata {
	id: string;
	provider: 'caldav' | 'google';
	name: string;
	url?: string;
	username?: string;
	authMethod?: 'Basic' | 'Digest' | 'Bearer';
	hasPassword: boolean;
	hasAccessToken: boolean;
	hasRefreshToken: boolean;
}
export interface SourceSettings {
	revision: string;
	sources: SourceMetadata[];
	googleEnabled: boolean;
}
export type CredentialChange =
	| { action: 'keep' }
	| { action: 'clear' }
	| { action: 'replace'; value: string };
export interface SourceDraft {
	id?: string;
	provider: 'caldav' | 'google';
	name: string;
	url?: string;
	username?: string;
	authMethod?: 'Basic' | 'Digest' | 'Bearer';
	password: CredentialChange;
	accessToken: CredentialChange;
}
