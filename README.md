# Vulcain

Vulcain est un atelier de préparation de cours d’anglais pour le lycée. Le même espace est accessible depuis le navigateur et depuis un agent MCP.

- **Discussion** : décrivez votre projet, par exemple « Première LVB, trois séances de 50 minutes sur Ellis Island, avec un podcast final ». Précisez la classe et le groupe. Le trombone ouvre le corpus : documents anglophones, recherche web facultative, liens ou extraits personnels.
- **Plan** : demandez une proposition dans la discussion ou activez directement le mode plan. Modifiez problématique, axes, objectifs, ordre des séances, activités et supports avant validation.
- **Cours** : construisez puis éditez séparément la fiche professeur, la fiche élève et l’évaluation. Chaque fiche est téléchargeable en Markdown ou en PDF. « Copier dans les notes » crée un dossier indépendant, sans écraser les fichiers précédents.
- **Notes et fichiers** (`/notes`) conserve l’éditeur CodeMirror, les aperçus Markdown/Typst, les PDF et le chat généraliste [pi](https://github.com/earendil-works/pi).

Le référentiel reprend le [BO du 29 mai 2025](https://www.education.gouv.fr/bo/2025/Hebdo22/MENE2504621A) et son annexe 4 : seconde à partir de 2025–2026, première et terminale générales et technologiques à partir de 2026–2027, hors spécialité. En terminale (`terminale` ou `terminale_technologique` dans MCP), les cibles annuelles sont **B2 en LVA**, B1 en LVB et A2+ / B1 en LVC.

Le suivi annuel compte les axes des cours construits, à jour et non archivés, par espace, année, groupe, niveau et statut de langue. Il ne certifie pas la conformité du cours et ne présume pas des séances effectivement enseignées. Les niveaux des supports et le barème sont des propositions pédagogiques.

Dans **Paramètres**, le mode guidé utilise des trames locales, sans modèle externe. Sinon, l’atelier envoie le contexte de la séquence (dont extraits et échanges récents) au premier modèle de `llm.provider.models` via pi, sans outils ni accès au système de fichiers. Une proposition locale est signalée si le modèle est absent ou ne répond pas correctement. La recherche web n’est lancée que sur demande via `tools.webSearch` (SearXNG ou Tavily). Une URL seule ne transmet pas le contenu de la page à l’assistant. Vérifiez les sources et les droits avant diffusion et n’incluez pas de données personnelles d’élèves.

## Démarrage rapide (Nix)

```bash
nix develop
npm install
npm run build
npm run bootstrap        # crée ~/.vulcain/config/config.json + skills/, installe l'extension pi
npm run dev              # serveur :7331 + vite :5173 (ouvrir http://localhost:5173)
```

Le serveur embarque le SDK pi ; le mode guidé ne nécessite ni installation globale ni compte. `npm start` sert le site compilé et l’API ensemble. Les séquences sont conservées dans `studio.sqlite` sous `VULCAIN_HOME` (par défaut `~/.vulcain`), séparées par racine de workspace. Inclure ce fichier dans les sauvegardes, serveur et clients locaux arrêtés.

## Connecter un agent MCP

**Local (stdio)** : après compilation, indiquez au client MCP la commande `node` et le chemin absolu de `server/dist/studio/stdio.js`. Exemple de configuration pour les clients utilisant `mcpServers`, en remplaçant les chemins :

```json
{
  "mcpServers": {
    "vulcain": {
      "command": "node",
      "args": ["/chemin/vers/Vulcain/server/dist/studio/stdio.js"],
      "env": { "VULCAIN_HOME": "/chemin/vers/.vulcain" }
    }
  }
}
```

Avec le même `VULCAIN_HOME`, les mêmes chemins de workspaces et éventuellement le même `PI_CODING_AGENT_DIR`, il n’est pas nécessaire de démarrer le serveur web. Depuis le dépôt, la commande équivalente est `npm run --silent mcp` (stdout réservé au protocole).

**Distant (Streamable HTTP)** : `POST /mcp` sur le serveur Fastify, sans état de transport. Désactivé si `VULCAIN_MCP_TOKEN` est vide. Définissez un secret aléatoire côté serveur puis configurez l’en-tête `Authorization: Bearer <jeton>` côté client, jamais dans l’URL. Le jeton donne accès à toutes les séquences des espaces configurés. Pour un agent distant, publiez uniquement `/mcp` derrière HTTPS. Le jeton ne protège **ni le site ni `/api`** : gardez-les sur un réseau de confiance ou derrière une authentification distincte.

**Parcours conseillé** :

1. `list_workspaces`, `get_curriculum`, `search_supports` ; le programme est aussi disponible comme ressource `vulcain://programme/anglais`.
2. `create_course` avec `workspace` et `brief`, puis `discuss_course` ou `update_course` pour préciser le projet. `list_courses` et `get_course` permettent de reprendre une séquence.
3. `plan_course` ou `save_plan` pour soumettre le plan de l’agent, puis `check_course`. Préciser `engine: "guided"` pour éviter l’appel au modèle de Vulcain.
4. Présenter le plan au professeur. Après son accord uniquement, `build_course` avec `confirmed: true` produit ou remplace les trois fiches. `edit_document` modifie une fiche. `export_documents` avec `confirmed: true` crée de nouvelles copies dans les notes.

Chaque modification exige `workspace`, `id` et la dernière `revision` renvoyée. En cas de conflit, relire `get_course` et réconcilier les modifications. Aucun outil n’accepte de chemin de fichier arbitraire, ni l’espace `__config__`.

## Docker

```bash
cd docker
docker compose up --build -d     # http://localhost:7331
```

Volumes persistants : `/data/workspaces` (notes), `/data/.vulcain` (config et séquences), `/data/.pi` (sessions/auth pi). Pour une instance conteneurisée, préférer le transport HTTP afin que l’agent utilise les mêmes racines que le site.

Point camofox depuis le conteneur : mettre dans config.json `tools.camofox.baseUrl` (ex. `http://host.docker.internal:9377` si exposé sur l'hôte).

## Configuration — `~/.vulcain/config/config.json`

Source de vérité unique. Dans **Notes et fichiers**, le sélecteur d’espace permet d’ouvrir **Config** (`config.json` éditable et dossier `skills/`).

| Clé | Rôle |
|---|---|
| `theme` | `dark` \| `light` (bouton de bascule dans la topbar) |
| `workspaces` | liste `{name, path}` — le serveur ne touche QUE ces racines (+ workspace config) |
| `configWorkspace` | chemin du dossier ouvert par le bouton Config |
| `llm.provider` | génère `~/.pi/agent/models.json` au boot (baseUrl/api/apiKey/models) |
| `agent.systemPrompt` | chemin vers le `SYSTEM.md` du système (défaut : `<configWorkspace>/SYSTEM.md`). Synchronisé vers `~/.pi/agent/SYSTEM.md` au boot, pour remplacer le system prompt par défaut « coding agent » de pi |
| `tools.camofox` | URL REST du navigateur stealth + accessKey optionnelle |
| `tools.webSearch` | provider de recherche (`camofox-macro` avec `@google_search` par défaut) |

## System prompt du chat des notes

Par défaut pi se comporte en agent de codage. Pour en faire un assistant général (recherche web, vérification de faits, rédaction…), un `SYSTEM.md` vit dans le dossier config (`~/.vulcain/config/SYSTEM.md`, créé par le bootstrap s'il n'existe pas). Son contenu **remplace** le system prompt par défaut de pi (les outils, skills et contextes restent ajoutés par pi après).

Le chemin de ce fichier est configurable via `agent.systemPrompt` dans `config.json`. Le serveur le synchronise vers `~/.pi/agent/SYSTEM.md` (emplacement global lu par pi) au démarrage. Supprimer le fichier (ou retirer `agent.systemPrompt`) rétablit le comportement par défaut de pi.

## Skills

Format standard [agentskills.io](https://agentskills.io), chargés nativement par pi :

- **Globaux** : `~/.vulcain/config/skills/<nom>/SKILL.md` — le bootstrap symlink `~/.agents/skills` dessus.
- **Par workspace** : `<workspace>/.agents/skills/<nom>/SKILL.md`.

## Outils ajoutés à pi (extension vulcain-tools)

Installée dans `~/.pi/agent/extensions/vulcain-tools/` (dossier, jiti), lit la config Vulcain au runtime :

- `web_search(query, category?, timeRange?, engines?, maxResults?)` — recherche web via le provider configuré (`tools.webSearch`). `timeRange` (day/week/month/year) est transmis à SearXNG et Tavily ; `engines` restreint à un sous-ensemble de l'allowlist config.
- `web_research(topic, subQueries?, depth?, maxSources?, category?, timeRange?, engines?, saveToNote?)` — recherche **agentique** : sous-requêtes en parallèle, fusion/dédoublonnage, brief markdown sourcé `[n]` ; `depth=deep` lit les top-sources ; `saveToNote` écrit `.research/<topic>.md`.
- `web_read(url)` — extraction rapide du contenu d'une page (Tavily extract si clé, sinon camofox). Retente une fois si le tab camofox a été tué (410).
- `browser_open/navigate/click/type/scroll/snapshot/close` — pilotage du navigateur stealth avec refs stables (e1, e2…) pour les pages protégées.
- `browser_screenshot(tabId)` — PNG sauvé dans `<workspace>/.shots/`, chemin retourné au modèle.

### Providers de recherche (`tools.webSearch`)

| provider | besoin | notes |
|---|---|---|
| `searxng` | `baseUrl` (ex. `http://searxng.openclaw.svc.cluster.local:8080`) | metasearch parallèle, gratuit, self-hosted |
| `tavily` | `apiKey` (free tier 1 000 req/mois) | search+extract en 1 appel, `topic`/`time_range` |
| `camofox-macro` | camofox | Google via navigateur stealth (fallback par défaut) |

Sans clé/baseUrl configuré, ou si le provider est injoignable, l'extension retombe sur `camofox-macro`. Autres réglages : `engines` (allowlist, ex. `google,bing,brave,wikipedia` — les engines bloqués par CAPTCHA type `duckduckgo`/`startpage` peuvent être retirés), `categories`, `maxResults` (défaut 10), `tools.webRead.method`, `tools.research.{depth (défaut deep),maxSources (défaut 6),cacheTtlMinutes,saveToNote}`. Overrides env : `TAVILY_API_KEY`, `VULCAIN_SEARXNG_URL`.

## Architecture

```
web/    React + Vite : atelier · react-arborist · CodeMirror 6 · dockview-react
        markdown-it+DOMPurify+highlight.js · Typst.ts WASM (compil + rendu + $typst.pdf local)
        assistant-ui + Vercel AI SDK (chat) · ACP abandonné au profit du SDK pi in-process
server/ Fastify : atelier et MCP (SDK officiel, Zod, SQLite) · fs API par workspace · chokidar→WS · chat = pi in-process
        (createAgentSession → flux « UI message stream » sur POST /api/chat)
pi-ext/ extension TypeScript pour pi (jiti) et fournisseurs de recherche compilés pour le serveur
test/   e2e du chat + watcher (node test/e2e.mjs, serveur requis) · test/ui (Playwright)
```

L’atelier (`POST /api/studio/:action`) et MCP partagent le même service. Les notes gardent `POST /api/chat` avec `AgentSession` dans le serveur et le flux « UI message stream » du SDK Vercel AI, consommé par assistant-ui (`useChatRuntime`).

## Tests

```bash
nix develop
npm run lint
npm run build
npm run test:studio
npm run test:config
npm run test:websearch
npm ci --prefix test/ui
npm run test:ui
```

`test:studio` utilise les deux transports MCP, une base temporaire et des serveurs locaux de simulation du modèle et de la recherche. `test:ui` couvre l’atelier puis les notes avec Chromium du flake. Pour `node test/e2e.mjs`, démarrer une instance de test neuve (voir `AGENTS.md`). `VULCAIN_CHAT_BACKEND=fake` sélectionne le chat scripté des notes et le mode guidé de l’atelier.
