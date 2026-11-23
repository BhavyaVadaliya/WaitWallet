import { appConfig } from '@/constants/config';
import { getSupabase } from '@/lib/supabase';
import type { GroupInvitationRow, GroupRole, GroupRow } from '@/types/database';
import type { AuthorSummary, GroupWithMeta } from '@/types/models';

const PROFILE_SUMMARY = 'id, username, display_name, avatar_url' as const;

/** Groups the signed-in user belongs to, with their role in each. */
export async function fetchMyGroups(userId: string): Promise<GroupWithMeta[]> {
  const { data, error } = await getSupabase()
    .from('group_members')
    .select(`role, joined_at, group:groups (*)`)
    .eq('user_id', userId)
    .order('joined_at', { ascending: false });

  if (error) throw error;

  return (data ?? []).flatMap<GroupWithMeta>((row) => {
    const group = row.group as GroupRow | null;
    // A membership row whose group is hidden by RLS yields no group.
    return group ? [{ ...group, myRole: row.role }] : [];
  });
}

export async function fetchGroup(
  groupId: string,
  viewerId: string | null,
): Promise<GroupWithMeta | null> {
  const supabase = getSupabase();

  const { data, error } = await supabase.from('groups').select('*').eq('id', groupId).maybeSingle();

  if (error) throw error;
  if (!data) return null;

  let myRole: GroupRole | null = null;
  if (viewerId) {
    const { data: membership } = await supabase
      .from('group_members')
      .select('role')
      .eq('group_id', groupId)
      .eq('user_id', viewerId)
      .maybeSingle();
    myRole = membership?.role ?? null;
  }

  return { ...data, myRole };
}

export async function fetchGroupMembers(groupId: string) {
  const { data, error } = await getSupabase()
    .from('group_members')
    .select(`group_id, user_id, role, joined_at, profile:profiles (${PROFILE_SUMMARY})`)
    .eq('group_id', groupId)
    .order('joined_at', { ascending: true });

  if (error) throw error;

  return (data ?? []).map((row) => ({
    ...row,
    profile: row.profile as unknown as AuthorSummary | null,
  }));
}

/**
 * Creating a group goes through the RPC so the owner membership row is
 * created in the same transaction as the group itself. A group with no
 * owner would be unmanageable.
 */
export async function createGroup(params: {
  name: string;
  description?: string;
  isPrivate: boolean;
}): Promise<GroupRow> {
  const { data, error } = await getSupabase().rpc('create_group', {
    p_name: params.name.trim(),
    p_description: params.description?.trim() || null,
    p_is_private: params.isPrivate,
  });

  if (error) throw error;
  return data as unknown as GroupRow;
}

export async function updateGroup(
  groupId: string,
  patch: Partial<
    Pick<GroupRow, 'name' | 'description' | 'is_private' | 'members_can_invite' | 'avatar_path'>
  >,
): Promise<GroupRow> {
  const { data, error } = await getSupabase()
    .from('groups')
    .update(patch)
    .eq('id', groupId)
    .select('*')
    .single();

  if (error) throw error;
  return data;
}

export async function deleteGroup(groupId: string): Promise<void> {
  const { data, error } = await getSupabase()
    .from('groups')
    .delete()
    .eq('id', groupId)
    .select('id');

  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('That group could not be deleted. Only its owner can do that.');
  }
}

/**
 * Creates an invitation and returns it, including the bearer token.
 *
 * Pass `inviteeId` to issue a targeted invite that only that person can
 * redeem; omit it for a shareable link with a use limit.
 */
export async function createInvitation(params: {
  groupId: string;
  inviteeId?: string | null;
  maxUses?: number;
  validDays?: number;
}): Promise<GroupInvitationRow> {
  const { data, error } = await getSupabase().rpc('create_group_invitation', {
    p_group_id: params.groupId,
    p_invitee: params.inviteeId ?? null,
    p_max_uses: params.maxUses ?? 1,
    p_valid_days: params.validDays ?? 14,
  });

  if (error) throw error;
  return data as unknown as GroupInvitationRow;
}

export function invitationLink(token: string): string {
  return `${appConfig.appUrl}/join/${token}`;
}

/** Redeems an invite token. The only way to join a private group. */
export async function acceptInvitation(token: string): Promise<GroupRow> {
  const { data, error } = await getSupabase().rpc('accept_group_invitation', {
    p_token: token.trim(),
  });

  if (error) throw error;
  return data as unknown as GroupRow;
}

export async function fetchGroupInvitations(groupId: string): Promise<GroupInvitationRow[]> {
  const { data, error } = await getSupabase()
    .from('group_invitations')
    .select('*')
    .eq('group_id', groupId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data ?? [];
}

/** Pending invitations addressed to the signed-in user. */
export async function fetchMyInvitations(userId: string) {
  const { data, error } = await getSupabase()
    .from('group_invitations')
    .select(
      `*,
       group:groups (id, name, description, members_count, avatar_path),
       inviter:profiles!group_invitations_inviter_id_fkey (${PROFILE_SUMMARY})`,
    )
    .eq('invitee_id', userId)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data ?? [];
}

export async function revokeInvitation(invitationId: string): Promise<void> {
  const { data, error } = await getSupabase()
    .from('group_invitations')
    .update({ status: 'revoked' })
    .eq('id', invitationId)
    .select('id');

  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('That invitation could not be revoked. You may not manage this group.');
  }
}

export async function declineInvitation(invitationId: string): Promise<void> {
  const { data, error } = await getSupabase()
    .from('group_invitations')
    .update({ status: 'declined' })
    .eq('id', invitationId)
    .select('id');

  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('That invitation could not be declined. It may have expired.');
  }
}

export async function changeMemberRole(
  groupId: string,
  userId: string,
  role: GroupRole,
): Promise<void> {
  const { data, error } = await getSupabase()
    .from('group_members')
    .update({ role })
    .eq('group_id', groupId)
    .eq('user_id', userId)
    .select('user_id');

  if (error) throw error;

  // Worth being strict about: a manager who is told "role changed" when
  // the policy refused would believe someone had been demoted.
  if (!data || data.length === 0) {
    throw new Error('That role could not be changed. You may not manage this group.');
  }
}

/**
 * Removes a member, or leaves the group when userId is the caller.
 *
 * The owner cannot be removed: a database trigger rejects it, and the
 * resulting message tells the user to transfer ownership first.
 */
export async function removeMember(groupId: string, userId: string): Promise<void> {
  const { data, error } = await getSupabase()
    .from('group_members')
    .delete()
    .eq('group_id', groupId)
    .eq('user_id', userId)
    .select('user_id');

  if (error) throw error;

  // The owner rule lives in the DELETE policy (migration 0020), and a
  // policy refuses by matching no rows rather than raising. Without
  // this check the caller would see a silent success and the member
  // would still be there.
  if (!data || data.length === 0) {
    throw new Error(
      'That member could not be removed. The group owner cannot be removed — transfer ownership first.',
    );
  }
}

export async function transferOwnership(groupId: string, newOwnerId: string): Promise<void> {
  const { error } = await getSupabase().rpc('transfer_group_ownership', {
    p_group_id: groupId,
    p_new_owner: newOwnerId,
  });

  if (error) throw error;
}
