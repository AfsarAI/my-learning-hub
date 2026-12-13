export type ProxyAuthStrategy =
  | {
      type: 'query';
      paramName: string;
    }
  | {
      type: 'header';
      headerName: string;
      prefix?: string;
    };

export type HttpMethod = 'GET' | 'POST';

export interface ProxyProviderConfig {
  id: string;
  envKey: string;
  baseUrl: string;
  auth: ProxyAuthStrategy;
  allowedMethods: readonly HttpMethod[];
  allowedEndpoints: readonly string[];
  allowedQueryParams: readonly string[];
  getCacheControl: (endpoint: string) => string;
}
