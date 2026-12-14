import { PgClient } from '../pg-client';

describe('PgClient', () => {
  it('serializa arrays como JSON string ao chamar rpc (ex.: tracking_ingest p_events jsonb)', async () => {
    let capturedSql = '';
    let capturedParams: any[] = [];
    const pool = {
      query: async (sql: string, params: any[]) => {
        capturedSql = sql;
        capturedParams = params;
        return { rows: [{ tracking_ingest: 1 }], fields: [{ name: 'tracking_ingest' }] };
      },
    } as any;

    const client = new PgClient(pool);
    const events = [{ type: 'pageview', url: 'https://receitaslivres.shop/' }];
    const { data, error } = await client.rpc('tracking_ingest', {
      p_workspace_id: '5aa999c8-0a5d-403a-a12e-51293e0a7f6c',
      p_events: events,
    });

    expect(error).toBeNull();
    expect(data).toBe(1);
    expect(capturedSql).toContain('public."tracking_ingest"');
    expect(capturedParams[1]).toBe(JSON.stringify(events));
  });

  it('suporta alias:coluna->chave e alias:coluna->>chave no select (capi_events em /api/live)', async () => {
    let capturedSql = '';
    const pool = {
      query: async (sql: string) => {
        capturedSql = sql;
        return { rows: [], fields: [] };
      },
    } as any;

    const client = new PgClient(pool);
    const { error } = await client
      .from('capi_events')
      .select('id, custom_data:payload->custom_data, source_url:payload->>event_source_url')
      .eq('workspace_id', 'ws-1');

    expect(error).toBeNull();
    expect(capturedSql).toContain(`"payload"->'custom_data' AS "custom_data"`);
    expect(capturedSql).toContain(`"payload"->>'event_source_url' AS "source_url"`);
  });
});