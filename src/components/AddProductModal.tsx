import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Product, Category, Store } from '../types';
import { dbService } from '../services/db';
import { compressProductImage, CompressionResult } from '../utils/imageCompression';
import { X, Upload, Check, AlertCircle, Plus, Image as ImageIcon, MessageCircle, CreditCard, Loader2 } from 'lucide-react';
import { ImageUploadDropzone } from './ImageUploadDropzone';
import { photoLimitFromQuota } from '../utils/plans';
import { toast } from 'sonner';
import { useEscapeKey } from '../utils/useEscapeKey';

interface AddProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (productData: Omit<Product, 'id' | 'store_id' | 'created_at'>) => Promise<boolean>;
  categories: Category[];
  store: Store;
  currentProductCount: number;
}

export const AddProductModal: React.FC<AddProductModalProps> = ({
  isOpen,
  onClose,
  onSave,
  categories,
  store,
  currentProductCount
}) => {
  const [name, setName] = useState('');
  const [payingPlan, setPayingPlan] = useState<'pro' | 'premium' | null>(null);

  const handlePayUpgrade = async (plan: 'pro' | 'premium') => {
    setPayingPlan(plan);
    const res = await dbService.initMerchantPayment(plan, 12);
    if (res.success && res.checkoutUrl) {
      window.location.href = res.checkoutUrl;
      return;
    }
    setPayingPlan(null);
    toast.error(res.error || 'Impossible de lancer le paiement');
  };
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [isAvailable, setIsAvailable] = useState(true);
  const [restockDate, setRestockDate] = useState('');
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [isFeatured, setIsFeatured] = useState(false);
  
  const [compressionInfo, setCompressionInfo] = useState<CompressionResult | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEscapeKey(isOpen && !isSubmitting, onClose);

  // Ajout rapide de catégorie
  const [showNewCatInput, setShowNewCatInput] = useState(false);
  const [quickCatName, setQuickCatName] = useState('');
  const [localCategories, setLocalCategories] = useState<Category[]>(categories);

  React.useEffect(() => {
    setLocalCategories(categories);
  }, [categories]);

  const handleCreateQuickCat = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!quickCatName.trim()) return;

    const res = await dbService.addCategory(store.id, quickCatName.trim());
    if (res.success && res.category) {
      setLocalCategories([...localCategories, res.category]);
      setCategoryId(res.category.id);
      setQuickCatName('');
      setShowNewCatInput(false);
      toast.success(`Catégorie "${res.category.name}" créée et sélectionnée !`);
    } else {
      toast.error(res.error || "Erreur création catégorie");
    }
  };

  const maxProducts = store.max_products || 20;
  const isLimitReached = currentProductCount >= maxProducts;
  const maxPhotos = photoLimitFromQuota(store.max_products);

  const handleFilesSelected = async (files: FileList) => {
    const slots = Math.max(0, maxPhotos - imageUrls.length);
    const selected = Array.from(files).slice(0, slots);
    if (files.length > slots) {
      toast.info(`Votre formule autorise ${maxPhotos} photos par produit.`);
    }
    if (selected.length === 0) return;

    setIsCompressing(true);
    let next = [...imageUrls];
    for (const file of selected) {
      try {
        const result = await compressProductImage(file, 1000, 0.82);
        next = [...next, result.dataUrl];
        setImageUrls(next);
        setCompressionInfo(result);
      } catch {
        toast.error(`« ${file.name} » n'a pas pu être ajoutée`);
      }
    }
    setIsCompressing(false);
  };

  const handleRemoveImage = (index: number) => {
    setImageUrls((current) => current.filter((_, i) => i !== index));
  };

  const handleMakeCover = (index: number) => {
    setImageUrls((current) => {
      const next = [...current];
      const [selected] = next.splice(index, 1);
      return [selected, ...next];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isLimitReached) {
      toast.error(`Quota atteint : ${currentProductCount}/${maxProducts} produits. Contactez l'équipe VitrineExpress !`);
      return;
    }

    if (!name.trim()) {
      toast.error('Veuillez saisir le nom du produit');
      return;
    }

    if (!price || Number(price) <= 0) {
      toast.error('Veuillez saisir un prix valide en FCFA');
      return;
    }

    if (imageUrls.length === 0) {
      toast.error('Veuillez ajouter au moins une photo du produit');
      return;
    }

    if (!isAvailable && !restockDate) {
      toast.error('Veuillez indiquer la date estimée de réapprovisionnement');
      return;
    }

    setIsSubmitting(true);
    try {
      const ok = await onSave({
        name: name.trim(),
        description: description.trim(),
        price: Math.round(Number(price)),
        category_id: categoryId || null,
        image_url: imageUrls[0],
        images: imageUrls,
        is_available: isAvailable,
        restock_date: isAvailable ? null : restockDate,
        is_featured: isFeatured,
        sort_order: currentProductCount + 1
      });

      if (ok) {
        toast.success('Produit ajouté à votre vitrine !');
        onClose();
        // Reset form
        setName('');
        setDescription('');
        setPrice('');
        setImageUrls([]);
        setCompressionInfo(null);
        setIsAvailable(true);
        setRestockDate('');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-ink-950/60 backdrop-blur-xs"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          className="relative w-full max-w-lg bg-white dark:bg-ink-900 rounded-3xl shadow-elevated border border-ink-100 dark:border-ink-800 overflow-hidden z-10 my-auto"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-5 border-b border-ink-100 bg-warm-50 dark:bg-ink-950/40">
            <div>
              <h3 className="font-display font-bold text-lg text-ink-950 dark:text-white">
                Nouveau Produit
              </h3>
              <p className="text-xs text-ink-500 mt-0.5">
                Quota boutique : <strong>{currentProductCount} / {maxProducts}</strong> produits utilisés
              </p>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-full text-ink-500 hover:text-ink-950 dark:hover:text-white hover:bg-warm-100 dark:hover:bg-ink-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto">
            {/* Warning if limit reached */}
            {isLimitReached && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-col gap-2.5">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                  <div>
                    <span className="font-bold block">Limite de {maxProducts} produits atteinte</span>
                    Votre formule actuelle autorise jusqu'à {maxProducts} articles. Passez au Plan Pro pour ajouter plus de produits :
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-amber-200/60">
                  {maxProducts < 30 && (
                    <button
                      type="button"
                      disabled={payingPlan !== null}
                      onClick={() => handlePayUpgrade('pro')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white font-semibold text-xs shadow-xs transition-colors"
                    >
                      {payingPlan === 'pro' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CreditCard className="w-3.5 h-3.5" />}
                      <span>Payer Plan Pro</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={payingPlan !== null}
                    onClick={() => handlePayUpgrade('premium')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-semibold text-xs shadow-xs transition-colors"
                  >
                    {payingPlan === 'premium' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CreditCard className="w-3.5 h-3.5" />}
                    <span>Payer Plan Premium</span>
                  </button>
                  <a
                    href={`https://wa.me/237681266058?text=${encodeURIComponent(`Bonjour, je suis la boutique ${store.name} (${store.slug}). J'ai atteint la limite de ${maxProducts} produits et je souhaite passer au Plan Pro.`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs shadow-xs transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </a>

                </div>
              </div>
            )}

            {/* Product Image Upload with animated live client compression */}
            <ImageUploadDropzone
              images={imageUrls}
              maxPhotos={maxPhotos}
              isCompressing={isCompressing}
              compressionInfo={compressionInfo}
              onFilesSelect={(files) => void handleFilesSelected(files)}
              onRemove={handleRemoveImage}
              onMakeCover={handleMakeCover}
              label="Photos du produit *"
            />

            {/* Name */}
            <div>
              <label className="block text-xs font-semibold text-ink-700 dark:text-ink-200 uppercase tracking-wider mb-1.5">
                Nom du produit *
              </label>
              <input
                type="text"
                placeholder="Ex: Nike Dunk Low Retro Panda"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-ink-200 dark:border-ink-700 focus:border-brand-600 focus:ring-1 focus:ring-brand-600 text-sm outline-none transition-all"
              />
            </div>

            {/* Category & Price in FCFA */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-ink-700 dark:text-ink-200 uppercase tracking-wider">
                    Catégorie
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowNewCatInput(!showNewCatInput)}
                    className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-0.5 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{showNewCatInput ? 'Fermer' : 'Créer'}</span>
                  </button>
                </div>

                {showNewCatInput ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      placeholder="Nom catégorie..."
                      value={quickCatName}
                      onChange={(e) => setQuickCatName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-emerald-400 text-xs outline-none bg-emerald-50/30"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleCreateQuickCat}
                      className="px-2.5 py-2 bg-emerald-600 text-white rounded-xl text-xs font-semibold cursor-pointer shrink-0"
                    >
                      OK
                    </button>
                  </div>
                ) : (
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-ink-200 dark:border-ink-700 focus:border-brand-600 focus:ring-1 focus:ring-brand-600 text-sm outline-none bg-white dark:bg-ink-900 dark:text-ink-100 transition-all"
                  >
                    <option value="">(Aucune catégorie)</option>
                    {localCategories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-700 dark:text-ink-200 uppercase tracking-wider mb-1.5">
                  Prix public (FCFA) *
                </label>
                <input
                  type="number"
                  placeholder="Ex: 35000"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  required
                  min="0"
                  step="500"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-ink-200 dark:border-ink-700 focus:border-brand-600 focus:ring-1 focus:ring-brand-600 text-sm outline-none transition-all font-semibold"
                />
              </div>
            </div>

            {/* Availability Toggle */}
            <div className="p-3.5 rounded-xl border border-ink-200 dark:border-ink-700 bg-warm-50/50 dark:bg-ink-950/40 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-sm font-semibold text-ink-900 dark:text-white block">
                    Disponibilité en magasin
                  </span>
                  <span className="text-xs text-ink-500">
                    {isAvailable ? "L'article est actuellement en rayon" : "L'article est en rupture ou en arrivage"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAvailable(!isAvailable)}
                  className={`w-12 h-7 rounded-full p-1 transition-colors duration-200 ease-in-out cursor-pointer ${
                    isAvailable ? 'bg-emerald-600' : 'bg-amber-600'
                  }`}
                >
                  <div
                    className={`bg-white w-5 h-5 rounded-full shadow-md transform transition-transform duration-200 ease-in-out ${
                      isAvailable ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* If NOT available: show Restock Date Picker */}
              {!isAvailable && (
                <div className="pt-2 border-t border-ink-200/80">
                  <label className="block text-xs font-semibold text-amber-900 mb-1">
                    Date estimée d'arrivage en boutique *
                  </label>
                  <input
                    type="date"
                    value={restockDate}
                    onChange={(e) => setRestockDate(e.target.value)}
                    required={!isAvailable}
                    min={new Date().toISOString().split('T')[0]}
                    className="w-full px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-ink-900 dark:text-ink-100 text-sm outline-none focus:ring-1 focus:ring-amber-500"
                  />
                  <p className="text-[11px] text-amber-700 mt-1">
                    Ce badge apparaîtra sur la vitrine avec la date pour rassurer vos clients.
                  </p>
                </div>
              )}
            </div>

            {/* Description */}
            <div>
              <label className="block text-xs font-semibold text-ink-700 dark:text-ink-200 uppercase tracking-wider mb-1.5">
                Description / Tailles / Couleurs
              </label>
              <textarea
                rows={2}
                placeholder="Ex: Cuir véritable, pointures 40 à 44 disponibles, livré avec boîte d'origine."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-ink-200 dark:border-ink-700 focus:border-brand-600 focus:ring-1 focus:ring-brand-600 text-sm outline-none transition-all"
              />
            </div>

            {/* Submit */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting || isLimitReached || isCompressing}
                className="w-full py-3 rounded-xl bg-ink-950 hover:bg-black text-white font-semibold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSubmitting ? (
                  <span>Enregistrement...</span>
                ) : (
                  <>
                    <Check className="w-4 h-4 text-brand-400" />
                    <span>Publier sur ma vitrine</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
