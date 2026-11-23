import { appConfig } from '@/constants/config';
import { getSupabase } from '@/lib/supabase';
import type { NotificationPreferencesRow } from '@/types/database';
import type { NotificationWithActor, Page } from '@/types/models';

const PAGE_SIZE = appConfig.limits.notificationsPageSize;

export async function fetchNotifications(
  userId: string,
  page: number,
): Promise<Page<NotificationWithActor>> {
  const from = page * PAGE_SIZE;

  const { data, error } = await getSupabase()
    .from('notifications')
    .select(
      `*, actor:profiles!notifications_actor_id_fkey (id, username, display_name, avatar_url)`,
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .range(from, from + PAGE_SIZE - 1);

  if (error) throw error;

  const items = (data as NotificationWithActor[] | null) ?? [];
  return { items, nextPage: items.length === PAGE_SIZE ? page + 1 : null };
}

/**
 * Unread count for the bell badge.
 *
 * `head: true` asks PostgREST for the count without the rows, so the
 * badge costs one cheap query even when the inbox is large.
 */
export async function fetchUnreadCount(userId: string): Promise<number> {
  const { count, error } = await getSupabase()
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('read_at', null);

  if (error) throw error;
  return count ?? 0;
}

export async function markNotificationRead(id: string): Promise<void> {
  const { error } = await getSupabase()
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', id)
    .is('read_at', null);

  if (error) throw error;
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const { error } = await getSupabase()
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .is('read_at', null);

  if (error) throw error;
}

export async function deleteNotification(id: string): Promise<void> {
  const { error } = await getSupabase().from('notifications').delete().eq('id', id);
  if (error) throw error;
}

export async function fetchNotificationPreferences(
  userId: string,
): Promise<NotificationPreferencesRow | null> {
  const { data, error } = await getSupabase()
    .from('notification_preferences')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  return data ?? null;
}

export async function updateNotificationPreferences(
  userId: string,
  patch: Partial<Omit<NotificationPreferencesRow, 'user_id' | 'created_at' | 'updated_at'>>,
): Promise<NotificationPreferencesRow> {
  const { data, error } = await getSupabase()
    .from('notification_preferences')
    .upsert({ user_id: userId, ...patch }, { onConflict: 'user_id' })
    .select('*')
    .single();

  if (error) throw error;
  return data;
}

/**
 * Stores an Expo push token for this device.
 *
 * Entirely optional. Nothing in the app waits on this, and a failure
 * here is logged rather than surfaced - in-app notifications continue
 * to work regardless.
 */
export async function registerPushToken(params: {
  userId: string;
  token: string;
  platform: 'ios' | 'android' | 'web';
  deviceName?: string | null;
}): Promise<void> {
  const { error } = await getSupabase()
    .from('user_devices')
    .upsert(
      {
        user_id: params.userId,
        push_token: params.token,
        platform: params.platform,
        provider: 'expo',
        device_name: params.deviceName ?? null,
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: 'push_token' },
    );

  if (error) console.warn('[waitwallet] push token not stored:', error.message);
}

export async function removePushToken(token: string): Promise<void> {
  await getSupabase().from('user_devices').delete().eq('push_token', token);
}
