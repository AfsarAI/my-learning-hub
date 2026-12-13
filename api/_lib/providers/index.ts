import type { ProxyProviderConfig } from './types.js';
import { youtubeProvider } from './youtube.js';

const REGISTERED_PROVIDERS: readonly ProxyProviderConfig[] = [youtubeProvider];

export const PROVIDER_REGISTRY: Record<string, ProxyProviderConfig> = Object.fromEntries(
  REGISTERED_PROVIDERS.map((provider) => [provider.id, provider])
);

export function getProviderConfig(providerId: string): ProxyProviderConfig | undefined {
  return PROVIDER_REGISTRY[providerId];
}

export function getProviderAvailability(): Record<string, boolean> {
  const availability: Record<string, boolean> = {};
  for (const provider of REGISTERED_PROVIDERS) {
    availability[provider.id] = Boolean(process.env[provider.envKey]?.trim());
  }
  return availability;
}
