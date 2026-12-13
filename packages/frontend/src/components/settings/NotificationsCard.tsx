import { useEffect, useState } from 'react';
import { Bell, BellOff, Loader2, Send, Smartphone } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { toast } from '@/hooks/use-toast';
import {
  fetchPushConfig,
  getCurrentSubscription,
  isIosDevice,
  isPushSupported,
  isStandaloneMode,
  PushConfigResponse,
  sendTestNotification,
  subscribeCurrentDevice,
  unsubscribeCurrentDevice,
} from '@/lib/pushNotifications';

export function NotificationsCard() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [config, setConfig] = useState<PushConfigResponse | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default');

  const supported = isPushSupported();
  const iosNeedsInstall = isIosDevice() && !isStandaloneMode();

  const refresh = async () => {
    setLoading(true);
    try {
      const cfg = await fetchPushConfig();
      setConfig(cfg);
      if (supported) {
        setPermission(Notification.permission);
        const sub = await getCurrentSubscription();
        setSubscribed(!!sub);
      } else {
        setPermission('unsupported');
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao carregar notificações',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggle = async () => {
    if (!config?.publicKey && !subscribed) return;
    setBusy(true);
    try {
      if (subscribed) {
        await unsubscribeCurrentDevice();
        setSubscribed(false);
        toast({ title: 'Notificações desativadas neste aparelho' });
      } else {
        await subscribeCurrentDevice(config!.publicKey!);
        setSubscribed(true);
        setPermission('granted');
        toast({ title: 'Notificações ativadas neste aparelho' });
      }
      const cfg = await fetchPushConfig();
      setConfig(cfg);
    } catch (err: any) {
      toast({
        title: 'Não foi possível atualizar as notificações',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await sendTestNotification();
      if (res.sent > 0) {
        toast({
          title: 'Notificação de teste enviada',
          description: `Entregue para ${res.sent} aparelho${res.sent > 1 ? 's' : ''}.`,
        });
      } else {
        toast({
          title: 'Nenhum aparelho recebeu o teste',
          description: 'Ative as notificações neste aparelho primeiro.',
          variant: 'destructive',
        });
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao enviar teste',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-accent-readable" strokeWidth={1.5} />
            <CardTitle>Notificações de vendas</CardTitle>
          </div>
          {!loading && (
            <span className="text-xs text-muted-foreground">
              {subscribed ? 'Ativo neste aparelho' : 'Desativado neste aparelho'}
            </span>
          )}
        </div>
        <CardDescription>
          Receba alertas no celular ou computador para vendas aprovadas de todas as áreas (ex.:{' '}
          <span className="text-foreground">Venda aprovada - Nome da área</span> e o valor abaixo).
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Verificando suporte...
          </div>
        ) : (
          <>
            {iosNeedsInstall && (
              <div className="flex items-start gap-2.5 rounded-lg border border-foreground/10 bg-foreground/[0.03] p-3 text-xs text-muted-foreground">
                <Smartphone className="h-4 w-4 shrink-0 mt-0.5 text-foreground" />
                <span>
                  No iPhone/iPad, instale o app primeiro: toque em <strong className="text-foreground">Compartilhar</strong>{' '}
                  → <strong className="text-foreground">Adicionar à Tela de Início</strong>, abra pelo ícone instalado e
                  ative aqui.
                </span>
              </div>
            )}

            {!supported && !iosNeedsInstall && (
              <p className="text-xs text-muted-foreground">
                Este navegador não suporta notificações Web Push. Use Chrome, Edge ou Safari (instalado na Tela de Início).
              </p>
            )}

            {supported && !config?.enabled && (
              <p className="text-xs text-muted-foreground">
                As notificações push ainda não foram habilitadas no servidor (faltam as chaves{' '}
                <code className="font-mono text-foreground">VAPID_PUBLIC_KEY</code> e{' '}
                <code className="font-mono text-foreground">VAPID_PRIVATE_KEY</code>).
              </p>
            )}

            {permission === 'denied' && (
              <p className="text-xs text-destructive">
                Permissão bloqueada pelo navegador. Libere as notificações nas configurações do site/aparelho e recarregue.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={handleToggle}
                disabled={busy || !supported || iosNeedsInstall || (!subscribed && !config?.enabled)}
                variant={subscribed ? 'outline' : 'default'}
              >
                {busy ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : subscribed ? (
                  <BellOff className="mr-2 h-4 w-4" />
                ) : (
                  <Bell className="mr-2 h-4 w-4" />
                )}
                {subscribed ? 'Desativar neste aparelho' : 'Ativar notificações neste aparelho'}
              </Button>

              {subscribed && config?.enabled && (
                <Button variant="secondary" onClick={handleTest} disabled={testing}>
                  {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                  Enviar teste
                </Button>
              )}
            </div>

            {config && config.devicesCount > 0 && (
              <p className="text-xs text-muted-foreground">
                {config.devicesCount} aparelho{config.devicesCount > 1 ? 's' : ''} inscrito
                {config.devicesCount > 1 ? 's' : ''} na sua conta.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}