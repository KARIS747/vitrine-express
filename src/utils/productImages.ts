/*
 * Galerie d'un produit : accepte la couverture historique (image_url) et la
 * colonne images (tableau ou JSON stocké en TEXT par D1).
 */
export function productImages(product: { image_url?: string | null; images?: unknown } | null | undefined): string[] {
  if (!product) return [];

  const raw = product.images;
  let list: string[] = [];
  if (Array.isArray(raw)) {
    list = raw.filter((url): url is string => typeof url === 'string' && url.trim().length > 0);
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        list = parsed.filter((url): url is string => typeof url === 'string' && url.trim().length > 0);
      }
    } catch {
      // valeur invalide : on garde seulement la couverture
    }
  }

  const cover = typeof product.image_url === 'string' ? product.image_url.trim() : '';
  const all = [...(cover ? [cover] : []), ...list];
  return [...new Set(all)];
}

export function productCover(product: { image_url?: string | null; images?: unknown } | null | undefined): string {
  return productImages(product)[0] ?? '';
}
