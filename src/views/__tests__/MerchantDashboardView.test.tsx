import React from 'react';
import { renderToString } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MerchantDashboardView } from '../MerchantDashboardView';
import { LanguageProvider } from '../../utils/i18n';
import { ThemeProvider } from '../../utils/theme';
import type { Store } from '../../types';

const baseStore: Store = {
  id: 'store_1',
  slug: 'ma-boutique',
  name: 'Ma Boutique',
  whatsapp_number: '237699000000',
  city: 'Douala',
  license_key: 'LIC-1',
  max_products: 8,
  expires_at: '2027-01-01T00:00:00.000Z',
  is_active: 1,
  created_at: '2026-01-01T00:00:00.000Z',
};

function renderDashboard(store: Store) {
  return renderToString(
    <ThemeProvider>
      <LanguageProvider>
        <MerchantDashboardView
          store={store}
          categories={[]}
          products={[]}
          onRefresh={() => {}}
          onPreviewStorefront={() => {}}
          onLogout={() => {}}
        />
      </LanguageProvider>
    </ThemeProvider>,
  ).replace(/<!-- -->/g, '');
}

describe('Frontend View: MerchantDashboardView plan upgrade', () => {
  beforeAll(() => {
    vi.stubGlobal('window', {
      location: { origin: 'https://vitrine-express.pages.dev', search: '' },
      history: { replaceState: () => {} },
    });
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });
  it('shows Plan Pro and Plan Premium upgrade buttons even with 0 products on decouverte', () => {
    const html = renderDashboard(baseStore);
    expect(html).toContain('Passer au Plan Pro ou Premium');
    expect(html).toContain('Plan Pro ·');
    expect(html).toContain('8');
    expect(html).toContain('Plan Premium ·');
    expect(html).toContain('20');
  });

  it('shows discounted promo prices when referral discount is eligible and unused', () => {
    const html = renderDashboard({
      ...baseStore,
      referral_discount_eligible: 1,
      referral_discount_used: 0,
    });
    expect(html).toContain('5');
    expect(html).toContain('14');
  });

  it('hides upgrade buttons when already on Premium (999 products)', () => {
    const html = renderDashboard({
      ...baseStore,
      max_products: 999,
    });
    expect(html).not.toContain('Passer au Plan Pro ou Premium');
    expect(html).not.toContain('Passer au Plan Premium (Illimité)');
  });
});
