import React, { useCallback, useEffect, useState } from 'react';
import { dbService } from '../services/db';
import { ReferralCodeDetail, ReferralCodeSummary } from '../types';
import { formatFCFA } from '../utils/formatters';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Check,
  Copy,
  Gift,
  KeyRound,
  Loader2,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';

interface CreateForm {
  partnerName: string;
  code: string;
  commissionRatePct: string;
  whatsapp: string;
  email: string;
  note: string;
}

const EMPTY_FORM: CreateForm = {
  partnerName: '',
  code: '',
  commissionRatePct: '10',
  whatsapp: '',
  email: '',
  note: '',
};

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ledger-green';
const FIELD =
  'w-full rounded-md border border-ledger-line bg-ledger-surface px-3 py-2.5 text-sm leading-snug text-ledger-ink placeholder:text-ledger-muted transition-colors focus:border-ledger-green';
const LABEL = 'block text-xs font-medium text-ledger-muted mb-1.5';

async function copyText(text: string, message: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(message);
  } catch {
    toast.error('Impossible de copier le texte');
  }
}

export const ReferralCodesView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(() => dbService.isAdminAuthenticated());
  const [adminKeyInput, setAdminKeyInput] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [codes, setCodes] = useState<ReferralCodeSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CreateForm>(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [detail, setDetail] = useState<ReferralCodeDetail | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ReferralCodeDetail | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadCodes = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    const result = await dbService.listReferralCodes();
    if (result.success) {
      setCodes(result.codes);
    } else {
      setError(result.error ?? 'Erreur de chargement');
      if (!dbService.isAdminAuthenticated()) setIsAuthenticated(false);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    if (isAuthenticated) void loadCodes();
  }, [isAuthenticated, loadCodes]);

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!adminKeyInput.trim()) return;
    setIsLoggingIn(true);
    setError(null);
    try {
      const result = await dbService.loginAdmin(adminKeyInput.trim());
      if (!result.success) {
        toast.error(result.error ?? 'Clé administrateur invalide');
        return;
      }
      setAdminKeyInput('');
      setIsAuthenticated(true);
      toast.success('Registre des partenaires déverrouillé');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setIsFormOpen(true);
  };

  const openEdit = async (code: ReferralCodeSummary) => {
    const result = await dbService.getReferralCode(code.id);
    if (!result.success || !result.code) {
      toast.error(result.error ?? 'Impossible de charger le code');
      return;
    }
    setEditingId(code.id);
    setForm({
      partnerName: result.code.partner.name,
      code: result.code.code,
      commissionRatePct: String(result.code.commissionRatePct),
      whatsapp: result.code.partner.whatsapp ?? '',
      email: result.code.partner.email ?? '',
      note: result.code.partner.note ?? '',
    });
    setIsFormOpen(true);
  };

  const openDetail = async (codeId: string) => {
    const result = await dbService.getReferralCode(codeId);
    if (!result.success || !result.code) {
      toast.error(result.error ?? 'Impossible de charger le code');
      return;
    }
    setDetail(result.code);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    const rate = Number(form.commissionRatePct);
    if (!form.partnerName.trim()) {
      toast.error('Le nom du promoteur est obligatoire');
      return;
    }
    if (!Number.isInteger(rate) || rate < 0 || rate > 50) {
      toast.error('Le taux doit être un entier entre 0 et 50');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        partnerName: form.partnerName.trim(),
        code: form.code.trim().toUpperCase(),
        commissionRatePct: rate,
        whatsapp: form.whatsapp.trim() || null,
        email: form.email.trim() || null,
        note: form.note.trim() || null,
      };
      const result = editingId
        ? await dbService.updateReferralCode(editingId, {
            action: 'updatePartner',
            partnerName: payload.partnerName,
            whatsapp: payload.whatsapp,
            email: payload.email,
            note: payload.note,
          })
        : await dbService.createReferralCode(payload);
      if (!result.success) {
        toast.error(result.error ?? 'Erreur d’enregistrement');
        return;
      }
      if (editingId && result.code && result.code.commissionRatePct !== rate) {
        const rateResult = await dbService.updateReferralCode(editingId, {
          action: 'setRate',
          commissionRatePct: rate,
        });
        if (!rateResult.success) toast.error(rateResult.error ?? 'Taux non mis à jour');
      }
      setIsFormOpen(false);
      toast.success(editingId ? 'Code partenaire mis à jour' : 'Code partenaire créé');
      await loadCodes();
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleStatus = async (code: ReferralCodeSummary) => {
    const next = code.status === 'active' ? 'disabled' : 'active';
    const result = await dbService.updateReferralCode(code.id, { action: 'setStatus', status: next });
    if (!result.success) {
      toast.error(result.error ?? 'Erreur de mise à jour');
      return;
    }
    toast.success(next === 'active' ? 'Code activé' : 'Code désactivé');
    await loadCodes();
  };

  const handleMarkPaid = async (codeId: string) => {
    const result = await dbService.markReferralCreditsPaid(codeId);
    if (!result.success) {
      toast.error(result.error ?? 'Erreur de marquage');
      return;
    }
    toast.success(result.markedPaid ? `${result.markedPaid} commission(s) versée(s)` : 'Aucune commission due');
    await loadCodes();
    if (detail?.id === codeId) await openDetail(codeId);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const result = await dbService.deleteReferralCode(deleteTarget.id);
      if (!result.success) {
        toast.error(result.error ?? 'Erreur de suppression');
        return;
      }
      setDeleteTarget(null);
      setDetail(null);
      toast.success('Code partenaire supprimé définitivement');
      await loadCodes();
    } finally {
      setIsDeleting(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <main className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center bg-ledger-paper px-4 font-ledger">
        <form onSubmit={handleLogin} className="w-full max-w-sm rounded-md border border-ledger-line bg-ledger-surface p-6">
          <button type="button" onClick={onBack} className={`mb-5 inline-flex items-center gap-1.5 text-xs text-ledger-muted hover:text-ledger-ink ${FOCUS}`}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Retour au registre
          </button>
          <h1 className="font-registry text-2xl text-ledger-ink">Codes partenaires</h1>
          <p className="mt-1.5 text-xs text-ledger-muted">Réservé à l’administration VitrineExpress.</p>
          <label className={`${LABEL} mt-5`} htmlFor="admin-key">Clé administrateur</label>
          <input id="admin-key" type="password" value={adminKeyInput} onChange={(event) => setAdminKeyInput(event.target.value)} className={FIELD} autoFocus />
          {error && <p className="mt-3 text-xs text-ledger-red">{error}</p>}
          <button type="submit" disabled={isLoggingIn} className={`mt-5 w-full min-h-11 rounded-md bg-ledger-brass text-sm font-semibold text-ledger-ink disabled:opacity-60 ${FOCUS}`}>
            {isLoggingIn ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : 'Déverrouiller'}
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-ledger-paper px-4 py-8 font-ledger text-ledger-ink">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-ledger-line pb-5">
          <div>
            <button type="button" onClick={onBack} className={`mb-3 inline-flex items-center gap-1.5 text-xs text-ledger-muted hover:text-ledger-ink ${FOCUS}`}>
              <ArrowLeft className="h-3.5 w-3.5" />
              Retour au registre
            </button>
            <h1 className="font-registry text-3xl">Codes partenaires</h1>
            <p className="mt-1.5 text-sm text-ledger-muted">Codes autonomes attribués à des promoteurs externes.</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void loadCodes()} className={`min-h-11 rounded-md border border-ledger-line px-3 text-sm ${FOCUS}`}>
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button type="button" onClick={openCreate} className={`min-h-11 rounded-md bg-ledger-green px-4 text-sm font-semibold text-ledger-surface ${FOCUS}`}>
              Nouveau code
            </button>
          </div>
        </header>

        {error && <div className="rounded-md border border-ledger-red/30 bg-ledger-red-soft p-4 text-sm text-ledger-red">{error}</div>}

        <div className="overflow-hidden rounded-md border border-ledger-line bg-ledger-surface">
          <div className="hidden grid-cols-[1fr_120px_120px_120px_160px] gap-4 border-b border-ledger-line px-5 py-2.5 text-xs text-ledger-muted md:grid">
            <span>Code / promoteur</span>
            <span>Taux</span>
            <span>Filleuls</span>
            <span>Commissions</span>
            <span className="text-right">Actions</span>
          </div>
          {codes.length === 0 ? (
            <div className="p-10 text-center">
              <Gift className="mx-auto h-6 w-6 text-ledger-muted" />
              <p className="mt-2 text-sm text-ledger-muted">Aucun code partenaire pour le moment.</p>
            </div>
          ) : (
            codes.map((code) => (
              <div key={code.id} className="grid gap-3 border-b border-ledger-line px-5 py-4 last:border-b-0 md:grid-cols-[1fr_120px_120px_120px_160px] md:items-center">
                <div>
                  <button type="button" onClick={() => void copyText(code.code, 'Code copié')} className={`inline-flex items-center gap-1.5 font-ledger-mono text-sm text-ledger-ink hover:text-ledger-green ${FOCUS}`}>
                    <Copy className="h-3.5 w-3.5" />
                    {code.code}
                  </button>
                  <p className="mt-1 text-xs text-ledger-muted">{code.partnerName} · {code.origin}</p>
                </div>
                <span className="font-ledger-mono text-sm tabular-nums">{code.commissionRatePct}%</span>
                <span className="font-ledger-mono text-sm tabular-nums">{code.referralsCount}</span>
                <div className="text-xs">
                  <span className="block text-ledger-brass">{formatFCFA(code.creditsDue)} dû</span>
                  <span className="block text-ledger-green">{formatFCFA(code.creditsPaid)} payé</span>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={() => void openDetail(code.id)} className={`min-h-10 rounded-md border border-ledger-line px-3 text-xs ${FOCUS}`}>Détail</button>
                  <button type="button" onClick={() => void openEdit(code)} className={`min-h-10 rounded-md border border-ledger-line px-3 text-xs ${FOCUS}`}>Éditer</button>
                  <button type="button" onClick={() => void handleToggleStatus(code)} className={`min-h-10 rounded-md border px-3 text-xs ${code.status === 'active' ? 'border-ledger-red/40 text-ledger-red' : 'border-ledger-green/40 text-ledger-green'} ${FOCUS}`}>
                    {code.status === 'active' ? 'Désactiver' : 'Activer'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button type="button" aria-label="Fermer" className="absolute inset-0 cursor-default bg-ledger-ink/50" onClick={() => setIsFormOpen(false)} />
          <form onSubmit={handleSave} className="relative w-full max-w-lg rounded-md border border-ledger-line bg-ledger-surface p-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-registry text-xl">{editingId ? 'Modifier le code' : 'Nouveau code partenaire'}</h2>
                <p className="mt-1 text-xs text-ledger-muted">Coordonnées visibles uniquement par l’admin.</p>
              </div>
              <button type="button" onClick={() => setIsFormOpen(false)} aria-label="Fermer" className={`rounded-md p-1 text-ledger-muted ${FOCUS}`}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className={LABEL} htmlFor="partner-name">Nom du promoteur</label>
                <input id="partner-name" value={form.partnerName} onChange={(event) => setForm({ ...form, partnerName: event.target.value })} className={FIELD} required />
              </div>
              <div>
                <label className={LABEL} htmlFor="partner-code">Code</label>
                <input id="partner-code" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} className={`${FIELD} font-ledger-mono`} placeholder="Généré si vide" />
              </div>
              <div>
                <label className={LABEL} htmlFor="partner-rate">Taux (%)</label>
                <input id="partner-rate" type="number" min={0} max={50} value={form.commissionRatePct} onChange={(event) => setForm({ ...form, commissionRatePct: event.target.value })} className={FIELD} required />
              </div>
              <div>
                <label className={LABEL} htmlFor="partner-whatsapp">WhatsApp</label>
                <input id="partner-whatsapp" value={form.whatsapp} onChange={(event) => setForm({ ...form, whatsapp: event.target.value })} className={FIELD} />
              </div>
              <div>
                <label className={LABEL} htmlFor="partner-email">Email</label>
                <input id="partner-email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className={FIELD} />
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL} htmlFor="partner-note">Note interne</label>
                <input id="partner-note" value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} className={FIELD} />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setIsFormOpen(false)} className={`min-h-11 rounded-md border border-ledger-line px-4 text-sm ${FOCUS}`}>Annuler</button>
              <button type="submit" disabled={isSaving} className={`min-h-11 rounded-md bg-ledger-green px-4 text-sm font-semibold text-ledger-surface disabled:opacity-60 ${FOCUS}`}>
                {isSaving ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button type="button" aria-label="Fermer" className="absolute inset-0 cursor-default bg-ledger-ink/50" onClick={() => setDetail(null)} />
          <div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-md border border-ledger-line bg-ledger-surface p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-registry text-2xl">{detail.code}</h2>
                <p className="mt-1 text-xs text-ledger-muted">{detail.partner.name} · {detail.commissionRatePct}% · {detail.status}</p>
              </div>
              <button type="button" onClick={() => setDetail(null)} aria-label="Fermer" className={`rounded-md p-1 text-ledger-muted ${FOCUS}`}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-5 grid grid-cols-3 gap-3 text-sm">
              <div className="rounded-md border border-ledger-line p-3">
                <span className="block text-xs text-ledger-muted">Filleuls</span>
                <span className="font-ledger-mono text-lg">{detail.referralsCount}</span>
              </div>
              <div className="rounded-md border border-ledger-line p-3">
                <span className="block text-xs text-ledger-muted">À payer</span>
                <span className="font-ledger-mono text-lg text-ledger-brass">{formatFCFA(detail.creditsDue)}</span>
              </div>
              <div className="rounded-md border border-ledger-line p-3">
                <span className="block text-xs text-ledger-muted">Payé</span>
                <span className="font-ledger-mono text-lg text-ledger-green">{formatFCFA(detail.creditsPaid)}</span>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" onClick={() => void copyText(detail.code, 'Code copié')} className={`min-h-11 rounded-md border border-ledger-line px-4 text-sm ${FOCUS}`}>
                <Copy className="mr-1.5 inline h-4 w-4" /> Copier le code
              </button>
              <button type="button" onClick={() => void handleMarkPaid(detail.id)} className={`min-h-11 rounded-md border border-ledger-green/40 px-4 text-sm text-ledger-green ${FOCUS}`}>
                <Check className="mr-1.5 inline h-4 w-4" /> Marquer versé
              </button>
              <button type="button" onClick={() => setDeleteTarget(detail)} className={`min-h-11 rounded-md border border-ledger-red/40 px-4 text-sm text-ledger-red ${FOCUS}`}>
                <Trash2 className="mr-1.5 inline h-4 w-4" /> Supprimer
              </button>
            </div>
            <div className="mt-6">
              <h3 className="font-registry text-lg">Filleuls</h3>
              {detail.filleuls.length === 0 ? (
                <p className="mt-2 text-sm text-ledger-muted">Aucun filleul.</p>
              ) : (
                <div className="mt-2 divide-y divide-ledger-line rounded-md border border-ledger-line">
                  {detail.filleuls.map((item) => (
                    <div key={item.storeId} className="flex items-center justify-between px-3 py-2 text-sm">
                      <span>{item.storeName}</span>
                      <span className="font-ledger-mono text-xs text-ledger-muted">{item.storeId}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="mt-6">
              <h3 className="font-registry text-lg">Commissions</h3>
              {detail.credits.length === 0 ? (
                <p className="mt-2 text-sm text-ledger-muted">Aucune commission.</p>
              ) : (
                <div className="mt-2 divide-y divide-ledger-line rounded-md border border-ledger-line">
                  {detail.credits.map((credit) => (
                    <div key={credit.id} className="flex items-center justify-between px-3 py-2 text-sm">
                      <span>{credit.storeName ?? credit.referredStoreId ?? 'Boutique'}</span>
                      <span className="font-ledger-mono text-xs">{formatFCFA(credit.amount)} · {credit.status} · {credit.commissionRatePct}%</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <button type="button" aria-label="Annuler" className="absolute inset-0 cursor-default bg-ledger-ink/60" onClick={() => setDeleteTarget(null)} />
          <div className="relative w-full max-w-md rounded-md border border-ledger-red/40 bg-ledger-surface p-6">
            <h2 className="font-registry text-xl text-ledger-red">Supprimer définitivement ?</h2>
            <p className="mt-3 text-sm leading-relaxed text-ledger-muted">
              Le code <span className="font-ledger-mono text-ledger-ink">{deleteTarget.code}</span> sera supprimé. {deleteTarget.referralsCount} filleul(s) et {formatFCFA(deleteTarget.creditsDue + deleteTarget.creditsPaid)} de commissions seront supprimés. Les réductions déjà accordées aux boutiques restent actives.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className={`min-h-11 rounded-md border border-ledger-line px-4 text-sm ${FOCUS}`}>Annuler</button>
              <button type="button" onClick={() => void handleDelete()} disabled={isDeleting} className={`min-h-11 rounded-md bg-ledger-red px-4 text-sm font-semibold text-white disabled:opacity-60 ${FOCUS}`}>
                {isDeleting ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : 'Supprimer définitivement'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
