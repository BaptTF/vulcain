export type PiProviderConfig = {
  name?: string
  baseUrl?: string
  api?: string
  apiKey?: string
  models?: unknown[]
  compat?: unknown
}

export function buildPiModelsDoc(provider: PiProviderConfig, vision?: string): {
  providers: Record<string, Record<string, unknown>>
} {
  const name = provider.name ?? 'custom'
  const models = provider.models ?? []
  const listed = models.some(m => (m as { id?: unknown } | null)?.id === vision)
  return {
    providers: {
      [name]: {
        baseUrl: provider.baseUrl,
        api: provider.api,
        ...(provider.apiKey !== undefined ? { apiKey: provider.apiKey } : {}),
        ...(provider.compat !== undefined ? { compat: provider.compat } : {}),
        models: vision && !listed ? [...models, { id: vision, name: vision, input: ['text', 'image'], maxTokens: 8192 }] : models
      }
    }
  }
}
