# Inventaire Skills / MCPs

Date: 2026-11-30
Projet: VitrineExpress, React 18 + Vite + TypeScript + Tailwind, Cloudflare Pages Functions, D1, Wrangler, Vitest.

Regle: aucun sous-agent ne doit declarer un Skill ou un MCP qu'il n'a pas reellement mobilise. Si un element est absent, il doit le signaler a l'orchestrateur et proposer un contournement.

## Skills disponibles dans l'environnement

| Skill | Description courte | Cas d'usage ideal |
|---|---|---|
| `agents-sdk` | Construire/debugger/revoir des applications Cloudflare Agents SDK | Agents durable, workflows, etat persistant |
| `ai-video-generation` | Generer des videos IA via CLI | Video marketing, assets multiples |
| `basin` | Analytics Cloudflare Basin / R2 Iceberg | Pipelines d'evenements, requetes analytiques |
| `canvas-design` | Creer des visuels statiques PNG/PDF | Poster, identite visuelle ponctuelle |
| `cf-cli` | CLI Cloudflare pour API et ressources | Quand il n'y a pas de wrangler.toml; ici non prioritaire |
| `cloudflare` | Decouvrir les produits Cloudflare adaptes | Architecture, choix produitCloudflare |
| `cloudflare-email-service` | Email Sending / Email Routing | Emails transactionnels, routage |
| `cloudflare-one` | Zero Trust / SASE Cloudflare | Securite acces, policies |
| `cloudflare-one-migrations` | Migrations vers Cloudflare One | Migration VPN/SWG |
| `customize-opencode` | Modifier configuration OpenCode, agents, skills, permissions | Creation d'agents invokables dans `.opencode/agents` |
| `design-system` | Tokens, composants, slides, systeme de design | Design tokens et specs composants |
| `diagnose-crash` | Diagnostiquer un crash systeme via coredump | Debug natif Linux, hors perimetre SaaS |
| `docx` | Creer/lire/modifier des documents Word | Livrables Word, hors perimetre principal |
| `durable-objects` | Construire/debugger des Durable Objects | Etat coordonne Cloudflare |
| `find-skills` | Decouvrir/installer des skills | Quand un skill manque et doit etre cherche |
| `frontend-design` | Direction artistique web, typographie, layout, motion | UI distinctive, pages produit |
| `gateway-workers` | Workers pour Gateway HTTP policies | Securise reseau avance |
| `hyperframes` | Creer/rendre videos HTML | Videos produit, explainers |
| `hyperframes-animation` | Animations HyperFrames | Motion design video |
| `hyperframes-audio` | Mixage audio HyperFrames | Audio video |
| `hyperframes-cli` | CLI HyperFrames | scaffold/check/render/share |
| `hyperframes-core` | Contrat de composition HyperFrames | Structure video deterministe |
| `hyperframes-creative` | Direction creative HyperFrames | palette, typographie, narration video |
| `hyperframes-keyframes` | Keyframes/zoom/reframe HyperFrames | mouvements de camera video |
| `hyperframes-registry` | Blocs HyperFrames prets a l'emploi | composants video |
| `hyperframes-studio` | Travail avec utilisateur sur projet HyperFrames | storyboard, workflow video |
| `k2` | Logs durables K2 / K2 Streams | audit logs, streaming logs |
| `lead-magnets` | Strategie de lead magnet | acquisition marketing hors produit |
| `media-use` | Media pour videos HyperFrames | images, voix, iconographie video |
| `motion-graphics` | Motion graphic courte | animation courte video |
| `music-to-video` | Video syncetisee sur musique | video musicale |
| `nextjs-on-cloudflare` | Next.js sur Cloudflare avec vinext | hors stack actuelle (Vite SPA) |
| `omarchy` | Personnalisation desktop Linux | hors perimetre projet |
| `omarchy-app` | Creer app desktop Omarchy | hors perimetre projet |
| `pdf` | Creer/lire/modifier PDF | fiches d'acces, documents PDF |
| `remotion-best-practices` | Router de skills Remotion | video Remotion |
| `remotion-to-hyperframes` | Porter du code/footage vers HyperFrames | migration video |
| `reverse-any-video` | Reconstruire une video en HyperFrames | reverse engineering video |
| `sandbox-migrate-to-next` | Migrer Sandbox Cloudflare | hors perimetre |
| `sandbox-next` | Cloudflare Sandbox preview SDK | hors perimetre |
| `sandbox-stable` | Cloudflare Sandbox stable | hors perimetre |
| `steal` | Copier style d'editing video | marketing video |
| `style-sampling` | Nouvel episode dans un style video etabli | video style |
| `turnstile-spin` | Configurer Cloudflare Turnstile | anti-bot formulaires |
| `ui-review` | Revue UI: design system, a11y, best practices | audit UI avant validation |
| `web-animation-design` | Animations web naturelles et accessibles | motion UI, transitions, prefers-reduced-motion |
| `web-perf` | Audit/optimisation performance web | Core Web Vitals, bundle, LCP/CLS |
| `workers-best-practices` | Best practices Cloudflare Workers | Pages Functions, securite, performance |
| `workers-profiling` | Profiling CPU/memoire Workers/DO | debugging performance deployed |
| `wrangler` | Commandes Wrangler: dev, deploy, D1, KV, R2 | build/dev/deploy/migrations D1 |

## Skills manquants constates

Ces besoins de la mission n'ont pas de Skill dedie dans l'environnement:

| Besoin | Contournement |
|---|---|
| Analyse fonctionnelle, user stories, RICE/MoSCoW | Raisonner depuis le code, AGENT.md et besoins utilisateur; produire des docs markdown structures |
| Modelisation C4, ADR, diagrammes | Markdown + Mermaid dans `docs/architecture` |
| UX research, prototypage Figma/Penpot | `frontend-design`, `design-system`, `ui-review`; wireframes ASCII/Markdown |
| Strategie de tests, TDD, fixtures, coverage | Vitest existant; tests ecrits directement, pas de Skill dedie |
| OWASP/STRIDE, SCA, SAST, secret scanning | Revue manuelle + `npm audit` + `git diff`; pas de scanner MCP connecte |
| Docker/K8s/Terraform, pipelines CI, observabilite | Cloudflare Pages + Wrangler; pas de conteneur/IaC dans ce projet |
| Documentation technique / OpenAPI | Markdown + `AGENT.md`; pas de generateur de doc connecte |

## MCPs et connecteurs reels

### MCPs configures dans `~/.config/opencode/opencode.json`

Tous les MCPs ci-dessous sont **configures avec `enabled: false`**. Ils ne sont donc pas connectes et ne doivent pas etre presentes comme utilises.

| MCP | Capacite potentielle | Etat |
|---|---|---|
| `filesystem` | lecture/ecriture filesystem | configure, desactive |
| `fetch` | fetch HTTP | configure, desactive |
| `sqlite` | SQLite local d’un autre projet, chemin utilisateur masqué | configure, desactive |
| `memory` | memoire persistante | configure, desactive |
| `sequential-thinking` | raisonnement structure | configure, desactive |
| `playwright` | navigation/screenshot navigateur | configure, desactive |
| `puppeteer` | navigateur headless | configure, desactive |
| `youtube-transcript` | transcripts YouTube | configure, desactive |
| `github` | issues/PR GitHub via MCP | configure, desactive |
| `gitlab` | GitLab | configure, desactive |
| `brave-search` | recherche web | configure, desactive |
| `postgres` | PostgreSQL | configure, desactive |
| `slack` | Slack | configure, desactive |
| `notion` | Notion | configure, desactive |
| `google-drive` | Google Drive | configure, desactive |
| `google-maps` | Google Maps | configure, desactive |
| `docker` | Docker | configure, desactive |
| `kubernetes` | Kubernetes | configure, desactive |
| `sentry` | monitoring Sentry | configure, desactive |
| `stripe` | paiements Stripe | configure, desactive |
| `higgsfield` | generation video distante | configure, desactive |
| `canva` | design Canva | configure, desactive |

### Capacites natives disponibles utilisees comme equivalents

| Capacite | Outil natif | Agents dependants |
|---|---|---|
| Filesystem | `read`, `write`, `edit`, `glob`, `grep`, `list` | tous |
| Git | `bash` avec `git`, `gh` CLI authentifie | product-owner, architect, frontend, backend, test, security, devops, reviewer, documentation |
| Package manager / scripts | `bash` avec `npm` | frontend, backend, tests, devops, performance |
| HTTP / API | `curl` via bash, `webfetch`, `websearch` | backend, test, security, performance |
| Cloudflare D1 | `wrangler d1 execute` via bash | backend, database, test, devops |
| Cloudflare Pages / Workers | `wrangler pages deploy`, `wrangler dev`, `wrangler tail` | devops, backend, frontend, performance |
| GitHub issues/PR | `gh` CLI | product-owner, reviewer, devops, documentation |
| Browser | aucun MCP navigateur actif; `webfetch`/`websearch` seulement | UX/UI, frontend, test, performance |

### MCPs manquants signales a l'orchestrateur

- MCP navigateur actif pour Playwright/Cypress: absent.
- MCP design Figma/Penpot: absent.
- MCP base de donnees: absent; equivalent CLI Wrangler D1 disponible.
- MCP cloud provider: absent; equivalent CLI Wrangler disponible.
- MCP CI: absent; equivalent `gh` CLI disponible.
- MCP SAST/SCA/secret scanning: absent; equivalents partiels `npm audit` et revue manuelle.

## Matrice Agent ↔ Skills ↔ MCPs/capacites

| Agent | Skills | MCPs/capacites reels |
|---|---|---|
| `agent-product-owner` | `find-skills` | filesystem natif, `gh` CLI |
| `agent-architect` | `cloudflare`, `workers-best-practices`, `customize-opencode` | filesystem natif, git/gh, `webfetch` |
| `agent-ux-ui-designer` | `frontend-design`, `design-system`, `ui-review`, `web-animation-design`, `web-perf` | filesystem natif, webfetch/websearch; navigateur MCP absent |
| `agent-frontend-dev` | `frontend-design`, `ui-review`, `web-animation-design`, `web-perf` | filesystem, git/gh, npm, curl/webfetch; navigateur MCP absent |
| `agent-backend-dev` | `wrangler`, `cloudflare`, `workers-best-practices`, `durable-objects`, `turnstile-spin` | filesystem, git/gh, wrangler D1, curl |
| `agent-database` | `wrangler`, `workers-best-practices`, `basin` | filesystem, wrangler D1; DB MCP absent |
| `agent-test-engineer` | `workers-best-practices`, `ui-review` | filesystem, git/gh, npm/vitest, curl; CI MCP absent |
| `agent-security` | `workers-best-practices`, `turnstile-spin`, `cloudflare-one` | filesystem, git diff, `npm audit`; scanners MCP absents |
| `agent-devops` | `wrangler`, `cloudflare`, `cf-cli`, `workers-profiling` | filesystem, git/gh, wrangler, curl; cloud MCP absent |
| `agent-code-reviewer` | `ui-review`, `workers-best-practices`, `frontend-design` | filesystem, git diff/gh, npm lint/typecheck |
| `agent-documentation` | `customize-opencode`, `pdf` | filesystem, git/gh; generateur de doc absent |
| `agent-performance` | `web-perf`, `workers-profiling` | filesystem, npm, curl/webfetch, wrangler tail; navigateur profiling MCP absent |

## Changelog

| Date | Changement |
|---|---|
| 2026-11-30 | Inventaire initial cree. Aucun MCP active; capacites natives et CLI documentees. |
| 2026-11-30 | Decisions parrainage: admin-only, taux configurable par code, suppression reelle forcee avec confirmation admin; backfill des codes existants conserve. |
