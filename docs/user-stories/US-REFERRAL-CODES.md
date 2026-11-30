# US-REFERRAL-CODES — Codes de parrainage indépendants (promoteurs externes)

| Champ | Valeur |
|---|---|
| Identifiant document | `US-REFERRAL-CODES` |
| Statut | Proposition à valider par l'utilisateur (porte « Specs validees ») |
| Date | 2026-11-30 |
| Agent auteur | `agent-product-owner` |
| Prochaine porte | `agent-architect` (ADR `0005-referral-codes.md`) |
| Périmètre | Produit / fonctionnel uniquement — aucune décision d'implémentation, aucun code applicatif |

---

## 1. Contexte

### 1.1 État actuel (constaté dans le code, non supposé)

Le parrainage est aujourd'hui **une propriété de la boutique**, pas une ressource autonome :

- `stores.referral_code` (UNIQUE) porte le code ; `stores.referred_by_store_id` porte le parrain de l'inscrit (`schema.sql`, `migrations/0004_referral_program.sql`).
- L'admin attribue / retire un code **depuis la fiche d'une boutique** (`assignReferralCode`, `revokeReferralCode` dans `functions/api/admin/licenses.ts`), via le License Manager (`src/views/LicenseManagerView.tsx`).
- Le commerçant consulte ses propres statistiques de parrainage via `GET /api/merchant/referral`, calculées à partir de `store.referral_code`.
- Le taux de commission est **codé en dur à 10 %** dans deux modules dupliqués (`REFERRAL_COMMISSION_RATE = 0.1` dans `functions/_lib/referral.ts` et `src/utils/referral.ts`).
- `referral_credits` enregistre les commissions (`referrer_store_id`, `referred_store_id`, `amount`, `status` `due`/`paid`/`cancelled`) ; une seule commission par boutique filleule.
- À l'inscription, un code est valide si `stores.referral_code` correspond **et** que la boutique parrain est active (`is_active = 1`) ; sinon l'inscription est refusée avec `400`.
- La réduction « parrain 1ère année » du filleul (3 000 FCFA sur Pro, 6 000 FCFA sur Premium) est appliquée au renouvellement, sur les 12 premiers mois seulement.

### 1.2 Problème

Ce couplage empêche de rémunérer des **promoteurs externes** qui ne sont pas commerçants sur la plateforme. Il oblige à créer une boutique fictive pour lui donner un code, mélange « identité commerçant » et « identité partenaire », fige le taux à 10 %, et rend la suppression de code impossible sans manipuler une boutique.

### 1.3 Objectif

Remplacer ce couplage par une **ressource autonome « Code de parrainage »**, créée et gérée par l'admin au bénéfice d'un promoteur externe, avec taux de commission configurable par code, désactivation, suppression réelle avec aperçu d'impact, et reprise (backfill) des codes existants.

### 1.4 Décisions déjà validées (non renégociables dans ce document)

1. Les partenaires sont **gérés uniquement par l'admin** ; **aucun portail ni login partenaire** dans cette itération.
2. Le taux de commission est **configurable par code**, valeur par défaut **10 %**, modifiable par l'admin.
3. La suppression d'un code est une **suppression réelle (hard delete)**, sans archivage, précédée d'une **confirmation admin affichant le nombre de boutiques filleules et le montant des crédits qui seront supprimés**.
4. Les codes existants sont **repris (backfill)** depuis `stores.referral_code` ; les codes liés à une **boutique suspendue deviennent désactivés**.

### 1.5 Clarification sémantique importante

> Le **taux configurable est la commission versée au promoteur**. Il ne modifie **pas** la réduction accordée au commerçant filleul, qui reste la réduction « 1ère année » actuelle (3 000 FCFA Pro / 6 000 FCFA Premium, 12 premiers mois). Toute AC qui parle de « taux » parle de la commission du promoteur.

---

## 2. Personas

| Persona | Rôle dans le flux | Ce qu'il fait | Ce qu'il ne fait pas |
|---|---|---|---|
| **Admin VitrineExpress** (`Admin`) | Propriétaire de la ressource « Code de parrainage » | Crée, nomme, configure le taux, active/désactive, consulte les compteurs, supprime avec confirmation, marque les commissions versées | N'a pas à créer de boutique fictive ; ne saisit pas de secret de partenaire |
| **Commerçant à l'inscription** (`Marchand`) | Utilisateur final du code | Saisit facultativement un code dans « Code promo ou parrain » ; obtient la réduction 1ère année si le code est valide | Ne voit pas le taux du promoteur ; ne gère pas le code ; n'a pas de droits admin |
| **Promoteur externe / partenaire** (`Promoteur`) | Bénéficiaire de la commission | Diffuse son code hors ligne (WhatsApp, bouche-à-oreille, réseau) et amène des commerçants | **Aucun compte, aucun login, aucun portail** dans cette itération ; est rémunéré hors application sur décision de l'admin |

---

## 3. Modèle fonctionnel cible (vue produit, sans implémentation)

Une ressource **« Code de parrainage »** possède au minimum les propriétés fonctionnelles suivantes :

| Propriété | Règle fonctionnelle |
|---|---|
| `code` | Unique (insensible à la casse), normalisé (majuscules, sans espaces), format proposé `^[A-Z0-9]{4,16}$`, généré par défaut avec le préfixe `REF` + 6 caractères non ambigus ; ne peut pas être un code promo global réservé (`VIP237`, `PROMO10`, `EXPRESS`, `LANCEMENT`, `DOUALA`, `YAOUNDE`) |
| `promoteur` | Nom / libellé du partenaire, obligatoire, lisible par l'admin ; coordonnées facultatives |
| `taux` | Commission en pourcentage, **10 % par défaut**, modifiable ; borne proposée `0–50 %` (cf. QO-01) |
| `statut` | `actif` ou `désactivé` ; un code désactivé n'est plus accepté à l'inscription |
| `origine` | `externe` (créé par l'admin) ou `legacy` (issu du backfill) ; information d'origine, pas une propriété de boutique |
| `compteurs` | Nombre de boutiques filleules, montant des crédits dus, montant des crédits versés |
| `horodatage` | Date de création et de dernière modification |

**Attribution** : à l'inscription, la boutique mémorise **le code utilisé** (et non l'identifiant d'une boutique parrain). Les crédits ultérieurs sont rattachés au code.

---

## 4. Priorisation MoSCoW

| Priorité | IDs | Justification |
|---|---|---|
| **Must** | US-REF-001, 002, 003, 004, 005, 006, 007, 008, 009, 010 | Nécessaires à la raison d'être de la feature : créer/gérer un code autonome, l'utiliser à l'inscription, créditer la commission au bon taux, supprimer proprement, reprendre l'existant et retirer le couplage aux boutiques. Sans eux, la refonte n'est pas livrable. |
| **Should** | US-REF-011, 012, 013 | Parité fonctionnelle et sécurité : marquage des commissions versées (existant), traçabilité admin exigée par `AGENT.md` §7.5, règles de format/unicité empêchant les collisions avec les promos globales. Importants mais non bloquants pour une première mise à disposition si décalés. |
| **Could** | US-REF-014, 015 | Confort (coordonnées du promoteur) et garde-fous optionnels (quota/expiration). Reportables sans perte de cohérence. |
| **Won't (cette itération)** | US-REF-901 … 904 | Portail partenaire, paiement automatisé, multi-niveaux, rétroactivité du taux : explicitement exclus ou renvoyés à une itération suivante. |

---

## 5. User stories et critères d'acceptation

Notation : `CA-xxx-n` = critère testable de la story `US-REF-xxx`. « Étant donné / Quand / Alors » est utilisé lorsque le comportement est ambigu sinon.

### Must

#### US-REF-001 — Créer un code de parrainage pour un promoteur externe
**En tant qu'** admin, **je veux** créer un code de parrainage adossé à un promoteur externe, **afin de** lui fournir un code diffusable sans créer de boutique.

- **CA-001-1** Étant donné un admin authentifié, quand il crée un code avec un nom de promoteur et sans taux explicite, alors le code est créé avec un taux de **10 %**, un statut **actif** et une origine `externe`.
- **CA-001-2** Si aucun `code` n'est fourni, alors un code unique est généré automatiquement au format `REF` + 6 caractères ; la génération retente jusqu'à 8 fois en cas de collision et échoue avec un message explicite si aucune valeur unique n'est trouvée.
- **CA-001-3** Le nom du promoteur est obligatoire : une valeur vide ou uniquement composée d'espaces est refusée (`400`) et aucun code n'est créé.
- **CA-001-4** Le code est normalisé avant stockage et comparaison : passage en majuscules, suppression des espaces. `ref ab1` et `REFAB1` désignent le même code.
- **CA-001-5** Un code déjà existant (comparaison insensible à la casse) est refusé avec `409` ; l'existant n'est pas modifié.
- **CA-001-6** Un code appartenant à la liste des promos globales est refusé avec `400` et le message indique qu'il est réservé aux promotions globales.
- **CA-001-7** La création par un utilisateur non admin est refusée (`401` si non authentifié, `403` si authentifié mais non admin) et ne révèle aucune donnée de code.
- **CA-001-8** La réponse de création contient l'identifiant stable du code, sa valeur normalisée, son taux, son statut et le nom du promoteur.

#### US-REF-002 — Configurer le taux de commission par code
**En tant qu'** admin, **je veux** modifier le taux de commission d'un code, **afin d'** ajuster la rémunération d'un promoteur selon l'accord commercial.

- **CA-002-1** Étant donné un code existant, quand l'admin fixe un taux dans la borne proposée `0–50` (nombre entier), alors le nouveau taux est enregistré et visible dans le détail du code.
- **CA-002-2** Un taux négatif, supérieur à 50, non numérique ou vide est refusé (`400`) ; le taux précédent reste inchangé.
- **CA-002-3** Un taux de `0` est accepté : aucun crédit n'est généré pour les règlements ultérieurs (voir CA-008-1), sans erreur.
- **CA-002-4** Le changement de taux **n'est pas rétroactif** : les crédits déjà créés (dus ou versés) conservent le taux et le montant enregistrés au moment de leur création (cf. QO-02).
- **CA-002-5** Chaque crédit enregistre le taux appliqué au moment de sa création, afin que le montant soit explicable a posteriori.
- **CA-002-6** Modifier le taux d'un code désactivé est autorisé ; le code reste désactivé.

#### US-REF-003 — Consulter la liste et le détail des codes
**En tant qu'** admin, **je veux** voir tous les codes et leurs compteurs, **afin de** suivre l'activité des promoteurs.

- **CA-003-1** La liste affiche, pour chaque code : valeur, nom du promoteur, taux, statut, origine (`externe`/`legacy`), nombre de boutiques filleules, montant des crédits dus, montant des crédits versés.
- **CA-003-2** Le nombre de filleuls est le nombre de boutiques dont l'attribution pointe vers ce code, quel que soit leur statut actif/suspendu.
- **CA-003-3** Les montants dus et versés sont des sommes en FCFA, exprimées en entiers, avec `0` par défaut lorsqu'il n'existe aucun crédit.
- **CA-003-4** La liste est filtrable par statut (`tous` / `actifs` / `désactivés`) et triable par nombre de filleuls et par montant dû, dans les deux sens.
- **CA-003-5** Le détail d'un code affiche la liste des boutiques filleules (nom + date d'inscription) et la liste des crédits (montant, statut, date, taux appliqué).
- **CA-003-6** Un code dont les compteurs valent zéro apparaît quand même dans la liste (pas de masquage silencieux).
- **CA-003-7** L'accès est réservé à l'admin ; un appel non autorisé retourne `401`/`403` sans corps de données.

#### US-REF-004 — Activer / désactiver un code sans le supprimer
**En tant qu'** admin, **je veux** désactiver puis réactiver un code, **afin de** stopper temporairement son utilisation sans perdre l'historique.

- **CA-004-1** Étant donné un code actif, quand l'admin le désactive, alors son statut passe à `désactivé`, les filleuls et crédits existants sont conservés, et le code est immédiatement invalide à l'inscription (CA-007-1).
- **CA-004-2** Un code désactivé peut être réactivé ; la réactivation ne modifie ni le taux ni les crédits.
- **CA-004-3** Désactiver ou réactiver un code déjà dans l'état visé est une opération sans effet (idempotente) qui retourne un succès.
- **CA-004-4** L'action est tracée dans le journal d'audit admin (US-REF-012) avec l'identifiant du code et l'ancien/nouveau statut.

#### US-REF-005 — Supprimer définitivement un code avec confirmation d'impact
**En tant qu'** admin, **je veux** supprimer réellement un code après avoir vu son impact, **afin de** retirer un partenaire sans laisser de données fantômes.

- **CA-005-1** Étant donné un code, quand l'admin clique sur « Supprimer », alors une confirmation s'affiche **avant toute mutation** et indique :
  - le nombre exact de boutiques filleules rattachées au code ;
  - le **montant total des crédits qui seront supprimés**, avec ventilation par statut `due` / `paid` ;
  - la mention explicite que l'action est définitive et irréversible (aucun archivage).
- **CA-005-2** Les compteurs affichés dans la confirmation sont calculés sur l'état **au moment de l'ouverture** de la confirmation et sont identiques à ceux du détail (CA-003-1).
- **CA-005-3** Tant que l'admin n'a pas confirmé, aucune donnée n'est modifiée : annuler ne change ni le code, ni les filleuls, ni les crédits.
- **CA-005-4** Après confirmation, le code n'existe plus : il n'apparaît plus dans la liste, ne peut plus être consulté, et n'est plus accepté à l'inscription.
- **CA-005-5** Après confirmation, **tous les crédits rattachés au code sont supprimés définitivement** (dus et versés confondus) ; aucun enregistrement archivé ne subsiste.
- **CA-005-6** Le taux et les compteurs d'un code supprimé ne peuvent pas être récupérés ; l'UI n'offre ni « restaurer » ni « archiver ».
- **CA-005-7** Le comportement à l'égard des boutiques filleules (conservation ou perte de l'éligibilité à la réduction 1ère année) suit la décision retenue en **QO-03** ; tant que la question est ouverte, l'implémentation doit conserver l'éligibilité déjà acquise et ne pas réattribuer le code à un autre promoteur.
- **CA-005-8** Supprimer un code ayant 0 filleul et 0 crédit est autorisé ; la confirmation affiche `0` et `0 FCFA`.
- **CA-005-9** Supprimer un code désactivé est autorisé ; le statut `désactivé` ne bloque pas la suppression.
- **CA-005-10** Une suppression réussie est tracée dans le journal d'audit avec l'identifiant du code, le nombre de filleuls et le montant total supprimé (sans secret).
- **CA-005-11** Une tentative de suppression par un non-admin est refusée (`401`/`403`) et ne déclenche aucune suppression.

#### US-REF-006 — Attribution du code à l'inscription du commerçant
**En tant qu'** commerçant, **je veux** saisir un code de parrainage à l'inscription, **afin de** bénéficier de la réduction sur ma première année.

- **CA-006-1** Étant donné un code **actif**, quand le commerçant le saisit (majuscules, minuscules ou espaces indifférents) et soumet l'inscription, alors la boutique créée est rattachée à ce code.
- **CA-006-2** La réduction « 1ère année » reste inchangée : Pro passe de 8 000 à 5 000 FCFA, Premium de 20 000 à 14 000 FCFA ; le taux de commission du promoteur n'influe pas sur ce prix.
- **CA-006-3** Le contrôle préalable (validation du code saisi) retourne `valid: true`, `type: "referral"` et le nom du **promoteur** associé au code ; pour un code inexistant ou désactivé, il retourne `valid: false`.
- **CA-006-4** Lors de la soumission, le code est **revérifié côté serveur** : un code désactivé entre le contrôle préalable et la soumission est refusé (CA-007-1).
- **CA-006-5** Un code promo global (`VIP237`, `PROMO10`, …) est traité comme une promo (`type: "promo"`), **n'attribue aucun promoteur** et ne génère aucune commission.
- **CA-006-6** Un promoteur `legacy` issu du backfill se comporte exactement comme un promoteur `externe` : mêmes contrôles, mêmes réductions, même crédit.
- **CA-006-7** L'attribution est enregistrée de façon durable sur la boutique et consultable par l'admin dans le détail du code (CA-003-5).
- **CA-006-8** Champ facultatif : l'inscription sans code reste possible et crée une boutique non parrainée, sans commission.

#### US-REF-007 — Refus d'un code invalide à l'inscription
**En tant qu'** commerçant, **je veux** être informé qu'un code saisi n'est pas utilisable, **afin de** ne pas croire à tort que la réduction sera appliquée.

- **CA-007-1** Un code inconnu, désactivé, supprimé ou mal formé est refusé à la soumission avec le message « Code promo ou parrain invalide » (`400`) ; aucune boutique n'est créée.
- **CA-007-2** Le contrôle préalable d'un tel code retourne `valid: false` et l'UI n'affiche pas de mention « (1ère année) » ni de nom de promoteur.
- **CA-007-3** Le refus est identique que le code existe mais soit désactivé ou qu'il n'existe pas ; aucun indice sur l'existence passée du code n'est divulgué au commerçant.
- **CA-007-4** Ce comportement de refus strict est conservé par rapport à l'existant, sauf décision contraire en **QO-05**.

#### US-REF-008 — Crédit de commission au taux du code
**En tant qu'** admin, **je veux** que la commission soit calculée avec le taux du code utilisé, **afin de** rémunérer correctement chaque promoteur.

- **CA-008-1** Étant donné une boutique parrainée par un code, quand son premier règlement **payant** est enregistré, alors un crédit est créé pour le promoteur avec `montant = arrondi(montant_payé × taux_du_code / 100)` ; si le taux vaut 0 ou le montant payé vaut 0, aucun crédit n'est créé.
- **CA-008-2** Le taux appliqué est celui **en vigueur sur le code au moment de la création du crédit**. Un changement de taux postérieur ne modifie pas ce crédit déjà créé (CA-002-4) ; si le taux a changé avant le premier règlement payant, le nouveau taux s'applique (cf. QO-02).
- **CA-008-3** Un seul crédit est créé par boutique filleule, même si plusieurs règlements payants sont enregistrés ensuite (anti-doublon).
- **CA-008-4** Le crédit est rattaché au code, à la boutique filleule, au montant payé, au taux appliqué et à la date de création ; son statut initial est `due`.
- **CA-008-5** Le montant inscrit dans la note du crédit mentionne le **taux appliqué** (ex. « Commission 12% sur règlement de … ») et aucun secret (token, PIN, clé admin).
- **CA-008-6** La réduction 1ère année du filleul s'applique comme aujourd'hui (12 premiers mois), indépendamment du taux du promoteur.
- **CA-008-7** Le crédit n'est pas créé à l'inscription : la boutique démarre en formule Découverte, sans paiement effectif.

#### US-REF-009 — Backfill des codes existants et désactivation des boutiques suspendues
**En tant qu'** admin, **je veux** que les codes parrain déjà attribués à des boutiques deviennent des codes autonomes, **afin de** ne pas perdre l'historique lors de la refonte.

- **CA-009-1** Pour chaque valeur non nulle de `stores.referral_code`, il existe **exactement un** code autonome après migration, avec la même valeur normalisée, une origine `legacy`, un taux de **10 %** et le nom du promoteur repris du nom de la boutique porteuse au moment de la migration.
- **CA-009-2** Si la boutique porteuse est **suspendue** (`is_active = 0`), le code issu du backfill est créé avec le statut **`désactivé`** ; sinon il est créé `actif`.
- **CA-009-3** Toute boutique dont `referred_by_store_id` pointait vers une boutique porteuse d'un code est rattachée au code issu du backfill ; le nombre de filleuls affiché après migration est identique au nombre affiché avant migration.
- **CA-009-4** Tout crédit existant dont `referrer_store_id` pointait vers une boutique porteuse d'un code est rattaché au code issu du backfill ; la somme des montants dus/versés est identique avant et après migration.
- **CA-009-5** Le backfill est **idempotent** : une deuxième exécution ne crée ni doublon de code, ni doublon de rattachement, ni doublon de crédit.
- **CA-009-6** Aucun code n'est créé pour une boutique sans `referral_code`, et aucune commission n'est recréée pour un crédit déjà présent.
- **CA-009-7** Après migration, la validation à l'inscription ne dépend plus du statut d'une boutique porteuse : elle dépend uniquement du **statut du code** (CA-006-1 / CA-007-1). Un code `legacy` issu d'une boutique active reste donc valide même si cette boutique est suspendue plus tard — sauf décision contraire en **QO-04**.
- **CA-009-8** Un rapport de migration indique le nombre de codes créés, le nombre de codes désactivés pour suspension, le nombre de filleuls réattachés et le nombre de crédits réattachés ; ce rapport ne contient aucune donnée personnelle.
- **CA-009-9** Si deux boutiques partagent la même valeur de `referral_code` (cas anormal), un seul code est créé et l'incident est signalé dans le rapport sans perdre les filleuls des deux boutiques.

#### US-REF-010 — Retirer les actions de parrainage couplées aux boutiques
**En tant qu'** admin, **je veux** gérer les codes depuis une vue dédiée et ne plus voir d'actions de code dans la fiche d'une boutique, **afin de** refléter l'indépendance de la ressource.

- **CA-010-1** La vue « Codes partenaires » permet d'exécuter US-REF-001 à US-REF-005 sans ouvrir la fiche d'une boutique.
- **CA-010-2** Les actions « Attribuer un code parrain », « Retirer le code parrain » et « Copier le code parrain » **disparaissent** de la fiche boutique du License Manager.
- **CA-010-3** Les colonnes / indicateurs de la fiche boutique liés au code (`referral_code`, `referrals_count`, `referral_credits_due`) ne sont plus affichés comme propriétés de la boutique ; ils sont consultables dans la vue « Codes partenaires ».
- **CA-010-4** Le module de statistiques de parrainage côté marchand (`GET /api/merchant/referral`) n'est plus la source de vérité d'un code ; son sort (retrait ou maintien en lecture seule) est tranché en **QO-06**.
- **CA-010-5** Aucune autre fonctionnalité du License Manager (statut, renouvellement, quota, reset PIN, notifications) n'est modifiée par cette refonte ; les 95 tests existants restent verts.

### Should

#### US-REF-011 — Marquer les commissions comme versées
**En tant qu'** admin, **je veux** marquer les commissions dues comme versées, **afin de** tenir la comptabilité des promoteurs.

- **CA-011-1** Étant donné un code avec des crédits au statut `due`, quand l'admin marque les commissions comme versées, alors tous ces crédits passent au statut `paid` et le montant « versé » du code est mis à jour.
- **CA-011-2** Si aucun crédit n'est dû, l'action retourne un message explicite « Aucune commission due pour ce code » et ne modifie rien.
- **CA-011-3** L'action ne modifie pas le taux du code, ni l'attribution des filleuls, ni le statut `actif`/`désactivé` du code.
- **CA-011-4** Un crédit déjà `paid` n'est pas re-traité (idempotence).

#### US-REF-012 — Traçabilité des actions admin
**En tant qu'** admin, **je veux** que chaque action sensible sur un code soit journalisée, **afin de** pouvoir expliquer a posteriori qui a changé quoi.

- **CA-012-1** Création, changement de taux, activation/désactivation, suppression et marquage « versé » émettent un log d'audit `scope: "admin-audit"` avec : identifiant du code, action, valeurs avant/après, date.
- **CA-012-2** Aucun log ne contient de token de session, de PIN, de clé d'administration ni de secret (conformité `AGENT.md` §7.5).
- **CA-012-3** Un journal d'audit n'est pas émis pour une tentative refusée (non-admin) autre que le refus lui-même, afin de ne pas révéler l'existence d'un code.

#### US-REF-013 — Règles de format, unicité et réservation
**En tant qu'** admin, **je veux** que les codes suivent des règles simples, **afin d'** éviter les collisions et les confusions avec les promos.

- **CA-013-1** Un code ne peut contenir que des lettres majuscules et des chiffres après normalisation, sur 4 à 16 caractères ; tout autre caractère est refusé (`400`).
- **CA-013-2** Les codes promos globaux sont réservés et ne peuvent pas être créés comme codes de parrainage (CA-001-6).
- **CA-013-3** Deux codes ne peuvent pas partager la même valeur normalisée, y compris après backfill (CA-009-9).
- **CA-013-4** Le préfixe `REF` est recommandé mais pas obligatoire pour un code saisi manuellement par l'admin.

### Could

#### US-REF-014 — Coordonnées et note interne sur le code
**En tant qu'** admin, **je veux** associer des coordonnées et une note au promoteur, **afin de** pouvoir le contacter hors ligne.

- **CA-014-1** Les champs « WhatsApp », « Email » et « Note interne » sont facultatifs et acceptés à la création comme en modification.
- **CA-014-2** Ces champs ne sont jamais affichés au commerçant à l'inscription ; seul le **nom du promoteur** peut l'être (CA-006-3).
- **CA-014-3** Ces informations ne sont pas journalisées dans l'audit (CA-012-2).

#### US-REF-015 — Limite d'utilisation et date d'expiration
**En tant qu'** admin, **je veux** limiter l'usage d'un code dans le temps ou en nombre, **afin de** cadrer une campagne ponctuelle.

- **CA-015-1** Un nombre maximum de filleuls et/ou une date d'expiration peuvent être définis sur un code ; ils sont facultatifs.
- **CA-015-2** Un code expiré ou ayant atteint sa limite est traité comme invalide à l'inscription (CA-007-1), tout en restant consultable avec ses compteurs.
- **CA-015-3** Les filleuls et crédits déjà enregistrés ne sont pas affectés par l'expiration ou la limite.

### Won't — explicitement hors de cette itération

| ID | Story exclue | Raison |
|---|---|---|
| **US-REF-901** | Portail / login partenaire avec tableau de bord self-service | Décision validée n°1 : admin-only, aucun login partenaire |
| **US-REF-902** | Versement automatisé des commissions (Mobile Money / virement) | Paiement réalisé hors application ; seul le marquage manuel est conservé (US-REF-011) |
| **US-REF-903** | Parrainage multi-niveaux (filleul devient parrain) | Hors objectif ; complexifie l'attribution et le calcul |
| **US-REF-904** | Application rétroactive d'un changement de taux aux crédits déjà créés | Décision proposée CA-002-4 ; reporté tant que QO-02 n'est pas tranchée autrement |

---

## 6. Cas limites (edge cases) — catalogue testable

| ID | Cas | Résultat attendu |
|---|---|---|
| EC-01 | Code saisi en minuscules avec espaces | Normalisé ; attribué comme le code majuscule (CA-001-4, CA-006-1) |
| EC-02 | Code promo global saisi à la place d'un code parrain | Promo appliquée, aucun promoteur attribué, aucune commission (CA-006-5) |
| EC-03 | Code désactivé entre le contrôle préalable et la soumission | Inscription refusée `400`, aucune boutique créée (CA-006-4) |
| EC-04 | Deux inscriptions simultanées avec le même code | Les deux boutiques sont attribuées ; aucune limite par défaut (sauf US-REF-015 activée) |
| EC-05 | Taux fixé à 0 | Aucun crédit créé, sans erreur (CA-002-3, CA-008-1) |
| EC-06 | Montant payé à 0 ou négatif | Aucun crédit créé (CA-008-1) |
| EC-07 | Deuxième règlement payant d'un même filleul | Aucun second crédit (CA-008-3) |
| EC-08 | Boutique filleule suspendue après attribution | Code inchangé ; le filleul compte toujours dans les compteurs (CA-003-2) |
| EC-09 | Code issu du backfill dont la boutique porteuse est suspendue | Code créé `désactivé` (CA-009-2) |
| EC-10 | Boutique porteuse réactivée après migration | Le code reste `désactivé` tant qu'un admin ne le réactive pas (CA-004-2) |
| EC-11 | Code supprimé avec 0 filleul / 0 crédit | Confirmation affiche `0` / `0 FCFA`, suppression autorisée (CA-005-8) |
| EC-12 | Confirmation ouverte puis annulée | Aucune mutation (CA-005-3) |
| EC-13 | Deux admins suppriment le même code en même temps | Une seule suppression réussit ; la seconde reçoit une réponse « introuvable » sans erreur serveur |
| EC-14 | Création d'un code identique à un code existant | `409`, aucune mutation (CA-001-5) |
| EC-15 | Tentative d'accès admin par un commerçant connecté | `403`, aucune donnée de code renvoyée (CA-001-7, CA-003-7) |
| EC-16 | Backfill exécuté deux fois | Aucun doublon (CA-009-5) |
| EC-17 | Valeur de `referral_code` dupliquée dans `stores` (anomalie) | Un seul code créé, rapport d'anomalie, filleuls conservés (CA-009-9) |
| EC-18 | Promotion globale et code parrain saisis ensemble | La promo globale prime ; aucun promoteur attribué (CA-006-5) |
| EC-19 | Modification du nom du promoteur après backfill | Autorisée ; n'affecte ni l'attribution ni les crédits |
| EC-20 | Code avec expiration atteinte mais filleuls déjà attribués | Code invalide pour les nouveaux inscrits, compteurs inchangés (CA-015-2, CA-015-3) |

---

## 7. Questions ouvertes (à trancher avant / pendant l'ADR)

| ID | Question | Recommandation product-owner | Propriétaire de la décision |
|---|---|---|---|
| **QO-01** | Borne du taux : `0–50 %` entiers, ou autoriser `100 %` et/ou les décimales ? | `0–50 %`, entiers ; arrondi FCFA au franc le plus proche | Utilisateur + architecte |
| **QO-02** | Un changement de taux doit-il impacter les crédits déjà créés (`due` ou `paid`) ? | **Non** : seuls les crédits créés postérieurement au changement utilisent le nouveau taux ; le taux appliqué est figé sur chaque crédit (CA-002-4, CA-002-5, CA-008-2) | Utilisateur + architecte |
| **QO-03** | Après une suppression réelle, que deviennent les filleuls (éligibilité à la réduction 1ère année) ? | Conserver l'éligibilité déjà acquise par un instantané, sans réattribuer le code (CA-005-7) | Utilisateur + architecte + database |
| **QO-04** | Faut-il désactiver automatiquement un code `legacy` si sa boutique d'origine est suspendue **après** le backfill ? | **Non** : le code est indépendant ; le statut redevient une décision admin (CA-009-7, EC-10) | Utilisateur |
| **QO-05** | Refus strict (`400`) ou simple ignore d'un code invalide à l'inscription ? | Conserver le refus strict (CA-007-4) | Utilisateur |
| **QO-06** | Que faire du module de stats côté marchand (`/api/merchant/referral`) ? | Retrait de l'affichage lié au code ; le promoteur n'a pas de portail (CA-010-4) | Utilisateur + UX |
| **QO-07** | La colonne `stores.referral_code` est-elle supprimée physiquement dans cette itération ou conservée dépréciée ? | Suppression après backfill vérifié, si aucune référence résiduelle | Architecte + database |
| **QO-08** | Nom et coordonnées du promoteur `legacy` : repris du nom de la boutique porteuse ou laissés vides à compléter ? | Repris du nom de la boutique, coordonnées laissées vides (CA-009-1, CA-014-1) | Utilisateur |
| **QO-09** | Confirmation de suppression : simple modale avec compteurs, ou saisie du code pour confirmer ? | Modale avec compteurs + bouton « Supprimer définitivement », sans saisie (CA-005-1) | Utilisateur + UX |
| **QO-10** | Le nom du promoteur doit-il être affiché au commerçant à l'inscription ? | Oui, nom seulement (CA-006-3, CA-014-2) ; jamais de coordonnées | Utilisateur |

---

## 8. Hors périmètre (out-of-scope)

- Création d'un compte, d'un mot de passe ou d'un espace self-service pour les promoteurs (US-REF-901).
- Paiement / versement automatisé des commissions ; intégration Orange Money ou MTN MoMo pour les promoteurs (US-REF-902).
- Parrainage multi-niveaux ou commissions sur les filleuls de filleuls (US-REF-903).
- Modification des règles de réduction « 1ère année » accordée au commerçant (montants, durée, cumul avec promo globale).
- Modification des autres modules du License Manager : statut de boutique, renouvellement, quota, reset PIN, notifications, analytics de prospection.
- Nouveaux emails / notifications SMS ou WhatsApp envoyés aux promoteurs.
- API publique destinée aux partenaires.
- Design visuel détaillé, maquettes, tokens et états d'interface (hand-off à `agent-ux-ui-designer`).
- Décisions techniques : schéma D1 exact, nom des colonnes, contrat HTTP, stratégie de migration, tests (hand-off à `agent-architect`, `agent-database`, `agent-backend-dev`, `agent-test-engineer`).

---

## 9. Critères de complétude globaux

- Chaque story `Must` possède au moins un critère testable et un scénario nommé dans le catalogue EC.
- Aucun critère n'exige de données personnelles dans l'UI, les messages clients, le README ou un fichier commité (`AGENT.md` §1.5 et manifeste).
- Les 95 tests existants restent verts ; `tsc --noEmit` et `vite build` passent (contrôle à la charge des agents techniques).
- Les modifications de cette feature sont limitées au domaine du parrainage ; aucun changement de tarification hors réduction parrain existante.
- La priorisation MoSCoW est justifiée dans la section 4 et chaque `Won't` possède un ID stable.

---

## 10. Hand-off

| Agent | Attendu de ce document |
|---|---|
| `agent-architect` | ADR `0005-referral-codes.md`, contrat `/api/admin/referral-codes`, règles de migration, arbitrage QO-01 à QO-10 |
| `agent-database` | Migration `0005_partner_referral_codes.sql`, backfill idempotent (CA-009-1 à CA-009-9) |
| `agent-backend-dev` | CRUD admin, attribution à l'inscription, commission au taux du code, suppression réelle |
| `agent-frontend-dev` | Vue « Codes partenaires », retrait des actions couplées aux boutiques (CA-010-1 à CA-010-3) |
| `agent-test-engineer` | Tests CRUD, attribution, commission par taux, confirmation de suppression, backfill |
| `agent-ux-ui-designer` | Maquettes de la modale de confirmation avec compteurs (QO-09) |
| `agent-security` | Contrôle admin strict, validation du code, non-divulgation d'existence, absence de secret dans les logs |

---

## Rapport

- **Demande** : définir les user stories et critères d'acceptation pour remplacer le parrainage couplé aux boutiques par des codes indépendants gérés par l'admin pour des promoteurs externes ; document produit uniquement, sans code applicatif.
- **Skills utilises** : `find-skills` (recherche d'un skill de spécification/priorisation : seuls des skills tiers à moins de 40 installs ont été trouvés, sous le seuil de qualité de 1K installs du skill ; aucun installé). Contournement documenté dans `.agents/inventory.md` : Markdown structuré + priorisation MoSCoW manuelle. Aucun skill de rédaction de specs / RICE / MoSCoW n'est disponible dans l'environnement.
- **MCPs/capacites utilises** : filesystem natif (`read`, `glob`, `grep`, `bash` mkdir, `write`) pour lire `agent-product-owner.md`, `manifest.md`, `inventory.md`, `AGENT.md`, `schema.sql`, `migrations/0004_referral_program.sql`, `functions/_lib/referral.ts`, `src/utils/referral.ts`, `functions/api/merchant/referral.ts`, `functions/api/admin/licenses.ts`, `functions/api/register.ts` et écrire le livrable ; `bash` avec `npx skills find` pour la recherche de skill. Aucun MCP n'est connecté (`enabled: false` dans `opencode.json`) ; aucun MCP ticket, navigateur, base de données ou design n'a été utilisé. `gh` CLI non mobilisé (aucune issue/PR consultée, non nécessaire).
- **Livrables** : `docs/user-stories/US-REFERRAL-CODES.md` (nouveau). Aucun autre fichier modifié ; aucun code applicatif modifié.
- **Criteres d'acceptation** : 15 stories (10 Must, 3 Should, 2 Could) + 4 stories Won't, 86 critères `CA-xxx-n` testables, 20 cas limites `EC-xx`, 10 questions ouvertes `QO-xx`, priorisation MoSCoW justifiée.
- **Questions ouvertes** : QO-01 à QO-10 (borne du taux, rétroactivité, devenir des filleuls après suppression, statut legacy, refus strict, stats marchand, suppression de colonne, identité legacy, modale de confirmation, affichage du nom).
- **Risques** : (1) ambiguïté sur QO-03 pouvant bloquer la suppression réelle si l'éligibilité des filleuls n'est pas figée ; (2) divergence entre le taux du code et le montant crédité si QO-02 n'est pas tranché avant l'ADR ; (3) perte d'historique lors du backfill si CA-009-3/4 ne sont pas vérifiés ; (4) régression des 95 tests existants si les actions couplées aux boutiques sont retirées sans précaution (CA-010-5) ; (5) fuite de coordonnées promoteur vers le commerçant (CA-014-2) ; (6) double module de calcul de commission (`functions/_lib` et `src/utils`) à synchroniser, source de divergence.
- **Prochain agent** : `agent-architect` — valider la faisabilité, rédiger l'ADR `0005-referral-codes.md`, trancher QO-01 à QO-10 et définir le contrat `/api/admin/referral-codes` avant le passage à `agent-database` et aux développeurs.
