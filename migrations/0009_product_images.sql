-- Plusieurs photos par produit (galerie type statut WhatsApp).
-- image_url reste la photo de couverture (= images[0]) pour la grille et le panier.
ALTER TABLE products ADD COLUMN images TEXT;
