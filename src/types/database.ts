/**
 * Typed contract for the Supabase schema.
 *
 * Hand-maintained to match supabase/migrations. If you change a
 * migration, change this file in the same commit - `npm run typecheck`
 * is what stops the two drifting apart.
 *
 * You can also regenerate it instead:
 *   npx supabase gen types typescript --project-id <ref> > src/types/database.ts
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type AppRole = 'super_admin' | 'moderator' | 'analyst';
export type RequestVisibility = 'public' | 'followers' | 'group';
export type RequestStatus = 'open' | 'closed' | 'decided';
export type DecisionOutcome = 'purchased' | 'not_purchased' | 'considering';
export type UrgencyLevel = 'low' | 'medium' | 'high';
export type VoteChoice = 'buy' | 'wait';
export type GroupRole = 'owner' | 'admin' | 'member';
export type InvitationStatus = 'pending' | 'accepted' | 'declined' | 'revoked' | 'expired';
export type ModerationStatus = 'visible' | 'flagged' | 'hidden' | 'removed';
export type ReportTarget = 'request' | 'comment' | 'profile' | 'group';
export type ReportStatus = 'pending' | 'reviewing' | 'resolved' | 'dismissed';
export type ProfileVisibility = 'public' | 'followers' | 'private';
export type NotificationType =
  | 'vote'
  | 'comment'
  | 'reply'
  | 'comment_like'
  | 'follow'
  | 'group_invite'
  | 'group_update'
  | 'voting_closed'
  | 'achievement'
  | 'system';

/** Columns the database fills in for us on insert. */
type Generated = 'id' | 'created_at' | 'updated_at';

export type ProfileRow = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  country_code: string | null;
  default_currency: string;
  visibility: ProfileVisibility;
  moderation: ModerationStatus;
  is_suspended: boolean;
  suspended_until: string | null;
  onboarding_done: boolean;
  followers_count: number;
  following_count: number;
  requests_count: number;
  votes_count: number;
  reputation: number;
  created_at: string;
  updated_at: string;
};

export type UserPreferencesRow = {
  user_id: string;
  theme: 'system' | 'light' | 'dark';
  language: string;
  currency: string;
  blind_voting_default: boolean;
  show_spending_insights: boolean;
  allow_strangers_vote: boolean;
  haptics_enabled: boolean;
  created_at: string;
  updated_at: string;
};

export type CategoryRow = {
  id: string;
  slug: string;
  name: string;
  emoji: string;
  color: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type PurchaseRequestRow = {
  id: string;
  author_id: string;
  title: string;
  description: string | null;
  price: number;
  currency: string;
  budget: number | null;
  category_id: string | null;
  reason: string;
  current_alternative: string | null;
  urgency: UrgencyLevel;
  visibility: RequestVisibility;
  group_id: string | null;
  blind_voting: boolean;
  status: RequestStatus;
  moderation: ModerationStatus;
  decision: DecisionOutcome | null;
  decided_at: string | null;
  decision_note: string | null;
  closes_at: string;
  buy_votes: number;
  wait_votes: number;
  comments_count: number;
  saves_count: number;
  views_count: number;
  created_at: string;
  updated_at: string;
};

export type PurchaseImageRow = {
  id: string;
  request_id: string;
  storage_path: string;
  width: number | null;
  height: number | null;
  sort_order: number;
  created_at: string;
};

export type PurchaseAlternativeRow = {
  id: string;
  request_id: string;
  suggested_by: string | null;
  title: string;
  url: string | null;
  price: number | null;
  currency: string | null;
  note: string | null;
  upvotes: number;
  moderation: ModerationStatus;
  created_at: string;
  updated_at: string;
};

export type VoteRow = {
  request_id: string;
  voter_id: string;
  choice: VoteChoice;
  reason: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * The running tally of a blind request while it is still open.
 *
 * RLS decides whether a row comes back at all: a viewer who may not yet
 * see the result simply receives nothing. That is why the client never
 * re-implements the blind-voting rule - it reads whatever the database
 * was willing to hand over. See migration 0022.
 */
export type BlindTallyRow = {
  request_id: string;
  buy_votes: number;
  wait_votes: number;
  updated_at: string;
};

export type CommentRow = {
  id: string;
  request_id: string;
  author_id: string;
  parent_id: string | null;
  body: string;
  likes_count: number;
  replies_count: number;
  moderation: ModerationStatus;
  edited_at: string | null;
  created_at: string;
  updated_at: string;
};

export type AlternativeUpvoteRow = {
  alternative_id: string;
  user_id: string;
  created_at: string;
};

export type CommentLikeRow = {
  comment_id: string;
  user_id: string;
  created_at: string;
};

export type SavedRequestRow = {
  user_id: string;
  request_id: string;
  note: string | null;
  created_at: string;
};

export type FollowRow = {
  follower_id: string;
  followee_id: string;
  created_at: string;
};

export type BlockRow = {
  blocker_id: string;
  blocked_id: string;
  reason: string | null;
  created_at: string;
};

export type GroupRow = {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  avatar_path: string | null;
  is_private: boolean;
  members_can_invite: boolean;
  members_count: number;
  created_at: string;
  updated_at: string;
};

export type GroupMemberRow = {
  group_id: string;
  user_id: string;
  role: GroupRole;
  joined_at: string;
};

export type GroupInvitationRow = {
  id: string;
  group_id: string;
  inviter_id: string;
  invitee_id: string | null;
  token: string;
  status: InvitationStatus;
  max_uses: number;
  uses: number;
  expires_at: string;
  created_at: string;
  updated_at: string;
};

export type NotificationRow = {
  id: string;
  user_id: string;
  actor_id: string | null;
  type: NotificationType;
  title: string;
  body: string | null;
  payload: Json;
  request_id: string | null;
  comment_id: string | null;
  group_id: string | null;
  read_at: string | null;
  created_at: string;
};

export type NotificationPreferencesRow = {
  user_id: string;
  push_enabled: boolean;
  on_vote: boolean;
  on_comment: boolean;
  on_reply: boolean;
  on_comment_like: boolean;
  on_follow: boolean;
  on_group_invite: boolean;
  on_group_update: boolean;
  on_voting_closed: boolean;
  on_achievement: boolean;
  quiet_hours_start: number | null;
  quiet_hours_end: number | null;
  created_at: string;
  updated_at: string;
};

export type UserDeviceRow = {
  id: string;
  user_id: string;
  push_token: string;
  platform: 'ios' | 'android' | 'web';
  provider: 'expo' | 'fcm' | 'apns';
  device_name: string | null;
  last_seen_at: string;
  created_at: string;
};

export type PriceGameRow = {
  id: string;
  title: string;
  image_url: string | null;
  category_id: string | null;
  actual_price: number;
  currency: string;
  hint: string | null;
  difficulty: number;
  is_active: boolean;
  source_note: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type GameScoreRow = {
  id: string;
  user_id: string;
  score: number;
  rounds_played: number;
  accuracy: number | null;
  rounds: Json;
  played_on: string;
  is_daily: boolean;
  created_at: string;
};

export type AchievementRow = {
  id: string;
  code: string;
  name: string;
  description: string;
  emoji: string;
  rule: Json;
  points: number;
  is_active: boolean;
  sort_order: number;
  created_at: string;
};

export type UserAchievementRow = {
  user_id: string;
  achievement_id: string;
  unlocked_at: string;
  progress: number;
};

export type ReportRow = {
  id: string;
  reporter_id: string | null;
  target_type: ReportTarget;
  target_id: string;
  reason_code: string;
  details: string | null;
  status: ReportStatus;
  handled_by: string | null;
  handled_at: string | null;
  resolution_note: string | null;
  created_at: string;
  updated_at: string;
};

export type ModerationActionRow = {
  id: string;
  moderator_id: string | null;
  report_id: string | null;
  target_type: ReportTarget;
  target_id: string;
  action: string;
  note: string | null;
  created_at: string;
};

export type AppSettingRow = {
  key: string;
  value: Json;
  description: string | null;
  is_public: boolean;
  updated_by: string | null;
  updated_at: string;
};

export type AuditLogRow = {
  id: number;
  actor_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Json;
  ip_address: string | null;
  created_at: string;
};

export type UserRoleRow = {
  user_id: string;
  role: AppRole;
  granted_by: string | null;
  granted_at: string;
};

/** Shape returned by the cast_vote RPC. */
export type CastVoteResult = {
  request_id: string;
  buy_votes: number;
  wait_votes: number;
  total_votes: number;
  my_choice: VoteChoice;
  changed: boolean;
};

export type RetractVoteResult = {
  buy_votes: number;
  wait_votes: number;
  total_votes: number;
};

/**
 * One foreign key, in the shape PostgREST's type inference expects.
 * Embedded selects (`author:profiles!fk (...)`) are only typed when the
 * matching relationship is declared here.
 */
type Rel<
  Name extends string,
  Columns extends readonly string[],
  Referenced extends string,
  OneToOne extends boolean = false,
> = {
  foreignKeyName: Name;
  columns: Columns;
  isOneToOne: OneToOne;
  referencedRelation: Referenced;
  referencedColumns: ['id'];
};

type TableDef<
  Row,
  OptionalOnInsert extends keyof Row = never,
  Relationships extends readonly unknown[] = [],
> = {
  Row: Row;
  Insert: Omit<Row, OptionalOnInsert> & Partial<Pick<Row, OptionalOnInsert>>;
  Update: Partial<Row>;
  Relationships: Relationships;
};

type ProfileFk<Name extends string, Column extends string> = Rel<Name, [Column], 'profiles'>;

export type Database = {
  public: {
    Tables: {
      profiles: TableDef<ProfileRow, Exclude<keyof ProfileRow, 'id' | 'username'>>;
      user_preferences: TableDef<UserPreferencesRow, Exclude<keyof UserPreferencesRow, 'user_id'>>;
      categories: TableDef<CategoryRow, Generated | 'emoji' | 'color' | 'sort_order' | 'is_active'>;
      purchase_requests: TableDef<
        PurchaseRequestRow,
        | Generated
        | 'description'
        | 'budget'
        | 'category_id'
        | 'current_alternative'
        | 'urgency'
        | 'visibility'
        | 'group_id'
        | 'blind_voting'
        | 'status'
        | 'moderation'
        | 'decision'
        | 'decided_at'
        | 'decision_note'
        | 'buy_votes'
        | 'wait_votes'
        | 'comments_count'
        | 'saves_count'
        | 'views_count',
        [
          ProfileFk<'purchase_requests_author_id_fkey', 'author_id'>,
          Rel<'purchase_requests_category_id_fkey', ['category_id'], 'categories'>,
          Rel<'purchase_requests_group_id_fkey', ['group_id'], 'groups'>,
        ]
      >;
      purchase_images: TableDef<
        PurchaseImageRow,
        'id' | 'created_at' | 'width' | 'height' | 'sort_order',
        [Rel<'purchase_images_request_id_fkey', ['request_id'], 'purchase_requests'>]
      >;
      purchase_alternatives: TableDef<
        PurchaseAlternativeRow,
        | Generated
        | 'suggested_by'
        | 'url'
        | 'price'
        | 'currency'
        | 'note'
        | 'upvotes'
        | 'moderation',
        [
          Rel<'purchase_alternatives_request_id_fkey', ['request_id'], 'purchase_requests'>,
          ProfileFk<'purchase_alternatives_suggested_by_fkey', 'suggested_by'>,
        ]
      >;
      blind_tallies: TableDef<
        BlindTallyRow,
        'buy_votes' | 'wait_votes' | 'updated_at',
        [Rel<'blind_tallies_request_id_fkey', ['request_id'], 'purchase_requests', true>]
      >;
      votes: TableDef<
        VoteRow,
        'created_at' | 'updated_at' | 'reason',
        [
          Rel<'votes_request_id_fkey', ['request_id'], 'purchase_requests'>,
          ProfileFk<'votes_voter_id_fkey', 'voter_id'>,
        ]
      >;
      comments: TableDef<
        CommentRow,
        Generated | 'parent_id' | 'likes_count' | 'replies_count' | 'moderation' | 'edited_at',
        [
          Rel<'comments_request_id_fkey', ['request_id'], 'purchase_requests'>,
          ProfileFk<'comments_author_id_fkey', 'author_id'>,
          Rel<'comments_parent_id_fkey', ['parent_id'], 'comments'>,
        ]
      >;
      alternative_upvotes: TableDef<
        AlternativeUpvoteRow,
        'created_at',
        [
          Rel<
            'alternative_upvotes_alternative_id_fkey',
            ['alternative_id'],
            'purchase_alternatives'
          >,
          ProfileFk<'alternative_upvotes_user_id_fkey', 'user_id'>,
        ]
      >;
      comment_likes: TableDef<
        CommentLikeRow,
        'created_at',
        [
          Rel<'comment_likes_comment_id_fkey', ['comment_id'], 'comments'>,
          ProfileFk<'comment_likes_user_id_fkey', 'user_id'>,
        ]
      >;
      saved_requests: TableDef<
        SavedRequestRow,
        'created_at' | 'note',
        [
          Rel<'saved_requests_request_id_fkey', ['request_id'], 'purchase_requests'>,
          ProfileFk<'saved_requests_user_id_fkey', 'user_id'>,
        ]
      >;
      follows: TableDef<
        FollowRow,
        'created_at',
        [
          ProfileFk<'follows_follower_id_fkey', 'follower_id'>,
          ProfileFk<'follows_followee_id_fkey', 'followee_id'>,
        ]
      >;
      blocks: TableDef<
        BlockRow,
        'created_at' | 'reason',
        [
          ProfileFk<'blocks_blocker_id_fkey', 'blocker_id'>,
          ProfileFk<'blocks_blocked_id_fkey', 'blocked_id'>,
        ]
      >;
      groups: TableDef<
        GroupRow,
        | Generated
        | 'description'
        | 'avatar_path'
        | 'is_private'
        | 'members_can_invite'
        | 'members_count'
      >;
      group_members: TableDef<
        GroupMemberRow,
        'joined_at' | 'role',
        [
          Rel<'group_members_group_id_fkey', ['group_id'], 'groups'>,
          ProfileFk<'group_members_user_id_fkey', 'user_id'>,
        ]
      >;
      group_invitations: TableDef<
        GroupInvitationRow,
        Generated | 'invitee_id' | 'token' | 'status' | 'max_uses' | 'uses' | 'expires_at',
        [
          Rel<'group_invitations_group_id_fkey', ['group_id'], 'groups'>,
          ProfileFk<'group_invitations_inviter_id_fkey', 'inviter_id'>,
          ProfileFk<'group_invitations_invitee_id_fkey', 'invitee_id'>,
        ]
      >;
      notifications: TableDef<
        NotificationRow,
        | 'id'
        | 'created_at'
        | 'actor_id'
        | 'body'
        | 'payload'
        | 'request_id'
        | 'comment_id'
        | 'group_id'
        | 'read_at',
        [
          ProfileFk<'notifications_user_id_fkey', 'user_id'>,
          ProfileFk<'notifications_actor_id_fkey', 'actor_id'>,
          Rel<'notifications_request_id_fkey', ['request_id'], 'purchase_requests'>,
          Rel<'notifications_comment_id_fkey', ['comment_id'], 'comments'>,
          Rel<'notifications_group_id_fkey', ['group_id'], 'groups'>,
        ]
      >;
      notification_preferences: TableDef<
        NotificationPreferencesRow,
        Exclude<keyof NotificationPreferencesRow, 'user_id'>
      >;
      user_devices: TableDef<
        UserDeviceRow,
        'id' | 'created_at' | 'last_seen_at' | 'device_name' | 'provider'
      >;
      price_games: TableDef<
        PriceGameRow,
        | Generated
        | 'image_url'
        | 'category_id'
        | 'currency'
        | 'hint'
        | 'difficulty'
        | 'is_active'
        | 'source_note'
        | 'created_by'
      >;
      game_scores: TableDef<
        GameScoreRow,
        'id' | 'created_at' | 'accuracy' | 'rounds' | 'played_on' | 'is_daily' | 'rounds_played',
        [ProfileFk<'game_scores_user_id_fkey', 'user_id'>]
      >;
      achievements: TableDef<
        AchievementRow,
        'id' | 'created_at' | 'emoji' | 'rule' | 'points' | 'is_active' | 'sort_order'
      >;
      user_achievements: TableDef<UserAchievementRow, 'unlocked_at' | 'progress'>;
      reports: TableDef<
        ReportRow,
        | Generated
        | 'reporter_id'
        | 'details'
        | 'status'
        | 'handled_by'
        | 'handled_at'
        | 'resolution_note'
      >;
      moderation_actions: TableDef<
        ModerationActionRow,
        'id' | 'created_at' | 'moderator_id' | 'report_id' | 'note'
      >;
      app_settings: TableDef<
        AppSettingRow,
        'updated_at' | 'updated_by' | 'description' | 'is_public'
      >;
      audit_logs: TableDef<
        AuditLogRow,
        'id' | 'created_at' | 'actor_id' | 'entity_type' | 'entity_id' | 'metadata' | 'ip_address'
      >;
      user_roles: TableDef<UserRoleRow, 'granted_at' | 'granted_by'>;
    };
    // Note the `[_ in never]: never` form rather than Record<string, never>.
    // supabase-js constrains each schema to GenericSchema, whose Views
    // must be Record<string, GenericView>. `never` does not satisfy
    // GenericView, so Record<string, never> silently fails the
    // constraint and every query degrades to `never`.
    Views: { [_ in never]: never };
    Functions: {
      cast_vote: {
        Args: { p_request_id: string; p_choice: VoteChoice; p_reason?: string | null };
        Returns: CastVoteResult[];
      };
      retract_vote: {
        Args: { p_request_id: string };
        Returns: RetractVoteResult[];
      };
      record_decision: {
        Args: { p_request_id: string; p_decision: DecisionOutcome; p_note?: string | null };
        Returns: PurchaseRequestRow;
      };
      close_expired_requests: { Args: Record<string, never>; Returns: number };
      create_group: {
        Args: { p_name: string; p_description?: string | null; p_is_private?: boolean };
        Returns: GroupRow;
      };
      create_group_invitation: {
        Args: {
          p_group_id: string;
          p_invitee?: string | null;
          p_max_uses?: number;
          p_valid_days?: number;
        };
        Returns: GroupInvitationRow;
      };
      accept_group_invitation: { Args: { p_token: string }; Returns: GroupRow };
      transfer_group_ownership: {
        Args: { p_group_id: string; p_new_owner: string };
        Returns: undefined;
      };
      submit_game_run: {
        Args: { p_rounds: Json; p_is_daily?: boolean };
        Returns: GameScoreRow;
      };
      grant_role: { Args: { p_user: string; p_role: AppRole }; Returns: undefined };
      revoke_role: { Args: { p_user: string; p_role: AppRole }; Returns: undefined };
      delete_account: { Args: Record<string, never>; Returns: undefined };
      moderate_content: {
        Args: {
          p_target_type: ReportTarget;
          p_target_id: string;
          p_action: string;
          p_note?: string | null;
          p_report_id?: string | null;
        };
        Returns: undefined;
      };
      achievement_metrics: { Args: { p_user?: string }; Returns: Json };
      send_test_notification: {
        Args: { p_title: string; p_body?: string | null };
        Returns: NotificationRow;
      };
      evaluate_achievements: { Args: Record<string, never>; Returns: AchievementRow[] };
      is_admin: { Args: { p_user?: string }; Returns: boolean };
      is_super_admin: { Args: { p_user?: string }; Returns: boolean };
      can_view_request: { Args: { p_request: string; p_user?: string }; Returns: boolean };
      can_vote_on_request: { Args: { p_request: string; p_user?: string }; Returns: boolean };
    };
    Enums: {
      app_role: AppRole;
      request_visibility: RequestVisibility;
      request_status: RequestStatus;
      decision_outcome: DecisionOutcome;
      urgency_level: UrgencyLevel;
      vote_choice: VoteChoice;
      group_role: GroupRole;
      invitation_status: InvitationStatus;
      moderation_status: ModerationStatus;
      report_target: ReportTarget;
      report_status: ReportStatus;
      notification_type: NotificationType;
      profile_visibility: ProfileVisibility;
    };
    CompositeTypes: { [_ in never]: never };
  };
};
