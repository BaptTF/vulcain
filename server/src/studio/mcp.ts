import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { createHash, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { inputs, type Action } from './contract.js'
import { curriculum, defaultProfile, grades } from './curriculum.js'
import type { StudioService } from './service.js'
import { StudioError } from './store.js'

const descriptions: Record<Action, string> = {
  list_workspaces: 'Lister les espaces pédagogiques disponibles, sans chemins ni configuration.',
  get_curriculum: 'Lire les axes, objets indicatifs, cibles CECRL, règles annuelles et sources BO. Avec workspace : compter les axes préparés pour ce groupe et cette année.',
  search_supports: 'Trouver des documents anglophones et des pistes d’exploitation. Niveau indicatif. Recherche locale par défaut, web sur demande explicite.',
  list_courses: 'Lister les séquences actives et archivées, leurs étapes et révisions.',
  get_course: 'Lire une séquence, le dialogue, le corpus, le plan et les fiches Markdown lorsqu’elles existent.',
  check_course: 'Examiner la progression de la classe et les points à vérifier. Ne certifie ni la conformité ni les droits de diffusion.',
  create_course: 'Créer un brouillon à partir d’une demande, sans construire le cours. Préciser le profil et éventuellement les supports issus de search_supports.',
  update_course: 'Modifier le titre, le profil, le corpus complet ou l’archivage. Maintenir les identifiants des supports encore utilisés.',
  discuss_course: 'Dialoguer avec Vulcain sur la séquence sans modifier le plan ni les documents. Mode model : transmet le contexte au modèle configuré.',
  plan_course: 'Proposer un plan ou le régénérer selon la discussion et la consigne, sans toucher aux documents. Mode model : transmet le contexte au modèle configuré.',
  save_plan: 'Soumettre son propre plan ou modifier le plan complet sans modèle externe. Un à deux axes distincts, supportId vide ou du corpus, de 1 à 10 séances.',
  build_course: 'Après validation explicite du plan par le professeur uniquement, construire ou remplacer les trois fiches. Mode model : transmet le contexte au modèle configuré.',
  edit_document: 'Remplacer une seule fiche Markdown déjà construite après accord sur la révision courante.',
  export_documents: 'Créer avec accord trois copies Markdown dans un nouveau dossier du workspace. Ne remplace jamais un fichier. Renvoie les chemins relatifs.'
}

export function createMcp(service: StudioService) {
  const server = new McpServer({ name: 'vulcain', version: '1.0.0' }, {
    instructions: 'Utiliser list_workspaces, get_curriculum et search_supports. Créer puis affiner un plan, le présenter au professeur avant build_course. Relire get_course après un conflit de révision. Ne jamais inclure de données nominatives d’élèves.'
  })
  server.registerResource('anglais', 'vulcain://programme/anglais', { title: 'Anglais au lycée · BO 2025', mimeType: 'application/json' }, uri => ({
    contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(grades.map(grade => curriculum({ ...defaultProfile(), grade }))) }]
  }))
  for (const action of Object.keys(inputs) as Action[]) {
    const readOnlyHint = /^(list|get|search|check)_/.test(action)
    server.registerTool(action, {
      description: descriptions[action],
      inputSchema: inputs[action],
      annotations: { readOnlyHint, destructiveHint: !readOnlyHint && !['create_course', 'export_documents'].includes(action), openWorldHint: ['search_supports', 'discuss_course', 'plan_course', 'build_course'].includes(action) }
    }, async (args: unknown, { signal }: { signal: AbortSignal }) => {
      try {
        const result = await service(action, args, signal)
        return { content: [{ type: 'text' as const, text: JSON.stringify(result) }], structuredContent: { ...result } }
      } catch (error) {
        const text = error instanceof StudioError ? error.message : 'Action indisponible. Relisez la séquence avant de réessayer.'
        return { content: [{ type: 'text' as const, text }], isError: true }
      }
    })
  }
  return server
}

const digest = (value: string) => createHash('sha256').update(value).digest()

export function registerMcp(app: FastifyInstance, service: (req: FastifyRequest) => StudioService) {
  app.route({
    method: ['POST', 'GET', 'DELETE'], url: '/mcp', bodyLimit: 1024 * 1024,
    async onRequest(req, reply) {
      const token = process.env.VULCAIN_MCP_TOKEN?.trim()
      if (!req.accounts && !token) return reply.code(404).send({ error: 'MCP HTTP désactivé.' })
      const origin = req.headers.origin
      if (origin && ![`https://${req.headers.host}`, `http://${req.headers.host}`].includes(origin)) {
        return reply.code(403).send({ error: 'Origine refusée.' })
      }
      if (req.accounts) req.account = req.accounts.byKey(req.headers.authorization?.match(/^Bearer (vul_[\w-]+)$/i)?.[1])
      if (req.accounts ? !req.account : !timingSafeEqual(digest(req.headers.authorization ?? ''), digest(`Bearer ${token}`))) {
        return reply.header('www-authenticate', 'Bearer').code(401).send({ error: 'Authentification requise.' })
      }
      if (req.method !== 'POST') return reply.header('allow', 'POST').code(405).send()
    },
    async handler(req, reply) {
      const server = createMcp(service(req))
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
      await server.connect(transport)
      reply.hijack()
      reply.raw.once('close', () => { void server.close() })
      try {
        await transport.handleRequest(req.raw, reply.raw, req.body)
      } catch {
        if (!reply.raw.headersSent) reply.raw.writeHead(500, { 'content-type': 'application/json' })
        reply.raw.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: 'Erreur MCP' }, id: null }))
      }
    }
  })
}
