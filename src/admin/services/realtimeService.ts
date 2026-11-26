import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseClient } from './supabaseClient';

/**
 * Publicação `supabase_realtime` habilitada pela migração `admin_panel_backend_infrastructure`
 * para `public.orders`, `public.whatsapp_conversations` e `public.whatsapp_messages`,
 * com políticas RLS restritas a usuários autenticados com `app_metadata.role` administrativo.
 */
export const REALTIME_PUBLICATION_READY = true;

export interface RealtimeOrderEvent {
  table: 'orders' | 'whatsapp_messages';
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  recordId: string;
  orderNumber?: number;
  status?: string;
  updatedAt?: string;
}

export interface RealtimeSubscriptionHandle {
  unsubscribe: () => void;
  active: boolean;
  reason?: string;
}

export function subscribeToOrderEvents(
  enabled: boolean,
  onEvent: (event: RealtimeOrderEvent) => void,
  onStatusChange?: (connected: boolean) => void
): RealtimeSubscriptionHandle {
  const client = getSupabaseClient();
  if (!client || !enabled) {
    onStatusChange?.(false);
    return {
      unsubscribe: () => {},
      active: false,
      reason: !client
        ? 'Supabase client não configurado no frontend.'
        : 'Sessão Supabase Auth necessária para canal Realtime autenticado.',
    };
  }

  const seenEventKeys = new Set<string>();
  const recordSeen = (key: string): boolean => {
    if (seenEventKeys.has(key)) return true;
    seenEventKeys.add(key);
    if (seenEventKeys.size > 400) {
      const oldest = seenEventKeys.values().next().value;
      if (oldest) seenEventKeys.delete(oldest);
    }
    return false;
  };

  const channel: RealtimeChannel = client
    .channel('martins-admin-live')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'orders' },
      (payload) => {
        const record = (payload.new ?? payload.old ?? {}) as Record<string, unknown>;
        const recordId = String(record.id ?? '');
        const updatedAt = String(record.updated_at ?? payload.commit_timestamp ?? '');
        const dedupKey = `orders:${payload.eventType}:${recordId}:${updatedAt}`;
        if (!recordId || recordSeen(dedupKey)) return;

        onEvent({
          table: 'orders',
          eventType: payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE',
          recordId,
          orderNumber:
            typeof record.order_number === 'number' ? record.order_number : undefined,
          status: typeof record.status === 'string' ? record.status : undefined,
          updatedAt,
        });
      }
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'whatsapp_messages' },
      (payload) => {
        const record = (payload.new ?? {}) as Record<string, unknown>;
        const recordId = String(record.id ?? '');
        const dedupKey = `wa:INSERT:${recordId}`;
        if (!recordId || recordSeen(dedupKey)) return;

        onEvent({
          table: 'whatsapp_messages',
          eventType: 'INSERT',
          recordId,
        });
      }
    )
    .subscribe((status) => {
      onStatusChange?.(status === 'SUBSCRIBED');
    });

  return {
    active: true,
    unsubscribe: () => {
      void client.removeChannel(channel);
      onStatusChange?.(false);
    },
  };
}
