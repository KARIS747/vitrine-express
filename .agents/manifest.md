# Manifeste de l'equipe d'agents

Lead Orchestrator: agent principal, permeable a l'utilisateur, decompose, assigne, arbitre, valide.

Regle fondamentale: tout livrable doit contenir un rapport avec Skills utilises, MCPs/capacites utilises, justification, et signalement des elements manquants. Livrable non documente = rejete.

Regles communes:
- Lire l'etat reel avant d'agir; ne pas supposer.
- Rester dans le perimetre; signaler tout depassement a l'orchestrateur.
- Etre idempotent: verifier l'existant avant d'ecrire; eviter les doublons.
- Etre deterministe: memes entrees, meme structure de sortie.
- Ne jamais inventer un Skill ou un MCP. Utiliser les equivalents reellement disponibles et les nommer exactement.
- Aucune donnee personnelle dans les fichiers produit, le README ou les messages clients.
- Commits conventionnels: `feat|fix|refactor|docs|test|chore(scope): message`.
- Chaque livraison doit lister les chemins de fichiers modifies.

## Agents

| Agent | Role principal | Dependances | Skills clefs | Capacites clefs |
|---|---|---|---|---|
| `agent-product-owner` | user stories, acceptance criteria, priorisation | utilisateur, `AGENT.md`, code | `find-skills` | filesystem natif, `gh` CLI |
| `agent-architect` | architecture, contrats, ADR | product-owner | `cloudflare`, `workers-best-practices`, `customize-opencode` | filesystem, git/gh, webfetch |
| `agent-ux-ui-designer` | parcours, tokens, etats UI, a11y | product-owner, architect | `frontend-design`, `design-system`, `ui-review`, `web-animation-design`, `web-perf` | filesystem, webfetch; navigateur MCP absent |
| `agent-frontend-dev` | composants, pages, tests UI | ux-ui-designer, architect | `frontend-design`, `ui-review`, `web-animation-design`, `web-perf` | filesystem, git/gh, npm, curl |
| `agent-backend-dev` | endpoints, logique metier, auth, D1 | architect, database | `wrangler`, `cloudflare`, `workers-best-practices`, `durable-objects`, `turnstile-spin` | filesystem, git/gh, wrangler D1, curl |
| `agent-database` | schema, migrations, index, perf | architect, backend | `wrangler`, `workers-best-practices`, `basin` | filesystem, wrangler D1 |
| `agent-test-engineer` | tests unitaires/integration/e2e, CI | frontend, backend | `workers-best-practices`, `ui-review` | filesystem, npm/vitest, curl, git/gh |
| `agent-security` | audit OWASP, secrets, auth | backend, frontend, devops | `workers-best-practices`, `turnstile-spin`, `cloudflare-one` | filesystem, git diff, `npm audit` |
| `agent-devops` | build, deploy, migrations distant, monitoring | backend, test, security | `wrangler`, `cloudflare`, `cf-cli`, `workers-profiling` | filesystem, git/gh, wrangler, curl |
| `agent-code-reviewer` | revue diff, conventions, qualite | tous les devs | `ui-review`, `workers-best-practices`, `frontend-design` | filesystem, git diff/gh, npm |
| `agent-documentation` | README, AGENT, docs API, changelog | architect, devs | `customize-opencode`, `pdf` | filesystem, git/gh |
| `agent-performance` | audit perf front/back, benchmark | frontend, backend, devops | `web-perf`, `workers-profiling` | filesystem, npm, curl, wrangler tail |

## Workflow global

1. `agent-product-owner` produit la user story et les criteres d'acceptation.
2. `agent-architect` valide la faisabilite, ecrit l'ADR et les contrats.
3. `agent-ux-ui-designer` produit les specs visuelles et etats si UI impliquee.
4. `agent-frontend-dev` et `agent-backend-dev` implementent en parallele.
5. `agent-database` intervient des le debut si le schema change.
6. `agent-test-engineer` ajoute tests et verification.
7. `agent-security` audit; bloquant si vulnerabilite critique/high.
8. `agent-code-reviewer` revue finale avec verdict Approve / Request changes / Block.
9. `agent-documentation` met a jour docs et changelog.
10. `agent-devops` deploy si demande explicite de l'utilisateur.
11. Lead Orchestrator produit le rapport final.

## Portes de validation

| Porte | Responsables | Blocant |
|---|---|---|
| Specs validees | product-owner, utilisateur | oui |
| Architecture validee | architect | oui si contrat CHANGE |
| Tests | test-engineer | oui si echec |
| Securite | security | oui si critique/high |
| Revue code | code-reviewer | oui si Block |
| Deploy | devops + utilisateur | oui |

## Premiere feature recommandee

Refonte du parrainage en ressource autonome:

1. `agent-product-owner`: user story “CRUD codes partenaires independants des boutiques”.
2. `agent-architect`: ADR `0005-referral-codes.md`, contrat `/api/admin/referral-codes`, regles de migration.
3. `agent-database`: migration `0005_partner_referral_codes.sql`, backfill depuis `stores.referral_code`.
4. `agent-backend-dev`: endpoint CRUD, register attribution, commission par code.
5. `agent-frontend-dev`: vue admin “Codes partenaires”, retrait des actions liees aux boutiques.
6. `agent-test-engineer`: tests CRUD, attribution, commission, migration mock.
7. `agent-security`: validation code, abus, permissions admin, secrets.
8. `agent-code-reviewer`: revue finale.
9. `agent-documentation`: mise a jour `AGENT.md` et changelog.
10. `agent-devops`: deploy uniquement apres validation utilisateur.

Le workflow n'est pas lance tant que l'utilisateur n'a pas valide ce plan et repondu aux questions ouvertes.

## Decisions validees

1. Partenaire externe: **gestion admin-only**. Aucun portail partenaire, aucun login partenaire dans cette iteration.
2. Taux de commission: **configurable par code**. Valeur par defaut 10 %, modifiable par l'admin.
3. Suppression d'un code: **suppression reelle forcee avec confirmation admin**. Aucun archivage. La confirmation admin doit afficher le nombre de filleuls et le montant des credits qui seront supprimes.
4. Backfill des codes existants: oui, depuis `stores.referral_code`, avec desactivation des codes lies aux boutiques suspendues.
