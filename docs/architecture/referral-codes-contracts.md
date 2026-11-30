# Contrats — Codes de parrainage autonomes (ADR-0005)

| Champ | Valeur |
|---|---|
| Identifiant document | `CONTRATS-REFERRAL-CODES` |
| Statut | Accepté avec `ADR-0005` |
| Date | 2026-11-30 |
| Auteur | `agent-architect` |
| Source | `docs/user-stories/US-REFERRAL-CODES.md`, `docs/architecture/ADR-0005-referral-codes.md` |
| Perimetre | Contrats HTTP, payloads, responses, erreurs, regles de calcul, migration, tests. Aucun code applicatif modifie. |

---

## 1. Conventions generales

- **Base** : `/api`. Routes admin montees dans `functions/api/admin/referral-codes/index.ts`, `functions/api/admin/referral-codes/[codeId].ts` et `functions/api/admin/referral-codes/[codeId]/mark-paid.ts` (Pages Functions existantes, D1 binding `DB`).
- **Content-Type** : `application/json` pour toutes les requêtes avec corps et toutes les réponses.
- **Auth admin** : `guardAdmin(request, env)` sur chaque route ; il applique deja `verifySameOrigin`. Refus : `401 { "error": "Accès administrateur non autorisé" }` (aucune session/cle), `403` si la cle est presentée mais invalide (meme famille de message, via `verifyAdminAccess`). **Aucun corps de donnees de code** sur refus (CA-001-7, CA-003-7, EC-15).
- **Succes** : `{ "success": true, ... }`. **Erreur** : `{ "error": "<message>", "field"? : "<champ>" }`.
- **Montants** : entiers FCFA, jamais de decimales, jamais de formatte. `0` par defaut (CA-003-3).
- **Taux** : entier `0..50` en pourcent, cle JSON `commissionRatePct`. Aucun ratio `0.1` dans l'API.
- **Dates** : ISO 8601 `YYYY-MM-DDTHH:mm:ss.sssZ` (`createdAt`, `updatedAt`, `grantedAt`).
- **Identifiants** : `rcode_<uuid8>`, `rpart_<uuid8>`, `refc_<uuid8>` ; backfill : `rcode_lgc_<CODE>`, `rpart_lgc_<CODE>`.
- **Normalisation code** : `String(v ?? '').trim().toUpperCase().replace(/\s+/g, '')`, puis regex `^[A-Z0-9]{4,16}$`.
- **Codes promos reserves** : `VIP237`, `PROMO10`, `EXPRESS`, `LANCEMENT`, `DOUALA`, `YAOUNDE` (intersection vide avec les codes de parrainage).

### Objets JSON

```ts
type Status = "active" | "disabled";
type Origin = "external" | "legacy";

interface CodeSummary {
  id: string;
  code: string;                  // normalise
  partnerName: string;           // nom seul, jamais de coordonnee
  commissionRatePct: number;     // 0..50
  status: Status;
  origin: Origin;
  referralsCount: number;        // toutes boutiques, actives ou suspendues
  creditsDue: number;            // somme FCFA des credits 'due'
  creditsPaid: number;           // somme FCFA des credits 'paid'
  createdAt: string;
  updatedAt: string;
}

interface PartnerAdmin {
  id: string;
  name: string;
  whatsapp: string | null;       // ADMIN ONLY
  email: string | null;          // ADMIN ONLY
  note: string | null;           // ADMIN ONLY, non journalise
}

interface FilleulItem {
  storeId: string;
  storeName: string;             // nom commercial public de la boutique
  createdAt: string;
}

interface CreditItem {
  id: string;
  referredStoreId: string | null;
  storeName: string | null;
  amount: number;
  commissionRatePct: number;     // taux FIGE (QO-02)
  status: "due" | "paid" | "cancelled";
  createdAt: string;
  note: string;                  // sans secret ni coordonnee
}

interface CodeDetail extends CodeSummary {
  partner: PartnerAdmin;         // coordonnees UNIQUEMENT ici, cote admin
  filleuls: FilleulItem[];
  credits: CreditItem[];
}
```

---

## 2. Routes admin

### 2.1 `GET /api/admin/referral-codes`

Liste des codes avec compteurs. Aucune coordonnee partenaire dans la liste.

**Query** (optionnels) :

| Parametre | Valeurs | Defaut |
|---|---|---|
| `status` | `all` \\| `active` \\| `disabled` | `all` |
| `sort` | `created_at` \\| `referrals` \\| `due` | `created_at` |
| `order` | `asc` \\| `desc` | `desc` |

Valeurs inconnues : ignorees (defaut applique), pas d'erreur. Tri `referrals`/`due` dans les deux sens (CA-003-4). Un code a compteurs nuls apparait quand meme (CA-003-6).

**200**

```json
{
  "success": true,
  "filters": { "status": "all", "sort": "created_at", "order": "desc" },
  "codes": [ /* CodeSummary[] */ ]
}
```

**Erreurs** : `401`/`403` admin ; `500 { "error": "Erreur serveur D1" }`.

### 2.2 `POST /api/admin/referral-codes`

Cree un partenaire et son code. L'origine est toujours `external`, le statut `active`.

**Request body**

```json
{
  "partnerName": "Association des vendeurs de Douala",
  "code": "REFAB12CD",
  "commissionRatePct": 10,
  "whatsapp": null,
  "email": null,
  "note": null
}
```

| Champ | Type | Regle |
|---|---|---|
| `partnerName` | string | Obligatoire ; `trim`, 1..80 ; vide ou espaces = `400` (CA-001-3) |
| `code` | string? | Facultatif ; normalize puis `^[A-Z0-9]{4,16}$` ; interdit si promo global (CA-001-6) ; doublon = `409` (CA-001-5). Absent : generation `REF`+6, 8 tentatives, echec explicite (CA-001-2) |
| `commissionRatePct` | number? | Facultatif ; entier `0..50` ; defaut `10` (QO-01) |
| `whatsapp`, `email`, `note` | string?\\|null | Facultatifs, `trim`, max 40/120/300 ; `null` par defaut ; admin-only (QO-10) |

**201**

```json
{
  "success": true,
  "code": { /* CodeDetail avec filleuls: [], credits: [], compteurs a 0 */ }
}
```

**Erreurs**

| Statut | Corps | Cas |
|---|---|---|
| 400 | `{ "error": "Le nom du promoteur est obligatoire", "field": "partnerName" }` | CA-001-3 |
| 400 | `{ "error": "Code invalide : 4 à 16 lettres majuscules ou chiffres", "field": "code" }` | CA-013-1 |
| 400 | `{ "error": "Ce code est réservé aux promotions globales", "field": "code" }` | CA-001-6, CA-013-2 |
| 400 | `{ "error": "Le taux de commission doit être un entier entre 0 et 50", "field": "commissionRatePct" }` | QO-01, CA-002-2 |
| 409 | `{ "error": "Ce code de parrainage existe déjà", "field": "code" }` | CA-001-5, EC-14 |
| 500 | `{ "error": "Impossible de générer un code parrain unique" }` | CA-001-2 apres 8 collisions |
| 401/403 | `{ "error": "Accès administrateur non autorisé" }` | CA-001-7 |

### 2.3 `GET /api/admin/referral-codes/:codeId`

Detail complet. **Cette meme reponse alimente la modale de confirmation** (QO-09, CA-005-2) : les compteurs du haut sont exactement `referralsCount`, `creditsDue`, `creditsPaid`, avec ventilation `credits` par `status`.

**200** : `{ "success": true, "code": CodeDetail }`.

**Erreurs** : `404 { "error": "Code de parrainage introuvable" }` ; `401`/`403` ; `500`.

### 2.4 `PATCH /api/admin/referral-codes/:codeId`

Action obligatoire. Les trois actions sont idempotentes (CA-004-3, CA-002-4, CA-011-4).

#### `setRate`

```json
{ "action": "setRate", "commissionRatePct": 12 }
```

- Entier `0..50`, `0` accepte (CA-002-3).
- **Non retroactif** : aucun `UPDATE referral_credits` (QO-02, CA-002-4/5). Les credits gardent leur `amount` et leur `commissionRatePct`.
- Autorise sur un code `disabled` ; le statut ne change pas (CA-002-6).
- **200** : `{ "success": true, "code": CodeDetail }`.
- **400** : `{ "error": "Le taux de commission doit être un entier entre 0 et 50", "field": "commissionRatePct" }`.

#### `setStatus`

```json
{ "action": "setStatus", "status": "disabled" }
```

- Valeurs `active`/`disabled`. Etat deja atteint = succes sans effet (CA-004-3).
- Desactiver : filleuls et credits conserves, code invalide immediatement a l'inscription (CA-004-1).
- Reactiver : taux et credits inchanges (CA-004-2). Code `legacy` : la suspension d'une boutique ne modifie jamais ce statut (QO-04).
- **200** : `{ "success": true, "code": CodeDetail }`. **400** : `{ "error": "Statut invalide", "field": "status" }`.

#### `updatePartner`

```json
{
  "action": "updatePartner",
  "partnerName": "Nouveau libellé",
  "whatsapp": null,
  "email": null,
  "note": null
}
```

- Champs tous facultatifs ; `partnerName` vide = `400` ; coordonnees nullables.
- Autorise sur un code `legacy` (CA-019) ; n'affecte ni attribution ni credits. Les **instantanes deja poses sur les boutiques ne sont pas reecrits** : le filleul continue de voir le nom historique (QO-03, CA-014-2).
- Les coordonnees ne sont **pas journalisees** (CA-014-3).
- **200** : `{ "success": true, "code": CodeDetail }`.

**Erreurs communes** : `400 { "error": "Action inconnue" }` ; `404 { "error": "Code de parrainage introuvable" }` ; `401`/`403` ; `500`.

### 2.5 `POST /api/admin/referral-codes/:codeId/mark-paid`

Marque les credits `due` du code comme `paid` (US-REF-011). Corps vide.

**200 avec credits dus**

```json
{ "success": true, "markedPaid": 3, "creditsPaid": 42000, "code": CodeDetail }
```

**200 sans credit du** (aucune mutation) (CA-011-2)

```json
{ "success": true, "markedPaid": 0, "message": "Aucune commission due pour ce code", "code": CodeDetail }
```

- Un credit deja `paid` n'est pas retraité (CA-011-4). Taux, attribution et statut du code inchanges (CA-011-3).
- **Erreurs** : `404`, `401`/`403`, `500`.

### 2.6 `DELETE /api/admin/referral-codes/:codeId`

**Suppression réelle** (QO-03). Aucun champ de confirmation dans le corps, aucune saisie de code (QO-09) : la confirmation est purement cote UI et consomme le `GET` detail.

**200**

```json
{
  "success": true,
  "deleted": {
    "codeId": "rcode_...",
    "code": "REFAB12CD",
    "filleuls": 7,
    "creditsDeleted": 4,
    "amountDeleted": 56000,
    "byStatus": { "due": 3, "paid": 1 },
    "partnerDeleted": true
  }
}
```

**Effets, dans un seul `db.batch`** (ordre important) :

1. `DELETE FROM referral_credits WHERE code_id = ?` (dus et payes confondus, CA-005-5 ; aucun archive).
2. `UPDATE stores SET referred_by_code_id = NULL, updated_at = CURRENT_TIMESTAMP WHERE referred_by_code_id = ?`.
   **Les instantanes ne sont pas touches** : `referral_discount_eligible`, `referral_discount_code_snapshot`, `referral_discount_partner_name_snapshot`, `referral_discount_granted_at`, `referral_discount_used` restent en place (QO-03, CA-005-7).
3. `DELETE FROM referral_codes WHERE id = ?`.
4. `DELETE FROM referral_partners WHERE id = ? AND NOT EXISTS (SELECT 1 FROM referral_codes WHERE partner_id = ?)` (aucun partenaire fantome ; partenaire conserve s'il a d'autres codes).

**Erreurs** : `404 { "error": "Code de parrainage introuvable" }` (cas normal de la seconde suppression concurrente, EC-13) ; `401`/`403` (CA-005-11) ; `500`. Aucune restauration, aucun `archiver` (CA-005-6).

**Audit** (avant/apres dans le meme log, sans secret ni coordonnee) :

```json
{
  "scope": "admin-audit", "resource": "referral_code", "action": "delete",
  "at": "...", "codeId": "rcode_...",
  "before": { "status": "active", "commissionRatePct": 12 },
  "after": { "deleted": true },
  "filleuls": 7, "amountDeleted": 56000
}
```

---

## 3. Contrat d'inscription modifie

### 3.1 `GET /api/register?code=<saisie>`

Pre-controle. **Toujours 200** ; allow-list stricte de champs (QO-10).

| Cas | Reponse |
|---|---|
| Code vide / mal forme | `{ "valid": false, "type": null }` |
| Promo global | `{ "valid": true, "type": "promo" }` |
| Code actif | `{ "valid": true, "type": "referral", "referrerName": "<nom du partenaire>" }` |
| Code inconnu / `disabled` / supprime / erreur DB | `{ "valid": false, "type": null }` |

Le nom est le seul champ partenaire expose ; **aucun** `whatsapp`, `email`, `note`, `partnerId`, `codeId`, `commissionRatePct` (QO-10, CA-006-3, CA-014-2). Cote front, l'indicateur « (1ère année) » n'apparait que si `valid === true` (CA-007-2) ; pour un referral valide, afficher `<referrerName> (1ère année)`.

### 3.2 `POST /api/register`

Le corps de requete reste identique (`promoCode` est le champ saisi, qu'il s'agisse d'une promo ou d'un code parrain). La logique de validation change :

```text
cleanPromo = normalizeReferralCode(body.promoCode)
si cleanPromo vide                 -> non parrainé
sinon si isPromoCode(cleanPromo)   -> promo, aucun partenaire, aucune commission
sinon :
  code = SELECT id, partner_id FROM referral_codes WHERE code = ? AND status = 'active'
  si code absent                   -> 400 { "error": "Code promo ou parrain invalide" }  // QO-05
  partenaire = SELECT name FROM referral_partners WHERE id = code.partner_id
  isReferral = true
```

La verification est **refaite cote serveur** a la soumission, meme si le GET pre-controle avait repondu `valid: true` (CA-006-4, EC-03). Message unique pour tous les cas invalides : aucune indication sur l'existence passeee du code (CA-007-3). Aucune boutique n'est creee en cas de refus.

**Insertion** : dans le `db.batch` existant, ajouter `referred_by_code_id`, `referral_discount_eligible = 1`, `referral_discount_code_snapshot`, `referral_discount_partner_name_snapshot`, `referral_discount_granted_at = created_at`, `referral_discount_used = 0`. Les anciennes colonnes `referred_by_store_id` / `referral_code` ne sont **plus ecrites** (QO-07).

**201 — changements de corps** :

```json
{
  "success": true,
  "referralApplied": true,
  "referredByCodeId": "rcode_...",
  "promoCode": "REFAB12CD",
  "promoApplied": true,
  "priceDue": 5000
}
```

`referredByStoreId` est **supprime** de la reponse ; `priceDue` et la reduction restent identiques (Pro 5000, Premium 14000, CA-006-2). `src/services/db.ts` : `registerStore()` met a jour son type de retour (`referredByCodeId?`), `validateDiscountCode()` garde la forme `{valid, type, referrerName?}` et `getMerchantReferralStats()` est retiree (QO-06).

---

## 4. Regles de commission (exactitude)

### 4.1 Calcul

```text
pct    = referral_codes.commission_rate_pct lu AU MOMENT de la creation du credit
montant = Math.round(amountPaid * pct / 100)      // entier FCFA
si pct === 0 ou amountPaid <= 0 -> aucun credit  // CA-002-3, CA-008-1, EC-05, EC-06
```

`amountPaid` est le montant reellement enregistre par l'action `renew` de `/api/admin/licenses`. Un changement de taux **posterieur** ne modifie ni `amount` ni `commissionRatePct` (QO-02). Un changement **anterieur** au premier reglement payant s'applique normalement (CA-008-2).

### 4.2 Creation du credit (dans `renew`, apres `recordPayment`)

```text
si store.referred_by_code_id = NULL -> aucun credit (CA-008-7, cas code supprime)
si EXISTS credit WHERE referred_store_id = store.id -> aucun credit (CA-008-3, EC-07)
code = SELECT commission_rate_pct, partner_id FROM referral_codes WHERE id = store.referred_by_code_id
si code absent -> aucun credit
montant = round(amountPaid * code.commission_rate_pct / 100)
si montant <= 0 -> aucun credit
INSERT referral_credits (id, code_id, partner_id, referred_store_id, payment_id,
                         amount, commission_rate_pct, status='due',
                         note='Commission <pct>% sur règlement de <store.name> (<amountPaid> FCFA) | <paymentMeta>')
```

- `referrer_store_id` est insere a `NULL` (colonne legacy rendue nullable en 0005) : un promoteur externe n'a pas de boutique.
- `payment_id` reste `NULL` comme dans l'existant (le lien comptable est `referred_store_id` + `note`).
- Aucun secret dans `note` ; aucun `whatsapp`/`email` partenaire (CA-008-5, CA-012-2).
- Si un credit est cree, la reponse `renew` contient `referralCreditId` et `referralCommission` (inchangé pour le front).

### 4.3 Reduction 1ere annee du filleul (independente du taux)

```text
hasFirstYearReferral = (store.referral_discount_eligible = 1)
                    AND (store.referral_discount_used = 0)
```

- Appliquee par `calculateRenewalExpectedAmount` sur les **12 premiers mois** seulement (CA-008-6) ; montants Pro/Premium inchanges.
- `referral_discount_used` passe a `1` des que la reduction est appliquee lors d'un renouvellement, **meme si aucun credit n'est genere** (taux 0 ou montant 0). Cela evite une reduction repeatable (CA-008-3, EC-05).
- Lecture admin du libelle : `Filleul de <store.referral_discount_partner_name_snapshot>` ; **aucun** `JOIN referral_codes` ni `JOIN stores ref` (QO-03, QO-04).
- Apres `DELETE` du code : `referred_by_code_id = NULL` mais `eligible`, `used` et les snapshots restent : le filleul garde son droit (CA-005-7). Il n'est pas reattribue a un autre promoteur.

---

## 5. Migration — contrat d'execution

### 5.1 Release courante : `0005_partner_referral_codes`

| Etape | Action | Garde d'idempotence |
|---|---|---|
| 1 | Creer `referral_partners`, `referral_codes` + indexes | `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS` |
| 2 | Ajouter 6 colonnes a `stores` | `pragma_table_info('stores')` avant chaque `ALTER TABLE` |
| 3 | Reconstruire `referral_credits` (legacy nullable + `code_id`, `partner_id`, `commission_rate_pct`) | Si les nouvelles colonnes existent deja, etape sautee ; sinon rename/copy/drop avec `INSERT SELECT` preservant toutes les lignes |
| 4 | Backfill depuis `stores.referral_code` / `referred_by_store_id` | IDs deterministes `*_lgc_<CODE>` + `INSERT OR IGNORE` + `UPDATE ... WHERE code_id IS NULL` |
| 5 | Rapport de migration | `{ codesCreated, codesDisabledBySuspension, filleulsReattached, creditsReattached, anomalies[] }`, sans donnee personnelle |
| 6 | Marquer `0005_partner_referral_codes` dans `schema_migrations` | `INSERT OR IGNORE` via `markApplied` |

**Regles de backfill** :

- `partner.name = stores.name` de la boutique porteuse ; `whatsapp/email/note = NULL` (QO-08).
- `commission_rate_pct = 10`, `origin = 'legacy'`, `status = 'active' si is_active=1 sinon 'disabled'` (QO-04, CA-009-2). Ce statut n'est plus recalcule ensuite (EC-10).
- Filleuls = boutiques dont `referred_by_store_id` pointe vers une porteuse ; compteurs avant/apres identiques (CA-009-3).
- Credits = lignes dont `referrer_store_id` pointe vers une porteuse ; `amount` inchange, sommes due/paid identiques (CA-009-4) ; `commission_rate_pct = 10`.
- Codes dupliques : un seul code, porteuse = `MIN(id)`, incident dans `anomalies[]`, aucun filleul perdu (CA-009-9, EC-17).
- Valeur legacy invalide/reservee : code de remplacement `REF`+6, mapping consigne dans `anomalies[]` sans nom ni coordonnee.
- Aucun code cree pour une boutique sans `referral_code`, aucun credit recrée (CA-009-6). Seconde execution : zero changement (CA-009-5, EC-16).
- Validation a l'inscription apres 0005 : depend uniquement de `referral_codes.status`, plus de `is_active` de boutique (CA-009-7).

### 5.2 Release suivante : `0006_drop_legacy_referral_columns`

Non ecrite, non appliquee dans cette release (QO-07). Garde :

```sql
SELECT
  (SELECT COUNT(*) FROM stores WHERE referral_code IS NOT NULL) AS legacy_codes,
  (SELECT COUNT(*) FROM stores WHERE referred_by_store_id IS NOT NULL) AS legacy_parents,
  (SELECT COUNT(*) FROM referral_credits WHERE referrer_store_id IS NOT NULL) AS legacy_credit_refs;
```

Si un compte > 0 : echec explicite et rapport des residues. Si tout vaut 0 et qu'un `grep` confirme l'absence de lecture applicative : `DROP INDEX` des trois indexes legacy puis suppression de `stores.referral_code`, `stores.referred_by_store_id`, `referral_credits.referrer_store_id`. `referral_credits.referred_store_id` est conserve. Rebuild de `stores` si la version D1 ne supporte pas `DROP COLUMN` (decision `agent-database`).

---

## 6. Retraits a effectuer (non-regression)

| Element | Emplacement actuel | Action |
|---|---|---|
| `GET /api/merchant/referral` | `functions/api/merchant/referral.ts` | Supprimer le fichier (QO-06) |
| `getMerchantReferralStats()` | `src/services/db.ts` L829-852 | Supprimer la methode |
| Panneau « Votre code parrain partenaire » | `src/views/MerchantDashboardView.tsx` L467-526, etat L62-98 | Supprimer bloc + etat + imports inutilises |
| `assignReferralCode`, `revokeReferralCode`, `markReferralCreditsPaid` | `functions/api/admin/licenses.ts` L580-610 | Retirer les actions (remplacees par le CRUD dédié) |
| Methodes associees | `src/services/db.ts` L748-810 | Supprimer |
| Actions menu boutique + badges code/credits | `src/views/LicenseManagerView.tsx` L461-510, L1056-1086, L1196-1237 | Retirer ; le nouveau detail « Codes partenaires » les remplace |
| `STORE_SELECT` : `referrals_count`, `referral_credits_due` | `functions/api/admin/licenses.ts` L90-94 | Retirer de la projection (CA-010-3) |
| `referred_by_name`, `referral_discount_available` | `functions/api/admin/licenses.ts` L95-101 | **Conserver** mais source = snapshots (`referral_discount_partner_name_snapshot`, `eligible AND NOT used`) |
| `REFERRAL_COMMISSION_RATE = 0.1` (x2) | `functions/_lib/referral.ts` L4, `src/utils/referral.ts` L4 | Remplacer par `referralCommission(amountPaid, ratePct)` ; garder les deux modules synchronises |
| `referredByStoreId` dans reponse register | `functions/api/register.ts` L383-384 | Remplacer par `referredByCodeId` |
| Ecriture des colonnes legacy dans register | `functions/api/register.ts` L219-247, L289-308 | Ne plus ecrire `referred_by_store_id` (QO-07) |

Aucune autre fonctionnalite du License Manager n'est modifiee ; les 95 tests existants doivent rester verts (CA-010-5).

---

## 7. Strategie de tests — hand-off `agent-test-engineer`

### 7.1 Niveaux

| Niveau | Outil | Cible |
|---|---|---|
| Unitaire | Vitest | `normalizeReferralCode`, `generateReferralCode`, validation taux/format/reservation, `referralCommission(amount, pct)`, `calculateRenewalExpectedAmount` |
| Integration Functions | Vitest + D1 local (`wrangler d1 execute --local` / Miniflare si disponible) | CRUD admin, register GET/POST, renew, mark-paid, delete transactionnel |
| Migration | Script de verification sur base locale avant/apres | Idempotence 0005, preservation des compteurs, rapport sans donnee personnelle |
| E2E navigateur | **Non disponible** : aucun MCP navigateur actif (`.agents/inventory.md`) | Contournement : tests de composants Vitest + verification HTTP via `curl` ; signaler la limite a l'orchestrateur |

### 7.2 Matrice minimum (CA/EC -> test)

| Groupe | Cas a couvrir | Assertion cle |
|---|---|---|
| Creation | CA-001-1..8, CA-013-1..4, EC-14, EC-15 | defaut 10/actif/externe ; normalisation ; 409 doublon ; 400 reserve ; generation 8 tentatives ; 401/403 sans donnees |
| Taux | CA-002-1..6, EC-05 | 0..50 entier ; 0 accepte sans credit ; changement non retroactif ; modif sur code desactive ; erreur 400 sans mutation |
| Liste/detail | CA-003-1..7, EC-08 | compteurs entiers, filtres/tri, code a zero visible, filleul suspendu toujours compte, 401/403 |
| Activation | CA-004-1..4, EC-10 | idempotence, conservation credits, invalidite immediate a l'inscription, audit sans secret |
| Suppression | CA-005-1..11, EC-11..13 | modale = detail (compteurs egaux) ; annulation sans mutation ; credits supprimes ; snapshots survival ; 0/0 autorise ; 404 concurrence ; audit |
| Attribution | CA-006-1..8, EC-01..04, EC-18 | minuscules/espaces ; promo prime ; revalidation serveur ; legacy = externe ; champ facultatif ; referrerName seul |
| Refus strict | CA-007-1..4, EC-03 | 400 unique, aucune boutique, pas d'indice d'existence, UI sans mention |
| Commission | CA-008-1..7, EC-05..07 | arrondi FCFA ; taux fige ; anti-doublon ; note sans secret ; pas de credit a l'inscription ; reduction 12 mois |
| Backfill | CA-009-1..9, EC-16..17 | 1 code/valeur, taux 10, statut selon is_active a T0, filleuls/credits preservés, 2e run sans changement, rapport propre |
| Retraits | CA-010-1..5 | plus d'actions boutique ni de stats marchand ; 95 tests verts ; `tsc --noEmit` ; `vite build` |
| Mark-paid | CA-011-1..4 | due -> paid ; message si rien ; pas de retraitement ; pas de changement de taux/statut |
| Audit | CA-012-1..3 | 5 actions journalisees ; aucun secret/coordonnee ; pas de log de succes pour refus non-admin |
| Confidentialite | QO-10, CA-014-2 | aucun `whatsapp`/`email`/`note` dans une response publique ou marchande |

### 7.3 Porte de validation

- `./node_modules/.bin/vitest run`, `./node_modules/.bin/tsc --noEmit`, `./node_modules/.bin/vite build` ; migration appliquee en `--local` puis verification du rapport ; `wrangler d1 execute ... --local` pour les requetes de garde.
- Blocant : echec de test, presence d'une coordonnee partenaire dans une response marchande, ecriture d'une colonne legacy hors backfill, credit modifie apres changement de taux, instantane ecrase apres suppression.

---

## 8. Rapport

- **Demande** : produire les contrats d'interface exacts (payloads, responses, erreurs), les regles d'attribution/commission, la sequence de migration et la strategie de tests pour les codes de parrainage autonomes, sans modifier le code applicatif.
- **Skills utilises** : `cloudflare` (perimetre Pages Functions + D1 existant, choix de ne pas introduire de nouveau produit) et `workers-best-practices` (handlers, `guardAdmin`, `crypto.getRandomValues`, logs structures, pas de secret). `customize-opencode` non mobilise (hors perimetre). Skills manquants : generateur OpenAPI, modelisation C4, outil de test de contrat — contournement par Markdown structure, tableaux de charge utile et matrice Vitest (§7), comme note dans `.agents/inventory.md`.
- **MCPs/capacites utilises** : filesystem natif (`read`, `glob`, `grep`, `write`) pour lire la user story, l'ADR, `AGENT.md`, `schema.sql`, la migration 0004, `scripts/migrate-d1.mjs`, `functions/api/register.ts`, `functions/api/admin/licenses.ts`, `functions/api/merchant/referral.ts`, `functions/_lib/referral.ts`, `src/utils/referral.ts`, `src/services/db.ts`, les vues React et `wrangler.toml` ; `bash` avec `git log`/`git status` en lecture. Aucun MCP connecte n'a ete utilise (tous `enabled: false` dans `opencode.json`) : pas de MCP HTTP, filesystem, sqlite, navigateur, github, design ni CI. `webfetch` et `websearch` etaient disponibles mais non necessaires. Capacites manquantes signalees : navigateur pour E2E, generateur de doc/OpenAPI, base de donnees MCP, CI MCP — contournements : tests Vitest + `curl`, Markdown, Wrangler D1 CLI, `gh` CLI.
- **Livrables** : `docs/architecture/ADR-0005-referral-codes.md` (cree precedemment) et `docs/architecture/referral-codes-contracts.md` (present). Aucun code applicatif modifie.
- **Decisions appliquees** : QO-01 a QO-10 traduites en champs, payloads, codes d'erreur, transactions et tests ; migration 0005 puis 0006 ; retrait du module marchand ; nom seul expose au commerçant.
- **Risques** : reconstruction de `referral_credits` ; concurrence sur `DELETE` (404 attendu) ; instantanes a ne pas reecrire sur `updatePartner` ; gardes 0006 ; absence de navigateur pour E2E.
- **Prochain agent** : `agent-database` pour ecrire et verifier la migration 0005, puis `agent-backend-dev` / `agent-frontend-dev` et `agent-test-engineer` sur ces contrats.
