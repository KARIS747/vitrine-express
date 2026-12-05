import { afterEach, describe, expect, it, vi } from 'vitest';
import { dbService } from '../db';

describe('dbService GeniusPay payments', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('initMerchantPayment returns checkoutUrl and amount on success', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            success: true,
            transactionId: 'gptx_123',
            checkoutUrl: 'https://geniuspay.ci/checkout/SANDBOX_123',
            amount: 8000,
            promoApplied: false,
          }),
          { status: 200 },
        ),
      ),
    );

    const res = await dbService.initMerchantPayment('pro', 12);
    expect(res.success).toBe(true);
    expect(res.transactionId).toBe('gptx_123');
    expect(res.checkoutUrl).toBe('https://geniuspay.ci/checkout/SANDBOX_123');
    expect(res.amount).toBe(8000);
    expect(res.promoApplied).toBe(false);
  });

  it('initMerchantPayment returns server error message on failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ error: 'Montant invalide' }),
          { status: 400 },
        ),
      ),
    );

    const res = await dbService.initMerchantPayment('pro', 12);
    expect(res.success).toBe(false);
    expect(res.error).toBe('Montant invalide');
  });

  it('getMerchantPaymentStatus returns transaction when found and error on 404', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ success: true, transaction: { id: 'gptx_123', status: 'paid' } }),
            { status: 200 },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ error: 'Transaction introuvable' }),
            { status: 404 },
          ),
        ),
    );

    const ok = await dbService.getMerchantPaymentStatus('gptx_123');
    expect(ok.success).toBe(true);
    expect(ok.transaction.status).toBe('paid');

    const missing = await dbService.getMerchantPaymentStatus('gptx_unknown');
    expect(missing.success).toBe(false);
    expect(missing.error).toBe('Transaction introuvable');
  });
});
