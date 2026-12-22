import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Camera, Check, Loader2, Star, Trash2 } from 'lucide-react';
import { CompressionResult } from '../utils/imageCompression';

interface ImageUploadDropzoneProps {
  images: string[];
  maxPhotos: number;
  isCompressing: boolean;
  compressionInfo?: CompressionResult | null;
  onFilesSelect: (files: FileList) => void;
  onRemove: (index: number) => void;
  onMakeCover: (index: number) => void;
  label?: string;
}

export const ImageUploadDropzone: React.FC<ImageUploadDropzoneProps> = ({
  images,
  maxPhotos,
  isCompressing,
  compressionInfo,
  onFilesSelect,
  onRemove,
  onMakeCover,
  label = 'Photos du produit *',
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const gainPercent = compressionInfo && compressionInfo.originalSizeKB > 0
    ? Math.max(0, Math.round((1 - compressionInfo.compressedSizeKB / compressionInfo.originalSizeKB) * 100))
    : 0;
  const remaining = Math.max(0, maxPhotos - images.length);
  const isFull = remaining === 0;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
        <label className="block text-xs font-semibold text-ink-700 dark:text-ink-300 uppercase tracking-wider">
          {label}
        </label>
        <div className="flex items-center gap-2">
          {compressionInfo && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800">
              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              <span>-{gainPercent}% data économisée</span>
            </span>
          )}
          <span className={`text-[11px] font-semibold tabular-nums ${isFull ? 'text-amber-700 dark:text-amber-400' : 'text-ink-500 dark:text-ink-400'}`}>
            {images.length}/{maxPhotos} photos
          </span>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(event) => {
          if (event.target.files?.length) onFilesSelect(event.target.files);
          event.target.value = '';
        }}
        className="hidden"
        disabled={isCompressing || isFull}
      />

      {isCompressing && (
        <div className="relative w-full rounded-xl overflow-hidden border border-emerald-500/30 bg-ink-950 flex flex-col items-center justify-center p-4 text-center text-white mb-2.5">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-400 mb-2" />
          <p className="text-xs font-semibold text-white">Optimisation des photos pour mobile 3G...</p>
          <div className="mt-2 w-40 h-1 rounded-full bg-ink-800 overflow-hidden">
            <motion.div
              className="h-full bg-emerald-500"
              animate={{ width: ['10%', '80%', '98%'] }}
              transition={{ repeat: Infinity, duration: 1.4, ease: 'easeInOut' }}
            />
          </div>
        </div>
      )}

      {images.length > 0 && (
        <div className="grid grid-cols-3 gap-2 mb-2.5">
          {images.map((url, index) => (
            <div
              key={`${url.slice(0, 40)}-${index}`}
              className="group relative aspect-square overflow-hidden rounded-xl border border-ink-200 dark:border-ink-700 bg-warm-100 dark:bg-ink-950"
            >
              <img src={url} alt={index === 0 ? 'Photo de couverture' : `Photo ${index + 1}`} className="h-full w-full object-cover" />
              {index === 0 ? (
                <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-md bg-ink-950/80 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
                  <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
                  Couverture
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onMakeCover(index)}
                  title="Définir comme couverture"
                  className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-md bg-ink-950/70 px-1.5 py-0.5 text-[10px] font-semibold text-white opacity-100 backdrop-blur-xs transition-opacity hover:bg-ink-950 cursor-pointer sm:opacity-0 sm:group-hover:opacity-100"
                >
                  <Star className="h-2.5 w-2.5" />
                  Couverture
                </button>
              )}
              <button
                type="button"
                onClick={() => onRemove(index)}
                title="Supprimer cette photo"
                aria-label={`Supprimer la photo ${index + 1}`}
                className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-md bg-ink-950/70 text-white backdrop-blur-xs transition-colors hover:bg-red-600 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {!isFull && (
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            if (e.dataTransfer.files?.length) onFilesSelect(e.dataTransfer.files);
          }}
          className={`border-2 border-dashed rounded-2xl flex flex-col items-center justify-center cursor-pointer transition-all ${
            images.length > 0 ? 'p-3' : 'p-6 sm:p-8'
          } ${
            isDragOver
              ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 scale-[1.01]'
              : 'border-ink-200 dark:border-ink-700 hover:border-brand-600 dark:hover:border-brand-500 bg-warm-50/50 dark:bg-ink-950 hover:bg-brand-50/20'
          }`}
        >
          <div className={`flex items-center gap-2 ${images.length > 0 ? '' : 'flex-col mb-2.5'}`}>
            <motion.div
              whileHover={{ scale: 1.08 }}
              className={`rounded-2xl bg-brand-50 dark:bg-brand-950/40 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 flex items-center justify-center shadow-xs ${images.length > 0 ? 'w-8 h-8' : 'w-12 h-12'}`}
            >
              <Camera className={images.length > 0 ? 'w-4 h-4' : 'w-6 h-6'} />
            </motion.div>
            <span className="text-xs sm:text-sm font-bold text-ink-900 dark:text-white text-center">
              {images.length > 0 ? 'Ajouter une photo' : 'Prendre une photo ou choisir dans la galerie'}
            </span>
          </div>
          {images.length === 0 && (
            <span className="text-[11px] text-ink-500 dark:text-ink-400 mt-1 text-center max-w-xs">
              Compression automatique instantanée pour charger à la vitesse de l'éclair sur mobile.
            </span>
          )}
          <span className="text-[10px] text-ink-400 dark:text-ink-500 mt-0.5 text-center">
            {remaining} emplacement{remaining > 1 ? 's' : ''} restant{remaining > 1 ? 's' : ''} · sélection multiple possible
          </span>
        </div>
      )}

      {isFull && (
        <p className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200">
          Plafond de votre formule atteint ({maxPhotos} photos). Supprimez une photo ou passez au Plan Pro pour en ajouter plus.
        </p>
      )}
    </div>
  );
};
