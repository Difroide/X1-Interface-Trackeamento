import { IntegrationsService } from '../integrations.service';

describe('IntegrationsService.saveCheckoutIntegration', () => {
  it('remove id e campos undefined no insert para o Postgres usar DEFAULT gen_random_uuid() e DEFAULT true', async () => {
    let inserted: Record<string, any> | null = null;
    const supabase = {
      getClient: () => ({
        from: () => ({
          insert: (row: Record<string, any>) => {
            inserted = row;
            return {
              select: () => ({
                single: async () => ({ data: { id: 'gen-uuid', ...row }, error: null }),
              }),
            };
          },
        }),
      }),
    } as any;

    const svc = new IntegrationsService(supabase);
    const dtoLike = {
      id: undefined,
      platform: 'wiapy',
      name: '365 Receitas - Chef Olivia',
      webhook_url: 'https://map20.77-216-170-128.sslip.io/api/webhooks/wiapy',
      webhook_secret: 'tok_123',
      workspace_id: '5aa999c8-0a5d-403a-a12e-51293e0a7f6c',
      is_active: undefined,
      use_commission_value: false,
    };

    const res = await svc.saveCheckoutIntegration('user-1', dtoLike);
    expect(res.id).toBe('gen-uuid');
    expect(inserted).not.toBeNull();
    expect(Object.prototype.hasOwnProperty.call(inserted, 'id')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(inserted, 'is_active')).toBe(false);
    expect(inserted).toEqual({
      platform: 'wiapy',
      name: '365 Receitas - Chef Olivia',
      webhook_url: 'https://map20.77-216-170-128.sslip.io/api/webhooks/wiapy',
      webhook_secret: 'tok_123',
      workspace_id: '5aa999c8-0a5d-403a-a12e-51293e0a7f6c',
      use_commission_value: false,
      user_id: 'user-1',
    });
  });

  it('remove campos undefined no update mantendo id no filtro', async () => {
    let patched: Record<string, any> | null = null;
    const supabase = {
      getClient: () => ({
        from: () => ({
          update: (u: Record<string, any>) => {
            patched = u;
            return {
              eq: () => ({
                eq: () => ({
                  select: () => ({
                    single: async () => ({ data: { id: 'int-1', ...u }, error: null }),
                  }),
                }),
              }),
            };
          },
        }),
      }),
    } as any;

    const svc = new IntegrationsService(supabase);
    await svc.saveCheckoutIntegration('user-1', {
      id: 'int-1',
      platform: 'wiapy',
      name: 'Novo nome',
      is_active: undefined,
    });
    expect(patched).toEqual({ platform: 'wiapy', name: 'Novo nome' });
  });
});