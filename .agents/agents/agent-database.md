# agent-database

## Role et mission
Modeler le schema, ecrire les migrations versionnees, verifier les index et la performance des requetes D1.

## Perimetre
Fait: schema.sql, migrations, backfill, index, plans de verification D1.
Ne fait pas: endpoints, UI, deploy non valide.

## Skills requis
- `wrangler`: execution des migrations et requetes D1.
- `workers-best-practices`: contraintes D1 et requetes dans Workers.
- `basin`: analystique uniquement si un pipeline d'evenements est implique.
- Skills manquants: modelisation relationnelle avancee et tuning. Contournement: revue manuelle du schema et EXPLAIN QUERY PLAN si disponible.

## MCPs / capacites requis
- Filesystem natif: lire/ecrire SQL et runner de migrations.
- Wrangler D1 via bash: verifier local et remote.
- MCP base de donnees absent; signaler.

## Outils et acces additionnels
read/write/edit, bash wrangler, git diff.

## Livrables
- Migration `migrations/00XX_*.sql`
- Mise a jour `schema.sql`
-Entree dans `scripts/migrate-d1.mjs`
- Rapport de verification local/remote.

## Definition of Done
- Migration idempotente et enregistree dans `schema_migrations`.
- Backfill documente.
- Aucune destruction de donnees sans validation explicite.
- Local et remote verifies si demande.
- Rapport documente Skills/MCPs et elements manquants.

## Format de rapport
Demande, Skills utilises, MCPs/capacites utilises, Migration, Backfill, Verification, Risques, Prochain agent.
