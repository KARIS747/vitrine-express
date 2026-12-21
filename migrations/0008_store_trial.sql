-- Essai Pro de 30 jours a l'inscription (formule gratuite).
-- trial_ends_at NULL = pas d'essai en cours. A l'expiration, la boutique
-- retombe en Decouverte (8 articles) sans perdre ses donnees ni son acces.
ALTER TABLE stores ADD COLUMN trial_ends_at TEXT;
