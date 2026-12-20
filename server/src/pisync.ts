import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import { expandHome, loadConfig, type VulcainConfig } from './config.js'
import { buildPiModelsDoc, type PiProviderConfig } from './pi-models.js'
import { SESSIONS_PROMPT } from './sessions.js'

export function piAgentDir(): string {
  return process.env.PI_CODING_AGENT_DIR || path.join(os.homedir(), '.pi', 'agent')
}

/**
 * Copy the configurable system prompt (SYSTEM.md) into pi's global agent dir,
 * where pi reads it to replace its default system prompt. Skips if the source
 * file is missing.
 */
export function syncSystemPrompt(cfg: VulcainConfig): string | undefined {
  const src = cfg.agent.systemPrompt ? expandHome(cfg.agent.systemPrompt) : undefined
  if (!src || !fs.existsSync(src)) return undefined

  const dir = piAgentDir()
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, 'SYSTEM.md')
  let text = fs.readFileSync(src, 'utf8')
  if (!text.includes('.sessions/')) {
    text = `${text.trimEnd()}\n\n${SESSIONS_PROMPT}\n`
  }
  fs.writeFileSync(file, text)
  return file
}

/** Model id used to read page images (same provider), from `llm.visionModel` or `VULCAIN_VISION_MODEL`. */
export function visionModel(cfg: VulcainConfig = loadConfig()): string | undefined {
  return cfg.llm?.visionModel || process.env.VULCAIN_VISION_MODEL || undefined
}

/** Rewrite pi's models.json from `llm.provider`. Unchanged content is left in place. */
export function syncPiModels(cfg: VulcainConfig): { file: string; changed: boolean } | undefined {
  const provider = cfg.llm?.provider as PiProviderConfig | undefined
  if (!provider || !provider.baseUrl || !provider.api) return undefined

  const dir = piAgentDir()
  fs.mkdirSync(dir, { recursive: true })

  const file = path.join(dir, 'models.json')
  const next = JSON.stringify(buildPiModelsDoc(provider, visionModel(cfg)), null, 2) + '\n'
  const prev = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined
  if (prev === next) return { file, changed: false }
  fs.writeFileSync(file, next)
  return { file, changed: true }
}
