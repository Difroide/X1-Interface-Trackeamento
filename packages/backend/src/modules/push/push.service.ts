import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import * as webpush from 'web-push';
import { SupabaseService } from '../../shared/services/supabase.service';
import { SubscribePushDto } from './dto/push-subscription.dto';

export interface ApprovedSalePushInput {
  userId: string;
  workspaceId?: string | null;
  amount: number | string | null | undefined;
  currency?: string | null;
  productName?: string | null;
  saleId?: string | null;
}

interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

const PUSH_TIMEOUT_MS = 5_000;

export function formatSaleAmount(amount: number | string | null | undefined, currency?: string | null): string {
  const numeric = typeof amount === 'number' ? amount : Number(amount);
  const safeValue = Number.isFinite(numeric) ? numeric : 0;
  const code = (currency || 'BRL').trim().toUpperCase();

  try {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: /^[A-Z]{3}$/.test(code) ? code : 'BRL',
    }).format(safeValue);
  } catch {
    return `R$ ${safeValue.toFixed(2).replace('.', ',')}`;
  }
}

export function buildSalePushPayload(input: {
  workspaceName?: string | null;
  amount: number | string | null | undefined;
  currency?: string | null;
  saleId?: string | null;
}): PushPayload {
  const ws = input.workspaceName?.trim();
  const title = ws ? `Venda aprovada - ${ws}` : 'Venda aprovada';
  const body = formatSaleAmount(input.amount, input.currency);
  const tag = input.saleId ? `sale-${input.saleId}` : `sale-${Date.now()}`;
  return { title, body, url: '/sales', tag };
}

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private readonly publicKey: string | null;
  private readonly enabled: boolean;

  constructor(private readonly supabase: SupabaseService) {
    const pub = process.env.VAPID_PUBLIC_KEY?.trim() || '';
    const priv = process.env.VAPID_PRIVATE_KEY?.trim() || '';
    const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:admin@map20.local';

    if (pub && priv) {
      try {
        webpush.setVapidDetails(subject, pub, priv);
        this.publicKey = pub;
        this.enabled = true;
      } catch (err: any) {
        this.logger.warn(`Web Push desativado (chaves VAPID invalidas): ${err?.message}`);
        this.publicKey = null;
        this.enabled = false;
      }
    } else {
      this.publicKey = null;
      this.enabled = false;
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  async getConfig(userId: string): Promise<{ enabled: boolean; publicKey: string | null; devicesCount: number }> {
    let devicesCount = 0;
    try {
      const { data, error } = await this.supabase
        .getClient()
        .from('push_subscriptions')
        .select('id')
        .eq('user_id', userId);
      if (!error && Array.isArray(data)) {
        devicesCount = data.length;
      }
    } catch (err: any) {
      this.logger.warn(`Nao foi possivel contar assinaturas push: ${err?.message}`);
    }
    return {
      enabled: this.enabled,
      publicKey: this.publicKey,
      devicesCount,
    };
  }

  async subscribe(userId: string, dto: SubscribePushDto, userAgent?: string | null): Promise<{ ok: true }> {
    if (!this.enabled) {
      throw new ServiceUnavailableException('Notificacoes push nao configuradas no servidor (chaves VAPID ausentes).');
    }

    const { error } = await this.supabase
      .getClient()
      .from('push_subscriptions')
      .upsert(
        {
          user_id: userId,
          endpoint: dto.endpoint,
          p256dh: dto.keys.p256dh,
          auth: dto.keys.auth,
          user_agent: userAgent ? userAgent.slice(0, 300) : null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,endpoint' },
      );

    if (error) {
      throw new Error(error.message);
    }

    return { ok: true };
  }

  async unsubscribe(userId: string, endpoint: string): Promise<{ ok: true }> {
    const { error } = await this.supabase
      .getClient()
      .from('push_subscriptions')
      .delete()
      .eq('user_id', userId)
      .eq('endpoint', endpoint);

    if (error) {
      throw new Error(error.message);
    }

    return { ok: true };
  }

  async sendTest(userId: string): Promise<{ sent: number; failed: number }> {
    if (!this.enabled) {
      throw new ServiceUnavailableException('Notificacoes push nao configuradas no servidor (chaves VAPID ausentes).');
    }

    const payload: PushPayload = {
      title: 'Venda aprovada - Teste',
      body: formatSaleAmount(97, 'BRL'),
      url: '/sales',
      tag: `sale-test-${Date.now()}`,
    };

    return this.sendToUser(userId, payload);
  }

  /**
   * Notifica todos os aparelhos do usuario sobre uma venda nova aprovada,
   * independente da area (workspace). Nunca lanca: falha de push nao pode
   * interferir na gravacao da venda nem no envio a Meta CAPI.
   */
  async notifyApprovedSale(input: ApprovedSalePushInput): Promise<void> {
    if (!this.enabled || !input.userId) return;

    try {
      let workspaceName: string | null = null;
      if (input.workspaceId) {
        const { data } = await this.supabase
          .getClient()
          .from('workspaces')
          .select('name')
          .eq('id', input.workspaceId)
          .maybeSingle();
        workspaceName = data?.name ?? null;
      }

      const payload = buildSalePushPayload({
        workspaceName,
        amount: input.amount,
        currency: input.currency,
        saleId: input.saleId,
      });

      await this.sendToUser(input.userId, payload);
    } catch (err: any) {
      this.logger.warn(`Falha ao notificar venda ${input.saleId ?? ''}: ${err?.message}`);
    }
  }

  private async sendToUser(userId: string, payload: PushPayload): Promise<{ sent: number; failed: number }> {
    const { data: subs, error } = await this.supabase
      .getClient()
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('user_id', userId);

    if (error) {
      this.logger.warn(`Erro lendo push_subscriptions: ${error.message}`);
      return { sent: 0, failed: 0 };
    }

    if (!subs || subs.length === 0) {
      return { sent: 0, failed: 0 };
    }

    const serialized = JSON.stringify(payload);
    let sent = 0;
    let failed = 0;

    await Promise.all(
      subs.map(async (sub: { id: string; endpoint: string; p256dh: string; auth: string }) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            serialized,
            { timeout: PUSH_TIMEOUT_MS, TTL: 60 * 60 },
          );
          sent += 1;
        } catch (err: any) {
          failed += 1;
          const status = err?.statusCode;
          // 404 ou 410 significa assinatura expirada ou revogada pelo navegador.
          if (status === 404 || status === 410) {
            await this.supabase
              .getClient()
              .from('push_subscriptions')
              .delete()
              .eq('id', sub.id);
          } else {
            this.logger.warn(`Push falhou (${status ?? 'err'}): ${err?.message}`);
          }
        }
      }),
    );

    return { sent, failed };
  }
}