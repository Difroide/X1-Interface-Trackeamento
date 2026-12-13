import * as webpush from 'web-push';
import { buildSalePushPayload, formatSaleAmount, PushService } from '../push.service';

jest.mock('web-push', () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn(),
}));

function makeSupabaseMock(overrides: {
  workspaceName?: string | null;
  subs?: Array<{ id: string; endpoint: string; p256dh: string; auth: string }>;
  onDelete?: (id: string) => void;
}) {
  const deleteCalls: string[] = [];
  const client = {
    from: (table: string) => {
      if (table === 'workspaces') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: overrides.workspaceName ? { name: overrides.workspaceName } : null,
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'push_subscriptions') {
        return {
          select: () => ({
            eq: async () => ({
              data: overrides.subs ?? [],
              error: null,
            }),
          }),
          delete: () => ({
            eq: (_col: string, val: string) => {
              deleteCalls.push(val);
              overrides.onDelete?.(val);
              return Promise.resolve({ error: null });
            },
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  };
  return { supabase: { getClient: () => client } as any, deleteCalls };
}

describe('PushService', () => {
  const prevPub = process.env.VAPID_PUBLIC_KEY;
  const prevPriv = process.env.VAPID_PRIVATE_KEY;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.VAPID_PUBLIC_KEY = 'test-pub-key';
    process.env.VAPID_PRIVATE_KEY = 'test-priv-key';
  });

  afterAll(() => {
    if (prevPub === undefined) delete process.env.VAPID_PUBLIC_KEY;
    else process.env.VAPID_PUBLIC_KEY = prevPub;
    if (prevPriv === undefined) delete process.env.VAPID_PRIVATE_KEY;
    else process.env.VAPID_PRIVATE_KEY = prevPriv;
  });

  it('formata titulo com workspace e valor abaixo', () => {
    const payload = buildSalePushPayload({
      workspaceName: '365 Receitas',
      amount: 18,
      currency: 'BRL',
      saleId: 's1',
    });

    expect(payload.title).toBe('Venda aprovada - 365 Receitas');
    expect(payload.body).toContain('18,00');
    expect(payload.url).toBe('/sales');
    expect(payload.tag).toBe('sale-s1');
  });

  it('usa titulo generico quando nao ha workspace', () => {
    const payload = buildSalePushPayload({ amount: '97.5', currency: 'BRL' });
    expect(payload.title).toBe('Venda aprovada');
    expect(payload.body).toContain('97,50');
  });

  it('formata moedas com fallback seguro', () => {
    expect(formatSaleAmount(10, 'BRL')).toContain('10,00');
    expect(formatSaleAmount(NaN, 'BRL')).toContain('0,00');
  });

  it('fica desativado sem chaves VAPID e nao dispara push', async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    const { supabase } = makeSupabaseMock({ subs: [] });
    const service = new PushService(supabase);

    expect(service.isEnabled()).toBe(false);
    await service.notifyApprovedSale({ userId: 'u1', workspaceId: 'w1', amount: 10 });
    expect(webpush.sendNotification).not.toHaveBeenCalled();
  });

  it('envia push para todos os aparelhos do usuario e remove assinaturas 410 expiradas', async () => {
    const { supabase, deleteCalls } = makeSupabaseMock({
      workspaceName: 'Oferta X1',
      subs: [
        { id: 'sub-ok', endpoint: 'https://push.example/ok', p256dh: 'p1', auth: 'a1' },
        { id: 'sub-gone', endpoint: 'https://push.example/gone', p256dh: 'p2', auth: 'a2' },
      ],
    });

    (webpush.sendNotification as jest.Mock).mockImplementation(async (sub: { endpoint: string }) => {
      if (sub.endpoint.endsWith('/gone')) {
        const err: any = new Error('Gone');
        err.statusCode = 410;
        throw err;
      }
      return { statusCode: 201 };
    });

    const service = new PushService(supabase);
    await service.notifyApprovedSale({
      userId: 'u1',
      workspaceId: 'w1',
      amount: 18,
      currency: 'BRL',
      saleId: 'sale-123',
    });

    expect(webpush.sendNotification).toHaveBeenCalledTimes(2);
    const firstPayload = JSON.parse((webpush.sendNotification as jest.Mock).mock.calls[0][1]);
    expect(firstPayload.title).toBe('Venda aprovada - Oferta X1');
    expect(firstPayload.body).toContain('18,00');
    expect(deleteCalls).toEqual(['sub-gone']);
  });
});