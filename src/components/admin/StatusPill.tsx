import React from 'react';

export type RegisterStatus = 'active' | 'expired' | 'suspended';

const STATUS_STYLES: Record<RegisterStatus, { label: string; dot: string; className: string }> = {
  active: {
    label: 'Actif',
    dot: 'bg-plan-premium',
    className: 'bg-plan-premium/10 text-ledger-green ring-plan-premium/25',
  },
  expired: {
    label: 'Expiré',
    dot: 'bg-ledger-red',
    className: 'bg-ledger-red-soft text-ledger-red ring-ledger-red/25',
  },
  suspended: {
    label: 'Suspendu',
    dot: 'bg-ledger-muted',
    className: 'bg-ledger-paper text-ledger-muted ring-ledger-line',
  },
};

export const StatusPill: React.FC<{ status: RegisterStatus; className?: string }> = ({ status, className = '' }) => {
  const style = STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${style.className} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      {style.label}
    </span>
  );
};
