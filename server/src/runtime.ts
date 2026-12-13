import path from 'node:path'
import { ModelRuntime } from '@earendil-works/pi-coding-agent'
import { piAgentDir } from './pisync.js'

export function openModelRuntime() {
  const agentDir = piAgentDir()
  return ModelRuntime.create({
    authPath: path.join(agentDir, 'auth.json'),
    modelsPath: path.join(agentDir, 'models.json')
  })
}
