import type {
  CategoryRow,
  CommentRow,
  GroupMemberRow,
  GroupRow,
  NotificationRow,
  ProfileRow,
  PurchaseImageRow,
  PurchaseRequestRow,
  VoteChoice,
} from './database';

/** The author fields the feed actually needs, kept narrow on purpose. */
export type AuthorSummary = Pick<ProfileRow, 'id' | 'username' | 'display_name' | 'avatar_url'>;

export type CategorySummary = Pick<CategoryRow, 'id' | 'slug' | 'name' | 'emoji' | 'color'>;

/** A purchase request as rendered in a feed card or on the detail screen. */
export type RequestWithRelations = PurchaseRequestRow & {
  author: AuthorSummary | null;
  category: CategorySummary | null;
  images: Pick<PurchaseImageRow, 'id' | 'storage_path' | 'sort_order'>[];
  /** The viewer's own vote, when they have one. */
  myVote?: VoteChoice | null;
  isSaved?: boolean;
};

export type CommentWithAuthor = CommentRow & {
  author: AuthorSummary | null;
  likedByMe?: boolean;
  replies?: CommentWithAuthor[];
};

export type GroupWithMeta = GroupRow & {
  myRole?: GroupMemberRow['role'] | null;
  members?: (GroupMemberRow & { profile: AuthorSummary | null })[];
};

export type NotificationWithActor = NotificationRow & {
  actor: AuthorSummary | null;
};

/** Cursor-paginated result used by every infinite list in the app. */
export type Page<T> = {
  items: T[];
  nextPage: number | null;
};

export type FeedScope = 'everyone' | 'following' | 'mine';

export type FeedFilters = {
  sort: 'recent' | 'trending' | 'closing' | 'priciest' | 'active' | 'budget';
  categoryId?: string | null;
  scope?: FeedScope;
  groupId?: string | null;
  authorId?: string | null;
  search?: string | null;
};

/** Aggregated numbers behind the Spending Insights screen. */
export type InsightsSummary = {
  totalDecisions: number;
  purchased: number;
  notPurchased: number;
  considering: number;
  openRequests: number;
  /**
   * Sum of the asking price of requests the user marked "not purchased".
   * This is an ESTIMATE of spending avoided, not verified savings - the
   * user may have bought something else instead, or never have bought it
   * at all. Always label it as estimated in the UI.
   */
  estimatedAvoided: number;
  /** Sum of the asking price of requests marked "purchased". */
  recordedSpend: number;
  currency: string;
  byCategory: {
    categoryId: string | null;
    label: string;
    emoji: string;
    count: number;
    amount: number;
  }[];
  byMonth: { month: string; purchased: number; notPurchased: number }[];
  averageWaitHours: number | null;
};
