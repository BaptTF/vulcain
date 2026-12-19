# Vulcain

Vulcain est un atelier de préparation de cours d’anglais de la sixième à la terminale. Le même espace est accessible depuis le navigateur et depuis un agent MCP.

- **Discussion** : décrivez votre projet, par exemple « Première LVB, trois séances de 50 minutes sur Ellis Island, avec un podcast final ». Précisez la classe et le groupe. Pour partir de vos propres documents, cliquez sur **Ajouter un document** ou glissez un fichier dans la zone de message. **Explorer les supports** ouvre la sélection anglophone et la recherche web facultative.
- **Plan** : demandez une proposition dans la discussion ou activez directement le mode plan. Modifiez problématique, axes, objectifs, ordre des séances, activités et supports avant validation.
- **Cours** : construisez puis éditez séparément la fiche professeur, la fiche élève et l’évaluation. Chaque fiche est téléchargeable en Word (`.docx`), PDF ou Markdown. « Copier dans les notes » crée un dossier indépendant au format choisi (Markdown ou Word), sans écraser les fichiers précédents.
- **Notes et fichiers** (`/notes`) : note libre, séance ou fiche de lecture, recherche par nom, aperçu Markdown/Typst et assistant. « Préparer une séquence » permet de relire et de joindre un extrait sans modifier le fichier d’origine. Le bouton **Word** sous l’éditeur exporte la note Markdown en cours.

**Ajouter un document** accepte les PDF, y compris les scans, les images JPEG, PNG ou WebP, les fichiers Word `.docx`, TXT et Markdown (10 Mo maximum, un fichier à la fois). Le navigateur extrait le texte et effectue la reconnaissance des images localement. Vous pouvez aussi choisir une note, coller un texte ou saisir les repères du manuel dans l’ordre. Une séquence accepte jusqu’à 24 supports, dont plusieurs par séance. Un extrait joint à la fiche élève est limité à 10 000 caractères.

**Liens publics** : collez jusqu’à quatre liens HTTPS dans la discussion, par exemple « Prépare l’unité 9 en six séances » suivi du lien du manuel. Vulcain recherche les PDF et les pages publiques du chapitre. Si plusieurs documents correspondent, choisissez celui à utiliser. Un lien PDF terminé par `#page=5` cible la cinquième page du fichier. Les passages récupérés servent à préparer le cours sans être imprimés sur la fiche élève. **Ajouter un lien** permet de relire les passages, de choisir les repères, d’imprimer explicitement un extrait, d’enregistrer le PDF dans les notes ou de garder uniquement le lien.

Dans **Plan** ou **Cours**, ouvrez **Discuter avec Vulcain**. Un lien dans la consigne de **Proposer une modification** peut servir à l’aperçu sans modifier la séquence : les nouveaux supports sont joints uniquement si vous appliquez la proposition.

**Word** télécharge la fiche affichée à partir de son dernier texte enregistré, sans appel à l’IA ni service de conversion externe. La flèche à côté propose les trois fichiers séparés dans une archive ZIP. **Cette archive contient le corrigé professeur** : pour les élèves, partagez seulement la fiche élève.

Les titres, listes, liens web et tableaux restent modifiables dans Word ou LibreOffice. Vulcain n’intègre pas les images distantes dans le DOCX. Pour modifier les fiches dans Vulcain, conservez les originaux de la séquence ou des copies Markdown.

## Classe et programme

Sélectionnez la classe et le statut de l’anglais dans l’atelier, ou écrivez « 6e LVB, trois séances sur le dragon gallois ». Dans **Programme officiel** ou **Configurer la classe**, choisissez l’année scolaire. Les axes, les références, les supports proposés et les activités dépendent du profil. La LVC est réservée au lycée.

**Collège** · Cibles de l’[annexe 3 du BO du 29 mai 2025](https://www.education.gouv.fr/sites/default/files/annexe-3-programme-d-anglais-pour-les-classes-de-coll-ge-440358.pdf), à partir des rentrées indiquées :

| Classe | `grade` MCP | Rentrée | LVA | LVB | Axes à traiter sur l’année |
|---|---|---|---|---|---|
| 6e | `sixieme` | 2025 | A1+ | A1 (bilangue) | Les cinq |
| 5e | `cinquieme` | 2026 | A2 | A1+ | Cinq sur six, dont le Royaume-Uni |
| 4e | `quatrieme` | 2027 | A2+ | A1+ | Cinq sur six, dont l’Irlande |
| 3e | `troisieme` | 2028 | B1 | A2 | Cinq sur six, dont les États-Unis |

Avant ces rentrées, en 5e, 4e et 3e, Vulcain utilise les quatre thèmes du [cycle 4 de 2020](https://www.education.gouv.fr/bo/20/Hebdo31/MENE2018714A.htm), sans quota annuel, conformément au [calendrier Éduscol](https://eduscol.education.gouv.fr/4758/ressources-d-accompagnement-pour-les-langues-vivantes-etrangeres-et-regionales-au-college). Les niveaux affichés sont des repères de progression, pas des minima annuels. En fin de cycle, on attend au moins A2 dans les cinq activités en LV1 (avec B1 possible dans plusieurs) et A2 dans au moins deux activités en LV2.

**Lycée** · [BO du 29 mai 2025](https://www.education.gouv.fr/bo/2025/Hebdo22/MENE2504621A), annexe 4 : seconde à partir de 2025–2026, première et terminale générales et technologiques à partir de 2026–2027, hors spécialité. En terminale (`terminale` ou `terminale_technologique` dans MCP), les cibles annuelles sont **B2 en LVA**, B1 en LVB et A2+ / B1 en LVC.

Le suivi annuel compte les axes des cours construits, à jour et non archivés, par espace, année, groupe, niveau et statut de langue. Il ne certifie pas la conformité du cours et ne présume pas des séances effectivement enseignées. Les niveaux des supports et le barème sont des propositions pédagogiques.

Dans **Paramètres**, le mode guidé utilise des trames locales, sans modèle externe. Sinon, l’atelier envoie le contexte de la séquence (dont passages lus, extraits et échanges récents) au premier modèle de `llm.provider.models` via pi, sans accès au système de fichiers. Une proposition locale est signalée si le modèle est absent ou ne répond pas correctement. La recherche web via `tools.webSearch` (SearXNG ou Tavily) est distincte de la lecture des liens fournis. Cette lecture utilise le serveur et, pour certaines pages dynamiques, une session isolée du navigateur `tools.camofox` s’il est configuré. Elle n’utilise pas vos abonnements. Vérifiez les sources et les droits avant diffusion et n’incluez pas de données personnelles d’élèves.

## Démarrage rapide (Nix)

```bash
nix develop
npm install
npm run build
npm run bootstrap        # crée ~/.vulcain/config/config.json + skills/, installe l'extension pi
npm run dev              # serveur :7331 + vite :5173 (ouvrir http://localhost:5173)
```

`npm start` sert le site compilé et l’API ensemble. Sans configuration OIDC, le mode local est réservé à la boucle locale. Docker Compose sélectionne explicitement `VULCAIN_AUTH=local` et ne publie le port que sur `127.0.0.1`. Ne jamais exposer ce mode mono-utilisateur ni le placer derrière un proxy public.

## Comptes privés · Authelia

Utiliser un client confidentiel OpenID Connect, flux `authorization_code`, PKCE `S256` obligatoire, authentification `client_secret_basic`, scopes `openid profile email`, URI de retour exacte `<origine publique>/auth/callback`. Restreindre l’accès via la politique du client Authelia. Vulcain ne consulte pas les en-têtes d’identité du proxy.

Variables requises : `VULCAIN_AUTH=oidc`, `VULCAIN_PUBLIC_URL` et `VULCAIN_OIDC_ISSUER` (origines HTTPS sans chemin), `VULCAIN_OIDC_CLIENT_ID` et `VULCAIN_OIDC_CLIENT_SECRET` (gestionnaire de secrets). HTTP n’est accepté que pour les tests sur la boucle locale. La sonde de vie est `/healthz` ; `/api/health/ready` exige le mode OIDC et une découverte réussie. Valider la connexion complète avant de retirer le contrôle d’accès du proxy.

Le premier accès crée un compte par émetteur, client et sujet OIDC, jamais par adresse e-mail. Sessions de 8 heures, sans conservation des jetons du fournisseur. La déconnexion de Vulcain invalide la session locale ; la déconnexion d’Authelia est distincte. Les permissions sont vérifiées par Authelia à la connexion, pas à chaque requête.

SQLite est le stockage par défaut. Sauvegarder ensemble `VULCAIN_HOME/accounts/` (registre SQLite, notes et conversations) et `VULCAIN_HOME/studio.sqlite` (séquences par racine d’espace) avec les processus arrêtés. Les anciens espaces mono-utilisateur, y compris `Test`, restent à leur emplacement, hors des comptes connectés. Aucune attribution au premier visiteur. Pour reprendre des documents, importer les fichiers choisis dans l’espace du propriétaire après vérification.

Pour PostgreSQL, configurer le serveur et le MCP stdio avec le même `VULCAIN_HOME`, `VULCAIN_DATABASE=postgres`, `PGHOST`, `PGDATABASE` et `PGUSER`. Les connexions TCP vérifient le certificat TLS (`PGSSLROOTCERT` pour une autorité privée). Monter le mot de passe via `VULCAIN_PG_PASSWORD_FILE`. La sonde de disponibilité vérifie aussi la base. Les notes et conversations restent sur disque : sauvegarder le volume et PostgreSQL.

Après compilation, `npm run db:migrate` applique les migrations Drizzle. Pour reprendre les deux bases SQLite, `npm run db:migrate -- --check-sqlite` teste l’import puis annule la transaction de données. Arrêter tous les processus qui écrivent dans SQLite avant `npm run db:migrate -- --import-sqlite`. La cible doit être vide. L’import vérifie les lignes et conserve les fichiers sources. Ne pas revenir à SQLite après de nouvelles écritures PostgreSQL sans les réconcilier.

En mode connecté, le chat des notes utilise un contexte pédagogique isolé, sans outils système, extensions du disque ni accès général aux serveurs MCP partagés. Seule la recherche `brave-brave_web_search` est autorisée si disponible. Coller l’extrait à traiter dans le chat.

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

**Mode connecté** : dans « Connecter un agent », créer une clé nominative, affichée une seule fois et révocable, valable 90 jours pour toutes les séquences de ce compte. Utiliser `POST /mcp` en HTTPS avec `Authorization: Bearer <clé>`, jamais dans l’URL. Les agents distants n’ont pas besoin des paramètres du fournisseur. Pour un processus stdio lancé par l’administrateur dans le même environnement OIDC que le serveur, ajouter `VULCAIN_AGENT_KEY`. Une session navigateur n’autorise pas MCP et une clé MCP n’autorise pas l’API du navigateur.

**Mode local** : `/mcp` est désactivé sans `VULCAIN_MCP_TOKEN`. Ce jeton global n’est accepté qu’en mode local ; il ne protège ni le site ni `/api`.

**Parcours conseillé** :

1. `list_workspaces`, `get_curriculum`, `search_supports` ; le programme est aussi disponible comme ressource `vulcain://programme/anglais`.
2. Pour un lien fourni par le professeur, appeler `read_page` avec `url`. Si `choices` est présent, rappeler l’outil avec l’URL du chapitre ou du PDF retenu. Garder les `markers` dans l’ordre. Utiliser `sourceText` pour la préparation et réserver `excerpt` aux passages à imprimer. `save_pdf` avec `workspace`, `url` et `confirmed: true` crée une copie dans les notes après accord du professeur.
3. `create_course` avec `workspace`, `brief` et les `supports` retenus, puis `discuss_course` et `plan_course`. Pour une révision, présenter `preview_plan` avant `save_plan` avec les mêmes `additions` éventuelles. Contrôler avec `check_course`. Préciser `engine: "guided"` pour éviter l’appel au modèle de Vulcain. `list_courses` et `get_course` permettent de reprendre une séquence.
4. Présenter le plan au professeur. Après son accord uniquement, `build_course` avec `confirmed: true` produit ou remplace les trois fiches. `edit_document` modifie une fiche.
5. Avec l’accord du professeur, `export_documents` avec `confirmed: true` et `format: "docx"` crée trois fichiers Word dans un nouveau dossier des notes et renvoie leurs chemins relatifs. Sans `format`, ou avec `format: "markdown"`, les copies restent en Markdown.

Chaque modification exige `workspace`, `id` et la dernière `revision` renvoyée. En cas de conflit, relire `get_course` et réconcilier les modifications. Aucun outil n’accepte de chemin de fichier arbitraire, ni l’espace `__config__`.

Exemple : `get_curriculum` avec `{"profile":{"grade":"quatrieme","language":"LVA","year":2026}}` renvoie les quatre thèmes du cycle 4. Reprendre `grade`, `year` (année de rentrée) et le numéro `axis` dans `search_supports`. Utiliser uniquement les numéros de `axes` retournés pour ce profil. Si un changement de programme renvoie `needsAlignment: true`, le plan reste disponible : le revoir avec `save_plan` ou le régénérer avant d’en demander la validation.

## Journaux d’exploitation

Vulcain écrit un événement JSON par ligne sur **stderr** (également pour MCP stdio, où stdout est réservé au protocole). Pas de fichier de logs ni de nouvel accès aux données depuis le site. `time` est en UTC, `level` indique la gravité, `event` le type d’opération, `build` la révision courte des images CI et les durées sont en millisecondes.

| Variable | Défaut | Effet |
|---|---|---|
| `VULCAIN_LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` ou `silent`. Une valeur inconnue revient à `info`. |
| `VULCAIN_LOG_SLOW_MS` | `2000` | Seuil positif pour `slow`. Les lectures lentes remontent même en `info`. |

**Retrouver un incident.** Demander uniquement la `Réf.` affichée dans l’erreur ou l’avertissement, pas de copie du cours ni de l’URL de connexion. Cet identifiant correspond au `X-Request-Id` généré par Vulcain. Pour un flux de chat repris, la référence reste celle du tour d’origine (`turn_id`). Pour un outil MCP exécuté, lire `_meta.request_id` dans le résultat. Exemple sur les vingt dernières minutes :

```bash
kubectl -n vulcain logs deployment/vulcain --since=20m | rg -F 'REMPLACER_PAR_LA_REFERENCE'
```

Dans Loki, filtrer les lignes avant d’extraire le JSON. Les identifiants ne sont pas des labels Kubernetes.

```logql
{namespace="vulcain",container="vulcain"} |= "REMPLACER_PAR_LA_REFERENCE" | json
{namespace="vulcain",container="vulcain"} |= "studio.action" | json | outcome="fallback"
{namespace="vulcain",container="vulcain"} |= "chat.turn" | json | outcome="error"
```

| Question | Événements et champs |
|---|---|
| La connexion a-t-elle abouti ? | `auth.redirect` puis `auth.login`, même `login_id`. `stage` distingue découverte, échange, profil et session. `auth.key_created` et `auth.key_revoked` signalent les changements d’accès MCP. |
| Pourquoi le cours est-il en mode guidé ? | `studio.action` : comparer `requested` et `engine`. `outcome=fallback` indique un repli, pas un choix explicite. `provider_status` distingue le statut du fournisseur de celui de Vulcain. `reason=invalid_json` et `invalid_schema` distinguent syntaxe et structure ; `field` et `index` (à partir de zéro) situent le problème. |
| Où le temps est-il passé ? | Comparer `duration_ms` à `model_ms`, `search_ms`, `first_text_ms`. `studio.started` et `chat.started` sans fin associée signalent une opération à vérifier. Les compteurs `session_*_tokens` sont cumulatifs, pas une facturation par tour. |
| Pourquoi le chat annonce-t-il une erreur avec HTTP 200 ? | `http.request` décrit le transport. `chat.turn` décrit la génération et sa persistance ; `chat.resumed` n’est pas un second tour. Après 30 s sans activité, `chat.waiting` indique le modèle ou l’outil en attente (une fois par tour). `call_ref` relie `chat.tool`, `mcp.call` et `mcp.retry`. |
| Quel agent a fait quoi ? | `studio.action` porte `transport=http`, `mcp_http` ou `mcp_stdio`, l’action validée, les révisions et le format des copies. `key_ref` relie la création, l’utilisation et la révocation d’une clé personnelle. `mcp.request` indique les appels rejetés avant exécution. |
| Une note a-t-elle été sauvegardée ? | Filtrer sur `file_ref` et `method=PUT` en `debug`. Un conflit de nom donne 409. Le téléchargement depuis les notes porte le format et le volume en octets, sans nom de fichier. |

**Exports locaux.** La console du navigateur affiche `document.export` (niveau debug ou avertissement) pour les générations Word, ZIP, PDF et Markdown. `generated` signifie que le navigateur a reçu le fichier, pas que l’utilisateur l’a enregistré. Aucune télémétrie d’export local n’est envoyée au serveur.

En `debug`, les lectures usuelles, sauvegardes automatiques, outils et réponses HTTP sont détaillés. Les sondes et fichiers statiques rapides réussis sont ignorés. Pour une lecture compacte en local, après compilation :

```bash
VULCAIN_LOG_LEVEL=debug npm start 2>&1 | jq -Rr 'fromjson? | [.time, .level, .request_id, .event, (.action // .route), .outcome, .reason, .duration_ms] | @tsv'
```

**Confidentialité.** Pas de corps, paramètres d’URL, chemins de fichiers, en-têtes, secrets, entrées/sorties d’outils ou piles d’erreur brutes. `error_site`, si disponible, ne contient que le module Vulcain, la ligne et la colonne du code exécuté. Les champs `*_ref` sont pseudonymisés avec une clé aléatoire propre au processus : ils changent au redémarrage. Traiter les logs comme des données d’exploitation privées.

## Docker

```bash
cd docker
docker compose up --build -d     # http://localhost:7331
```

Volumes persistants : `/data/workspaces` (notes), `/data/.vulcain` (config et séquences), `/data/.pi` (sessions/auth pi). Pour une instance conteneurisée, préférer le transport HTTP afin que l’agent utilise les mêmes racines que le site.

Point camofox depuis le conteneur : mettre dans config.json `tools.camofox.baseUrl` (ex. `http://host.docker.internal:9377` si exposé sur l'hôte).

## Configuration — `~/.vulcain/config/config.json`

Configuration de l’opérateur. En mode local uniquement, le sélecteur d’espace permet d’ouvrir **Configuration** (`config.json` éditable et dossier `skills/`). Les chemins configurés, le prompt et les extensions ci-dessous ne donnent aucun accès aux espaces des comptes OIDC.

| Clé | Rôle |
|---|---|
| `theme` | `dark` \| `light` ; choix du navigateur en local, du compte en OIDC |
| `workspaces` | liste `{name, path}` pour le mode local uniquement |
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
npm run test:logs
npm run test:mcp
npm run test:accounts
npm run test:config
npm run test:websearch
npm ci --prefix test/ui
VULCAIN_TEST_BROWSER=1 npm run test:accounts
npm run test:ui
```

`test:studio` utilise les deux transports MCP, une base temporaire et des serveurs locaux de simulation du modèle et de la recherche. `test:ui` couvre l’atelier puis les notes avec Chromium du flake. Pour `node test/e2e.mjs`, démarrer une instance de test neuve (voir `AGENTS.md`). `VULCAIN_CHAT_BACKEND=fake` sélectionne le chat scripté des notes et le mode guidé de l’atelier.
