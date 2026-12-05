import React from 'react';
import type { PlanId } from '../../utils/plans';

const PLAN_STYLES: Record<PlanId, { label: string; className: string }> = {
  decouverte: {
    label: 'Découverte',
    className: 'bg-plan-decouverte/10 text-plan-decouverte ring-plan-decouverte/25',
  },
  pro: {
    label: 'Pro',
    className: 'bg-plan-pro/10 text-plan-pro ring-plan-pro/30',
  },
  premium: {
    label: 'Premium',
    className: 'bg-plan-premium/10 text-plan-premium ring-plan-premium/30',
  },
};

export const PlanBadge: React.FC<{ plan: PlanId; className?: string }> = ({ plan, className = '' }) => {
  const style = PLAN_STYLES[plan];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${style.className} ${className}`}
    >
      {style.label}
    </span>
  );
};
