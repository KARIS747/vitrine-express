# ADR-0005 — Codes de parrainage autonomes pour promoteurs externes

| Champ | Valeur |
|---|---|
| Identifiant | `ADR-0005` |
| Titre | Codes de parrainage autonomes pour promoteurs externes |
| Statut | **Accepté** (arbitrage de l'orchestrateur, decisions QO-01 a QO-10 tranchees) |
| Date | 2026-11-30 |
| Auteur | `agent-architect` |
| Source fonctionnelle | `docs/user-stories/US-REFERRAL-CODES.md` |
| Depends de | `agent-product-owner` (specs validees) |
| Hand-off vers | `agent-database`, `agent-backend-dev`, `agent-frontend-dev`, `agent-ux-ui-designer`, `agent-test-engineer`, `agent-security`, `agent-code-reviewer`, `agent-devops` |
| Perimetre | Architecture, modele de donnees, contrats HTTP, sequence de migration. **Aucun code applicatif modifie.** |

---

## 1. Contexte

### 1.1 Etat reel constate (non suppose)

- Le parrainage est une propriete de `stores` : `stores.referral_code` (UNIQUE) porte le code, `stores.referred_by_store_id` porte le parrain (`schema.sql` L30-34, `migrations/0004_referral_program.sql` L3-7).
- L'admin attribue/revoque le code depuis la fiche boutique via `POST/PATCH /api/admin/licenses` (`assignReferralCode`, `revokeReferralCode`, `markReferralCreditsPaid`, L580-610) et le UI `LicenseManagerView.tsx` L1196-1237.
- `GET /api/merchant/referral` expose les stats au commerçant et `MerchantDashboardView.tsx` L467-526 les affiche.
- Le taux est un hardcoded `REFERRAL_COMMISSION_RATE = 0.1` duplique dans `functions/_lib/referral.ts` L4 et `src/utils/referral.ts` L4.
- `referral_credits` est rattache a des boutiques (`referrer_store_id`, `referred_store_id`), une seule commission par filleul (`creditReferralOnPayment`, L132-165). La note de credit contient « Commission 10% ... ».
- La validation a l'inscription exige `stores.referral_code` correspondant **et** boutique parrain active (`register.ts` L60-73, L127-142) ; refus strict `400` « Code promo ou parrain invalide ».
- La reduction « 1ere annee » est calculee cote admin par `calculateRenewalExpectedAmount` avec `hasFirstYearReferral` base sur `referred_by_store_id` + absence de paiement paye + absence de credit (`licenses.ts` L437-458).
- Le projet existe deja : Pages Functions + D1 (`wrangler.toml`, binding `DB`), migrations idempotentes pilotees par `scripts/migrate-d1.mjs` (table `schema_migrations`), 95 tests Vitest.
- Aucun MCP n'est connecte dans l'environnement (voir `.agents/inventory.md`) ; seule la lecture/ecriture filesystem native et `git` en lecture ont ete mobilisees.

### 1.2 Probleme

Un promoteur externe ne peut pas etre rémunéré sans creer une boutique fictive. Le taux est fige, la suppression de code est impossible sans toucher a une boutique, et le statut d'un code suit le statut de la boutique porteuse.

### 1.3 Objectif

Faire du **code** la ressource autonome, adossee a un **partenaire** (promoteur externe), geree uniquement par l'admin, avec taux configurable, desactivation, suppression reelle avec apercu d'impact, backfill idempotent et conservation de l'eligibilite a la reduction des filleuls.

---

## 2. Arbitrage des questions ouvertes QO-01 a QO-10

| ID | Decision retenue (orchestrateur) | Consequences techniques |
|---|---|---|
| **QO-01** | Taux de commission = **entier 0..50**, valise par defaut **10**. Unite = **pourcent** stocke en `INTEGER`, pas un ratio `0.1`. | `CHECK (commission_rate_pct BETWEEN 0 AND 50)`. Validation serveur `Number.isInteger`. Arrondi `Math.round(montant_paye * pct / 100)` au FCFA le plus proche. Suppression des constantes `0.1` dupliquees. |
| **QO-02** | **Non retroactif**. Chaque credit fige le taux et le montant au moment de sa creation. | `referral_credits.commission_rate_pct` et `referral_credits.amount` sont immuables apres insertion. Un `PATCH setRate` ne met **jamais** a jour les credits. Le taux de la boutique n'est pas instancie : seule la source est le credit. |
| **QO-03** | **Hard delete autorise** apres confirmation admin affichant filleuls et credits ; l'eligibilite a la reduction des filleuls est **preservee par des instantanes sur `stores`**, jamais par un joint sur la ligne de code supprimee. | `stores.referral_discount_eligible`, `referral_discount_code_snapshot`, `referral_discount_partner_name_snapshot`, `referral_discount_granted_at`, `referral_discount_used` survivent a `DELETE referral_codes`. `stores.referred_by_code_id` passe a `NULL`. Les credits du code sont supprimes. Le renouvellement lit les snapshots, pas le code. |
| **QO-04** | Un code `legacy` **ne suit pas** la suspension posterieure de sa boutique d'origine. | Le statut est determine **uniquement au moment du backfill** depuis `is_active`, puis appartient a l'admin (`setStatus`). Aucun trigger, aucun `UPDATE ... FROM stores` apres 0005. |
| **QO-05** | **Refus strict** d'un code invalide a l'inscription (`400`), aucune boutique creee. | `POST /api/register` revalide cote serveur apres le pre-controle GET. Message unique et identique pour code inconnu, desactive, supprime ou mal forme : « Code promo ou parrain invalide ». Aucune indication d'existence passeee. |
| **QO-06** | **Retrait** du module de stats marchand dans cette iteration ; gestion des partenaires **admin-only**. | Supprimer `GET /api/merchant/referral`, `dbService.getMerchantReferralStats`, le panneau `MerchantDashboardView.tsx` L467-526 et les actions couplees boutique (`assignReferralCode`, `revokeReferralCode`, `markReferralCreditsPaid`) de `/api/admin/licenses` et du License Manager. Aucun portail/login partenaire (US-REF-901). |
| **QO-07** | Les colonnes couplees aux boutiques sont **supprimees dans une migration posterieure 0006**, pas dans la meme release. Pendant la transition elles sont **read-only / ignorees** par le code applicatif. | 0005 ecrit uniquement les nouvelles colonnes et lit les anciennes **uniquement dans le backfill**. 0006 est conditionne a un rapport de verification (0 reference residuelle). Aucun endpoint ne lit/ecrit `stores.referral_code` ou `stores.referred_by_store_id` apres 0005. |
| **QO-08** | Backfill : nom du partenaire = **nom de la boutique porteuse** ; coordonnees **laisees vides** (`NULL`). | `referral_partners.name = stores.name` (nom commercial public), `whatsapp/email/note = NULL` pour les partenaires `legacy`. Les coordonnees ne sont jamais remplies automatiquement depuis `stores.whatsapp_number` / `contact_email`. |
| **QO-09** | Modale de confirmation avec **compteurs** et bouton explicite « Supprimer definitivement », **sans saisie du code**. | Les compteurs viennent du meme `GET /api/admin/referral-codes/:codeId` que le detail (CA-005-2). Annuler = aucune mutation. Cote serveur, `DELETE` n'attend aucun champ de confirmation. |
| **QO-10** | Le commerçant ne voit que le **nom du partenaire**. Jamais de coordonnees. | `GET /api/register?code=` retourne `referrerName` et rien d'autre sur le partenaire (allow-list). Les champs `whatsapp/email/note` de `referral_partners` ne sont exposes que dans le detail **admin**. Aucune coordonnee dans les notes de licence/credit, ni dans les logs. |

---

## 3. Decision

### 3.1 Choices structurants

1. **Nouvelles tables autonomes** : `referral_partners` (identite du promoteur) et `referral_codes` (code, taux, statut, origine). Le nom generique `partners` est écarte (voir §7) au profit de `referral_partners`, plus explicite et sans collision future.
2. **`stores.referred_by_code_id`** devient la reference d'attribution. Les anciennes colonnes `stores.referral_code` / `stores.referred_by_store_id` deviennent des vestiges read-only (QO-07).
3. **Instantanes sur `stores`** pour la reduction 1ere annee (QO-03) : they are the sole source of truth for eligibility, y compris apres suppression du code.
4. **`referral_credits` par code et par partenaire** : colonnes `code_id` et `partner_id` ajoutees, plus `commission_rate_pct` fige. Les colonnes `referrer_store_id` restent presents mais ignorees pendant la transition.
5. **CRUD admin regroupe** sous `/api/admin/referral-codes` (collection + item + `mark-paid`). `/api/admin/licenses` ne gere plus de parrainage sauf l'application de la reduction au renouvellement, qui lit les instantanes.
6. **Migration en deux temps** : `0005_partner_referral_codes.sql` (creation, backfill, bascule) dans cette release ; `0006_drop_legacy_referral_columns.sql` dans une release ulterieure apres verification.

### 3.2 Diagramme du modele cible

```mermaid
erDiagram
    referral_partners ||--o{ referral_codes : "possede"
    referral_codes ||--o{ stores : "attribue a (referred_by_code_id)"
    referral_codes ||--o{ referral_credits : "genere (code_id)"
    referral_partners ||--o{ referral_credits : "beneficiaire (partner_id)"

    referral_partners {
        text id PK
        text name "obligatoire, 1..80"
        text whatsapp "admin-only, NULL si legacy"
        text email "admin-only, NULL si legacy"
        text note "admin-only, NULL si legacy"
        text created_at
        text updated_at
    }
    referral_codes {
        text id PK
        text code "normalise, unique, 4..16 [A-Z0-9]"
        text partner_id FK
        int commission_rate_pct "0..50, defaut 10"
        text status "active|disabled"
        text origin "external|legacy"
        text created_at
        text updated_at
    }
    stores {
        text id PK
        text referred_by_code_id FK "NULL apres hard delete"
        int referral_discount_eligible "instantane QO-03"
        text referral_discount_code_snapshot "instantane QO-03"
        text referral_discount_partner_name_snapshot "instantane QO-03"
        text referral_discount_granted_at "instantane QO-03"
        int referral_discount_used "0 puis 1 apres 1ere reduction"
        text referral_code "LEGACY lecture seule"
        text referred_by_store_id "LEGACY lecture seule"
    }
    referral_credits {
        text id PK
        text code_id FK
        text partner_id FK
        text referred_store_id
        text referrer_store_id "LEGACY lecture seule"
        text payment_id
        int amount "montant fige"
        int commission_rate_pct "taux fige"
        text status "due|paid|cancelled"
        text note
        text created_at
    }
```

### 3.3 Definition D1 cible (apres 0005)

```sql
CREATE TABLE IF NOT EXISTS referral_partners (
  id TEXT PRIMARY KEY,                 -- rpart_<uuid8> ; rpart_lgc_<code> pour le backfill
  name TEXT NOT NULL,                  -- 1..80 apres trim
  whatsapp TEXT,                       -- facultatif, admin-only
  email TEXT,                          -- facultatif, admin-only
  note TEXT,                           -- facultatif, admin-only, non journalise
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS referral_codes (
  id TEXT PRIMARY KEY,                 -- rcode_<uuid8> ; rcode_lgc_<code> pour le backfill
  code TEXT NOT NULL UNIQUE,           -- deja normalise (majuscules, sans espace)
  partner_id TEXT NOT NULL REFERENCES referral_partners(id) ON DELETE RESTRICT,
  commission_rate_pct INTEGER NOT NULL DEFAULT 10 CHECK (commission_rate_pct BETWEEN 0 AND 50),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  origin TEXT NOT NULL DEFAULT 'external' CHECK (origin IN ('external','legacy')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (length(code) BETWEEN 4 AND 16),
  CHECK (code NOT GLOB '*[^A-Z0-9]*')
);

ALTER TABLE stores ADD COLUMN referred_by_code_id TEXT;                -- FK logique, voir §3.5
ALTER TABLE stores ADD COLUMN referral_discount_eligible INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stores ADD COLUMN referral_discount_code_snapshot TEXT;
ALTER TABLE stores ADD COLUMN referral_discount_partner_name_snapshot TEXT;
ALTER TABLE stores ADD COLUMN referral_discount_granted_at TEXT;
ALTER TABLE stores ADD COLUMN referral_discount_used INTEGER NOT NULL DEFAULT 0;

-- referral_credits est reconstruit dans 0005 : les colonnes legacy deviennent nullable
-- pour accepter un partenaire sans boutique.
CREATE TABLE referral_credits (
  id TEXT PRIMARY KEY,
  code_id TEXT,
  partner_id TEXT,
  referred_store_id TEXT,
  referrer_store_id TEXT,              -- LEGACY, ignore par l'applicatif apres 0005
  payment_id TEXT,
  amount INTEGER NOT NULL DEFAULT 0,
  commission_rate_pct INTEGER NOT NULL DEFAULT 10 CHECK (commission_rate_pct BETWEEN 0 AND 50),
  status TEXT NOT NULL DEFAULT 'due' CHECK (status IN ('due','paid','cancelled')),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

Indexes a creer dans 0005 :

```sql
CREATE UNIQUE INDEX IF NOT EXISTS idx_referral_codes_code ON referral_codes(code);
CREATE INDEX IF NOT EXISTS idx_referral_codes_partner ON referral_codes(partner_id);
CREATE INDEX IF NOT EXISTS idx_referral_codes_status ON referral_codes(status);
CREATE INDEX IF NOT EXISTS idx_referral_credits_code_status ON referral_credits(code_id, status);
CREATE INDEX IF NOT EXISTS idx_referral_credits_partner ON referral_credits(partner_id);
CREATE INDEX IF NOT EXISTS idx_referral_credits_referred ON referral_credits(referred_store_id);
CREATE INDEX IF NOT EXISTS idx_stores_referred_by_code ON stores(referred_by_code_id);
```

### 3.4 Regles d'attribution et de commission

**Normalisation** (identique cote front et back, deja présente dans `functions/_lib/referral.ts` L6-8) : `String(v ?? '').trim().toUpperCase().replace(/\s+/g, '')`. Format final `^[A-Z0-9]{4,16}$`. Codes promos globaux reserves (`VIP237`, `PROMO10`, `EXPRESS`, `LANCEMENT`, `DOUALA`, `YAOUNDE`) : refus a la creation, traites comme promos a l'inscription (aucun partenaire, aucune commission). Generation par defaut : `REF` + 6 caracteres de l'alphabet non ambigu `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, 8 tentatives max.

**Attribution a l'inscription** (`POST /api/register`) :

1. Si `promoCode` est vide : boutique non parrainee, aucun snapshot, aucune commission.
2. Si `promoCode` est un promo global : `type: "promo"`, aucun partenaire, aucune commission.
3. Sinon : recherche `SELECT id, partner_id, commission_rate_pct FROM referral_codes WHERE code = ? AND status = 'active'`.
   - Introuvable ou `disabled` : `400` « Code promo ou parrain invalide », **aucune boutique creee** (QO-05).
   - Trouve : insertion de la boutique avec `referred_by_code_id = code.id` **et** les instantanes (`eligible=1`, `code_snapshot`, `partner_name_snapshot` via jointure `referral_partners.name`, `granted_at = created_at`, `used=0`) dans le **meme `db.batch`** que la boutique/categorie/licence/paiement.
4. La reduction 1ere annee est appliquee au renouvellement, pas a l'inscription ; la boutique demarre en `decouverte`.

**Commission au premier reglement payant** (`PATCH /api/admin/licenses`, action `renew`, apres enregistrement du paiement) :

```text
si store.referred_by_code_id est NULL -> aucun credit (code supprime ou jamais attribue)
si un credit existe deja pour store.id -> aucun credit (anti-doublon)
code = SELECT commission_rate_pct, partner_id FROM referral_codes WHERE id = store.referred_by_code_id
si code introuvable -> aucun credit
pct = code.commission_rate_pct              // taux en vigueur AU MOMENT du credit (QO-02)
montant = Math.round(amountPaid * pct / 100)
si montant <= 0 -> aucun credit             // couvre pct = 0 et montant paye = 0
INSERT referral_credits (code_id, partner_id, referred_store_id, referrer_store_id=NULL,
                         amount=montant, commission_rate_pct=pct, status='due',
                         note='Commission <pct>% sur règlement de <nom boutique> (<montant> FCFA) ...')
```

Le note ne contient aucun secret (token, PIN, clé admin, coordonnee partenaire). Le montant et le taux inserts ne sont plus modifies ensuite (QO-02). `referralCommission(amount, ratePct)` remplace l'ancienne fonction a taux fixe dans les deux modules dupliques ; l'ancienne constante `0.1` disparait.

`referral_discount_used` est mis a `1` par l'action `renew` **des que la reduction 1ere annee est appliquee**, independamment de la creation d'un credit : avec un taux a 0 ou un montant paye a 0, aucun credit n'est cree mais le droit a la reduction est quand meme consomme (CA-008-3, EC-05). La fonction de credit ne touche pas a cette colonne.

**Reduction 1ere annee apres suppression** (QO-03) :

```text
hasFirstYearReferral = store.referral_discount_eligible = 1
                    AND store.referral_discount_used = 0
label admin = "Filleul de <referral_discount_partner_name_snapshot>"
```

Aucun `JOIN referral_codes`, aucun `JOIN stores ref ON ref.id = stores.referred_by_store_id`. Le code supprime laisse `referred_by_code_id = NULL` mais les instantanes intacts, donc le filleul conserve son droit jusqu'a son premier renouvellement reduce.

### 3.5 Limites D1 / SQLite prises en compte

- `ALTER TABLE ... ADD COLUMN ... REFERENCES ... ON DELETE SET NULL` n'est pas utilise : la FK sur `stores.referred_by_code_id` est **logique**, garantie par le code applicatif (`UPDATE ... SET NULL` dans le `DELETE`), afin de rester compatible avec le moteur D1 et les migrations deja appliquees.
- `referral_credits.referrer_store_id` et `referred_store_id` sont `NOT NULL` dans le schema actuel : 0005 **reconstruit la table** (rename/copy/drop) pour rendre `referrer_store_id` nullable (partenaire sans boutique) et ajouter `code_id`, `partner_id`, `commission_rate_pct`. Sans reconstruction, aucun credit d'un promoteur externe ne pourrait etre insere.
- `DELETE` (hard delete) n'est pas delegate a un `ON DELETE CASCADE` : il est execute explicitement dans un `db.batch` pour garantir l'ordre (credits -> attribution -> code -> partenaire orphelin) et l'audit avec compteurs.
- `DROP COLUMN` est reserve a 0006 : les indexes legacy sont supprimes avant les colonnes. Si la version D1 cible ne supporte pas `DROP COLUMN`, 0006 reconstruit `stores` (create/copy/drop/rename) — decision a valider par `agent-database` au moment de cette migration, pas dans cette release.

---

## 4. Sequence de migration

### 4.1 `0005_partner_referral_codes.sql` + entree dans `scripts/migrate-d1.mjs`

**Id : `0005_partner_referral_codes`**, enregistre via `markApplied` dans `schema_migrations`. Idempotente : `CREATE TABLE IF NOT EXISTS`, verification `pragma_table_info('stores')` avant chaque `ALTER TABLE`, IDs backfill deterministes, `INSERT OR IGNORE`, et `UPDATE ... WHERE referred_by_code_id IS NULL AND code_id IS NULL`.

Etapes :

1. Creer `referral_partners`, `referral_codes`, les indexes.
2. Ajouter les 6 colonnes `stores` (§3.3) si absentes.
3. Reconstruire `referral_credits` (§3.5) en preservant **tous** les enregistrements et en fixant `commission_rate_pct = 10` sur les lignes legacy (taux historique unique).
4. Backfill, pilote par `scripts/migrate-d1.mjs` (lecture `rows(...)`, ecritures `runSql(...)`), avec IDs deterministes `rpart_lgc_<code>` / `rcode_lgc_<code>` :
   - Lire `SELECT id, name, referral_code, is_active FROM stores WHERE referral_code IS NOT NULL AND TRIM(referral_code) <> ''`.
   - Normaliser chaque valeur ; si le resultat est vide, invalide (`^[A-Z0-9]{4,16}$`) ou reserve, generer un code `REF`+6 safe et consigner l'anomalie dans le rapport **sans nom de boutique**.
   - Pour chaque code unique : un seul partenaire et un seul code crees, `origin='legacy'`, `commission_rate_pct=10`, `status = 'active' si is_active=1 sinon 'disabled'` (**QO-04** : cette decision n'est plus modifiee ensuite). En cas de valeurs dupliquees (CA-009-9), le porteuse retenue est celle dont `id` est lexicographiquement minimal ; les autres sont signalees comme anomalie sans perdre leurs filleuls.
   - `partner.name = stores.name` de la porteuse retenue ; `whatsapp/email/note = NULL` (**QO-08**).
   - Rattacher chaque filleul : toute boutique dont `referred_by_store_id` pointe vers une porteuse recoit `referred_by_code_id = rcode_lgc_<code>` + instantanes (`eligible=1`, `code_snapshot`, `partner_name_snapshot`, `granted_at = stores.created_at`, `used` calcule depuis l'historique existant : 1 si un credit ou un paiement `paid` existe deja pour cette boutique, sinon 0). Les porteuses qui sont elles-memes filleules sont traitees independamment.
   - Rattacher chaque credit existant dont `referrer_store_id` est une porteuse : `code_id`, `partner_id` renseignes, `amount` inchange, `commission_rate_pct=10`.
5. Emmettre un rapport de migration (retour console, aucune donnee personnelle) : `{ codesCreated, codesDisabledBySuspension, filleulsReattached, creditsReattached, anomalies[] }`. `anomalies[]` contient des identifiants techniques et motif, jamais de nom, telephone, email ou PIN.
6. Bascule applicative : apres 0005, aucun endpoint ne lit/ecrit les colonnes legacy ; elles restent en place et ignorees (**QO-07**).

Verifications post-0005 ( porte de validation `agent-database` ) : nombre de filleuls avant/apres egal, somme des credits due/paid avant/apres egale, aucun doublon de code, aucun credit orphelin, seconde execution sans changement.

### 4.2 `0006_drop_legacy_referral_columns.sql` — release suivante, **pas celle-ci**

Condition nécessaire (requete de garde) :

```sql
SELECT
  (SELECT COUNT(*) FROM stores WHERE referral_code IS NOT NULL) AS legacy_codes,
  (SELECT COUNT(*) FROM stores WHERE referred_by_store_id IS NOT NULL) AS legacy_parents,
  (SELECT COUNT(*) FROM referral_credits WHERE referrer_store_id IS NOT NULL) AS legacy_credit_refs;
```

Si les trois comptes valent 0 et qu'aucune reference applicative ne subsiste (`grep` de verification) : supprimer `idx_stores_referral_code`, `idx_stores_referred_by`, `idx_referral_credits_referrer`, puis les colonnes `stores.referral_code`, `stores.referred_by_store_id`, `referral_credits.referrer_store_id`. Sinon la migration 0006 est **bloquee** et le rapport liste les residues. `referral_credits.referred_store_id` est conserve (utile au detail des credits et a l'anti-doublon).

---

## 5. Contrats HTTP (resume — detail dans `referral-codes-contracts.md`)

| Methode | Route | Effet |
|---|---|---|
| `GET` | `/api/admin/referral-codes` | Liste filtrable/triable des codes + compteurs |
| `POST` | `/api/admin/referral-codes` | Cree partenaire + code (taux 10 par defaut) |
| `GET` | `/api/admin/referral-codes/:codeId` | Detail : partenaire, filleuls, credits, compteurs (source de la modale QO-09) |
| `PATCH` | `/api/admin/referral-codes/:codeId` | `setRate` / `setStatus` / `updatePartner` |
| `POST` | `/api/admin/referral-codes/:codeId/mark-paid` | Marque les credits `due` comme `paid` |
| `DELETE` | `/api/admin/referral-codes/:codeId` | Hard delete avec counter-op d'impact, sans champ de confirmation |
| `GET` | `/api/register?code=` | Pre-controle : `{valid,type,referrerName?}` (nom seul, QO-10) |
| `POST` | `/api/register` | Attribution durable + refus strict (QO-05) |

Auth : `guardAdmin(request, env)` sur toutes les routes admin (`401` « Accès administrateur non autorisé », `403` sur echec de verification de cle). Aucune route partenaire, aucun login partenaire.

---

## 6. Consequences

### Positives

- Un promoteur externe est gere sans boutique fictive ; identification et commission separées de l'identite commerçante.
- Taux configurable par code, non retroactif, explicable a posteriori via le taux fige sur chaque credit.
- Suppression reelle sans fantomes, tout en preservant le droit a la reduction des filleuls grace aux instantanes.
- Statut d'un code `legacy` decouple de la boutique d'origine : plus de surprise apres suspension.
- Migration en deux temps : la release courante ne supprime aucune colonne, donc pas de risque de casser les 95 tests existants a cause d'un schema partiel.
- Surface d'exposition reduite : plus de stats marchand, plus de coordonnees cote commerçant.

### Negatives / contraintes

- Instantanes sur `stores` = donnees redondantes ; ils doivent rester immuables apres attribution (regle a tester).
- Reconstruction de `referral_credits` dans 0005 : operation sensible, a executer avec sauvegarde/verification avant/apres.
- Deux sources temporaires pendant la transition (colonnes legacy + nouvelles) : risque de relecture accidentelle ; garde-fou = revue de code et grep.
- Le taux n'est pas modifiable retroactivement : un accord commercial ajuste doit etre pris avant le premier reglement payant.
- Le nom du partenaire backfillé est un nom de boutique ; un admin devra le corriger manuellement si le promoteur n'est pas la boutique (CA-019).

---

## 7. Alternatives écartees

| Alternative | Raison du rejet |
|---|---|
| Table generique `partners` (au lieu de `referral_partners`) | Nom trop large, collision probable avec de futurs partenaires non-parrainage ; `referral_partners` explicite et coherent avec `referral_codes`/`referral_credits`. |
| Taux stocke en ratio `0.1` ( heritage ) | Source de divergence avec le `0..50` annonce ; ambiguity sur l'arrondi. Entier pourcent + `CHECK` est non ambigu. |
| MAJ retroactive des credits lors d'un changement de taux | Refuse par QO-02 / US-REF-904 ; casserait l'explicabilite comptable. |
| `ON DELETE SET NULL` physique sur `stores.referred_by_code_id` | Support D1/SQLite incertain sur colonne ajoutee et perte de maitrise de l'ordre de suppression/audit ; batch explicite retenu. |
| Conserver le code supprime comme « archive » avec `deleted_at` | Contradit QO-03 / CA-005-5/6 ( suppression reelle, aucun archivage, aucune restauration ). |
| Garder `GET /api/merchant/referral` en lecture seule | Contradit QO-06 ; le promoteur n'a pas de compte et le commerçant n'est pas le beneficiaire de la commission. |
| Supprimer `stores.referral_code` des la release 0005 | Contradit QO-07 ; risque de casser les chemins encore en lecture (License Manager, register) avant leur retrait. |
| Ratisser les coordonnees depuis `stores.whatsapp_number` au backfill | Contradit QO-08 ; risque de publier un numero commercial dans un champ partenaire admin-only. |
| Demander a l'admin de saisir le code pour confirmer | Contradit QO-09 ; friction inutile, les compteurs suffisent. |
| Afficher le nom + coordonnees du promoteur au commerçant | Contradit QO-10 ; fuite de donnees et confusion sur qui est paye. |

---

## 8. Securite et confidentialite

- `guardAdmin` sur 100 % des routes `/api/admin/referral-codes` ; `verifySameOrigin` deja applique par `guardAdmin`. Aucune donnée de code renvoyee sur refus (CA-001-7, CA-003-7, EC-15).
- Allow-list de champs sur `GET /api/register?code=` : `valid`, `type`, `referrerName` uniquement. `whatsapp`, `email`, `note` restent admin-only (QO-10).
- Messages d'erreur indistinguables pour code inconnu / desactive / supprime (CA-007-3).
- Logs `scope: "admin-audit"` avec `resource: "referral_code"`, `codeId`, `action`, `before`, `after`, compteurs ; **jamais** de coordonnee, token, PIN ou cle admin (AGENT.md §7.5, CA-012-2). Aucun log d'action reussie pour une tentative non-admin refusee (CA-012-3).
- Generation de code via `crypto.getRandomValues` (jamais `Math.random`), conformement aux best practices Workers.
- IDs techniques deterministes au backfill uniquement ; ids applicatifs via `crypto.randomUUID()`.

---

## 9. Hand-off

| Agent | Attendu |
|---|---|
| `agent-database` | Ecrire `migrations/0005_partner_referral_codes.sql`, brancher l'entree dans `scripts/migrate-d1.mjs`, executer le backfill idempotent, produire le rapport, verifier avant/apres ; ne pas ecrire 0006 dans cette release. |
| `agent-backend-dev` | Nouveau Pages Function CRUD, reecriture de `creditReferralOnPayment`, retrait des actions couplees dans `admin/licenses.ts`, mise a jour de `register.ts` et `src/services/db.ts`. |
| `agent-frontend-dev` | Vue « Codes partenaires », retrait des actions/colones boutique et du panneau marchand, modale QO-09. |
| `agent-ux-ui-designer` | Maquettes/etats de la modale de suppression avec compteurs et du detail code. |
| `agent-test-engineer` | Matrice de tests de `referral-codes-contracts.md` (CRUD, attribution, taux, suppression, backfill, non-regression 95 tests). |
| `agent-security` | Contrôle admin, non-divulgation d'existence, allow-list des champs, absence de secret dans les logs. |
| `agent-code-reviewer` | Verifier l'absence de toute lecture des colonnes legacy hors backfill, l'immutabilite des snapshots et des credits. |
| `agent-devops` | Appliquer 0005 en local puis en remote uniquement apres validation utilisateur ; ne pas appliquer 0006 maintenant. |

---

## 10. Rapport

- **Demande** : arbitrer QO-01 a QO-10 et ecrire l'architecture des codes de parrainage autonomes, sans modifier le code applicatif.
- **Skills utilises** : `cloudflare` (choix D1/Pages Functions existants, adherence a la regle Wrangler du projet) et `workers-best-practices` (securite des handlers, `crypto.getRandomValues`, logs structures, pas de secret). `customize-opencode` **non mobilise** : la mission ne touche ni a la configuration OpenCode ni aux agents/skills. Skills manquants constates : modelisation C4, ADR dedie, analyse de trade-off formelle — contournement par ADR Markdown + diagramme Mermaid + tableau d'alternatives (§7), comme documente dans `.agents/inventory.md`.
- **MCPs/capacites utilises** : filesystem natif (`read`, `glob`, `grep`, `bash` mkdir, `write`) pour lire l'agent, le manifeste, l'inventaire, la user story, `AGENT.md`, `wrangler.toml`, `schema.sql`, `migrations/0004_referral_program.sql`, `scripts/migrate-d1.mjs`, `functions/api/register.ts`, `functions/api/admin/licenses.ts`, `functions/api/merchant/referral.ts`, `functions/_lib/referral.ts`, `src/utils/referral.ts`, `src/services/db.ts`, les vues React concernees et ecrire le livrable ; `bash` avec `git log`/`git status` en lecture seule. Aucun MCP n'est connecte (`enabled: false` dans `opencode.json`) : aucun MCP filesystem, fetch, sqlite, navigateur, github, design ou CI n'a ete utilise. `webfetch` disponible mais **non mobilise** (aucune documentation Cloudflare complementaire necessaire pour une decision de schema deja couverte par les skills et le code local). Capacites manquantes signalees : modelisation C4, generateur OpenAPI, outil de diff de schema automatique, navigateur MCP, base de donnees MCP, generateur de documentation — contournement par Markdown/Mermaid, CLI Wrangler D1 et revue manuelle.
- **Livrables** : `docs/architecture/ADR-0005-referral-codes.md` (nouveau) et `docs/architecture/referral-codes-contracts.md` (nouveau). Aucun code applicatif modifie ; aucun autre fichier modifie.
- **Decisions** : QO-01 a QO-10 arbitrees (§2) conformement aux directives de l'orchestrateur ; modele cible, sequence 0005 puis 0006, contrats et strategie de tests specifies.
- **Risques** : reconstruction de `referral_credits` en 0005 ; double ecriture pendant la transition ; instantanes a ne jamais ecraser ; garde-fou 0006 ; non-regression des 95 tests ; fuite de coordonnees si un futur endpoint reexpose le partenaire.
- **Prochain agent** : `agent-database` pour la migration 0005 et le backfill, puis `agent-backend-dev` et `agent-frontend-dev` sur la base des contrats, avec `agent-test-engineer` des la premiere PR.
