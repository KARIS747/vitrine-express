import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Product, Store } from '../types';
import { X, Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatFCFA, formatDate, buildWhatsAppOrderLink } from '../utils/formatters';
import { AvailabilityBadge } from './AvailabilityBadge';
import { WhatsAppButton } from './WhatsAppButton';
import { useLanguage } from '../utils/i18n';
import { ShoppingCart, Check } from 'lucide-react';
import { productImages } from '../utils/productImages';
import { useEscapeKey } from '../utils/useEscapeKey';

interface ProductModalProps {
  product: Product | null;
  store: Store;
  onClose: () => void;
  onAddToCart?: (product: Product) => void;
  isInCart?: boolean;
}

export const ProductModal: React.FC<ProductModalProps> = ({
  product,
  store,
  onClose,
  onAddToCart,
  isInCart = false,
}) => {
  useEscapeKey(Boolean(product), onClose);
  const { language, t } = useLanguage();
  const images = productImages(product);
  const [activeIndex, setActiveIndex] = useState(0);
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    setActiveIndex(0);
  }, [product?.id]);

  useEffect(() => {
    if (images.length < 2) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') setActiveIndex((index) => (index + 1) % images.length);
      if (event.key === 'ArrowLeft') setActiveIndex((index) => (index - 1 + images.length) % images.length);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [images.length]);

  if (!product) return null;

  const safeIndex = Math.min(activeIndex, Math.max(0, images.length - 1));
  const activeImage = images[safeIndex] ?? product.image_url;
  const goPrev = () => setActiveIndex((index) => (index - 1 + images.length) % images.length);
  const goNext = () => setActiveIndex((index) => (index + 1) % images.length);

  const isAvailable = Boolean(product.is_available);
  const whatsappUrl = buildWhatsAppOrderLink(
    store.whatsapp_number,
    store.name,
    product,
    store.slug,
    language
  );

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-ink-950/60 backdrop-blur-xs"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ type: "spring", stiffness: 350, damping: 28 }}
          className="relative w-full max-w-xl bg-white dark:bg-ink-900 rounded-3xl shadow-elevated border border-ink-100 dark:border-ink-800 overflow-hidden z-10 my-auto"
        >
          {/* Close Button */}
          <button
            onClick={onClose}
            className="absolute top-3.5 right-3.5 z-20 p-2 rounded-full bg-white/80 dark:bg-ink-800/80 backdrop-blur-md text-ink-700 dark:text-ink-200 hover:text-ink-950 dark:hover:text-white dark:hover:text-white hover:bg-white dark:hover:bg-ink-800 shadow-xs transition-colors cursor-pointer"
            aria-label={t.storefront.close}
          >
            <X className="w-5 h-5" />
          </button>

          {/* Product Image Gallery */}
          <div
            className="relative w-full aspect-[16/10] bg-warm-100 dark:bg-ink-800 overflow-hidden group"
            onTouchStart={(event) => { touchX.current = event.touches[0]?.clientX ?? null; }}
            onTouchEnd={(event) => {
              if (touchX.current === null || images.length < 2) return;
              const delta = (event.changedTouches[0]?.clientX ?? touchX.current) - touchX.current;
              if (Math.abs(delta) > 40) {
                if (delta < 0) goNext();
                else goPrev();
              }
              touchX.current = null;
            }}
          >
            <img
              src={activeImage}
              alt={images.length > 1 ? `${product.name} (photo ${safeIndex + 1} sur ${images.length})` : product.name}
              className="w-full h-full object-cover"
            />
            <div className="absolute top-3 left-3">
              <AvailabilityBadge
                isAvailable={product.is_available}
                restockDate={product.restock_date}
                size="md"
              />
            </div>
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label={language === 'en' ? 'Previous photo' : 'Photo précédente'}
                  className="absolute left-2 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-ink-950/50 text-white backdrop-blur-xs transition-colors hover:bg-ink-950/80 cursor-pointer"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label={language === 'en' ? 'Next photo' : 'Photo suivante'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-ink-950/50 text-white backdrop-blur-xs transition-colors hover:bg-ink-950/80 cursor-pointer"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
                <span className="absolute bottom-3 right-3 rounded-full bg-ink-950/70 px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                  {safeIndex + 1}/{images.length}
                </span>
              </>
            )}
          </div>

          {images.length > 1 && (
            <div className="flex gap-2 overflow-x-auto px-5 pt-3 pb-0.5">
              {images.map((url, index) => (
                <button
                  key={`${url.slice(0, 32)}-${index}`}
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  aria-label={`${language === 'en' ? 'Photo' : 'Photo'} ${index + 1}`}
                  aria-pressed={index === safeIndex}
                  className={`h-12 w-12 shrink-0 overflow-hidden rounded-lg border-2 transition-all cursor-pointer ${
                    index === safeIndex
                      ? 'border-brand-600 opacity-100'
                      : 'border-transparent opacity-60 hover:opacity-100'
                  }`}
                >
                  <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}

          {/* Modal Body */}
          <div className="p-5 sm:p-7 bg-white dark:bg-ink-900 transition-colors">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display font-bold text-xl sm:text-2xl text-ink-950 dark:text-white leading-tight">
                  {product.name}
                </h2>
                <div className="flex items-center gap-2 mt-1.5 text-xs text-ink-500 dark:text-ink-400">
                  <span className="font-medium text-ink-700 dark:text-ink-300">{store.name}</span>
                  <span>•</span>
                  <span>{store.city}</span>
                </div>
              </div>

              {/* Price */}
              <div className="text-right shrink-0">
                <span className="block text-xs text-ink-400 dark:text-ink-500 font-medium">
                  {language === 'en' ? 'Price' : 'Prix'}
                </span>
                <span className="font-display font-bold text-xl sm:text-2xl text-ink-950 dark:text-white">
                  {formatFCFA(product.price, language)}
                </span>
              </div>
            </div>

            {/* Restock notice if pending */}
            {!isAvailable && product.restock_date && (
              <div className="mt-4 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/80 flex items-start gap-2.5">
                <Calendar className="w-4 h-4 text-amber-700 dark:text-amber-400 mt-0.5 shrink-0" />
                <div className="text-xs text-amber-900 dark:text-amber-300 leading-relaxed">
                  <span className="font-semibold block">
                    {language === 'en' ? 'Item currently restocking' : "Article en cours d'approvisionnement"}
                  </span>
                  {language === 'en' ? (
                    <>
                      Estimated arrival on <strong className="underline">{formatDate(product.restock_date, 'en')}</strong>. You can reserve yours right now via WhatsApp before it sells out.
                    </>
                  ) : (
                    <>
                      Arrivage prévu le <strong className="underline">{formatDate(product.restock_date, 'fr')}</strong>. Vous pouvez réserver dès maintenant votre exemplaire sur WhatsApp avant la rupture.
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Description */}
            <div className="mt-5">
              <h4 className="text-xs font-semibold text-ink-400 dark:text-ink-500 uppercase tracking-wider">
                {language === 'en' ? 'Product description' : 'Description du produit'}
              </h4>
              <p className="mt-2 text-sm text-ink-700 dark:text-ink-300 leading-relaxed whitespace-pre-line">
                {product.description || (language === 'en' ? 'No detailed description available for this item.' : 'Aucune description détaillée renseignée pour cet article.')}
              </p>
            </div>

            {/* Action Bar */}
            <div className="mt-6 pt-5 border-t border-ink-100 dark:border-ink-800 flex flex-col sm:flex-row items-center gap-3">
              {onAddToCart && (
                <button
                  type="button"
                  onClick={() => onAddToCart(product)}
                  className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border text-sm font-semibold transition-all cursor-pointer ${
                    isInCart
                      ? 'bg-ink-900 dark:bg-white text-white dark:text-ink-950 border-ink-900 dark:border-white shadow-xs'
                      : 'bg-warm-100 dark:bg-ink-800 text-ink-900 dark:text-ink-200 border-ink-200 dark:border-ink-700 hover:bg-warm-200 dark:hover:bg-ink-700'
                  }`}
                >
                  {isInCart ? <Check className="w-4 h-4 text-emerald-400" /> : <ShoppingCart className="w-4 h-4" />}
                  <span>{isInCart ? (language === 'en' ? 'In Cart' : 'Dans le panier') : t.storefront.addToCart}</span>
                </button>
              )}

              <div className="w-full sm:flex-1">
                <WhatsAppButton
                  url={whatsappUrl}
                  size="full"
                  label={
                    isAvailable 
                      ? (language === 'en' ? 'Direct WhatsApp' : 'Commander seul sur WhatsApp')
                      : (language === 'en' ? 'Reserve on WhatsApp' : 'Réserver seul sur WhatsApp')
                  }
                  variant={isAvailable ? "primary" : "secondary"}
                />
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
