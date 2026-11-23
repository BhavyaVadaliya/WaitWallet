import type { SortOption } from '@/constants';

/**
 * One place for every TanStack Query key.
 *
 * Keys are hierarchical so a mutation can invalidate a whole branch:
 * invalidating `qk.requests.all` refreshes every feed variant without
 * the mutation needing to know which filters are currently mounted.
 */
export const qk = {
  session: ['session'] as const,

  profile: {
    all: ['profile'] as const,
    detail: (userId: string) => ['profile', 'detail', userId] as const,
    byUsername: (username: string) => ['profile', 'username', username] as const,
    preferences: (userId: string) => ['profile', 'preferences', userId] as const,
    followers: (userId: string) => ['profile', 'followers', userId] as const,
    following: (userId: string) => ['profile', 'following', userId] as const,
    isFollowing: (viewerId: string, targetId: string) =>
      ['profile', 'is-following', viewerId, targetId] as const,
    blocked: (userId: string) => ['profile', 'blocked', userId] as const,
    roles: (userId: string) => ['profile', 'roles', userId] as const,
  },

  requests: {
    all: ['requests'] as const,
    feed: (filters: { sort: SortOption; categoryId?: string | null; scope?: string }) =>
      ['requests', 'feed', filters] as const,
    search: (term: string, categoryId?: string | null) =>
      ['requests', 'search', term, categoryId ?? null] as const,
    trending: ['requests', 'trending'] as const,
    detail: (id: string) => ['requests', 'detail', id] as const,
    byAuthor: (userId: string) => ['requests', 'by-author', userId] as const,
    byGroup: (groupId: string) => ['requests', 'by-group', groupId] as const,
    images: (id: string) => ['requests', 'images', id] as const,
    alternatives: (id: string) => ['requests', 'alternatives', id] as const,
  },

  votes: {
    all: ['votes'] as const,
    mine: (requestId: string) => ['votes', 'mine', requestId] as const,
    forRequest: (requestId: string) => ['votes', 'request', requestId] as const,
    history: (userId: string) => ['votes', 'history', userId] as const,
  },

  comments: {
    all: ['comments'] as const,
    forRequest: (requestId: string) => ['comments', 'request', requestId] as const,
    replies: (commentId: string) => ['comments', 'replies', commentId] as const,
  },

  saved: {
    all: ['saved'] as const,
    list: (userId: string) => ['saved', 'list', userId] as const,
    is: (userId: string, requestId: string) => ['saved', 'is', userId, requestId] as const,
  },

  groups: {
    all: ['groups'] as const,
    mine: (userId: string) => ['groups', 'mine', userId] as const,
    detail: (groupId: string) => ['groups', 'detail', groupId] as const,
    members: (groupId: string) => ['groups', 'members', groupId] as const,
    invitations: (groupId: string) => ['groups', 'invitations', groupId] as const,
    myInvitations: (userId: string) => ['groups', 'my-invitations', userId] as const,
  },

  notifications: {
    all: ['notifications'] as const,
    list: (userId: string) => ['notifications', 'list', userId] as const,
    unreadCount: (userId: string) => ['notifications', 'unread', userId] as const,
    preferences: (userId: string) => ['notifications', 'preferences', userId] as const,
  },

  games: {
    all: ['games'] as const,
    round: ['games', 'round'] as const,
    history: (userId: string) => ['games', 'history', userId] as const,
    leaderboard: (period: string) => ['games', 'leaderboard', period] as const,
    dailyPlayed: (userId: string) => ['games', 'daily-played', userId] as const,
  },

  insights: {
    all: ['insights'] as const,
    summary: (userId: string) => ['insights', 'summary', userId] as const,
  },

  achievements: {
    all: ['achievements'] as const,
    catalogue: ['achievements', 'catalogue'] as const,
    mine: (userId: string) => ['achievements', 'mine', userId] as const,
  },

  categories: ['categories'] as const,
  appSettings: ['app-settings'] as const,
} as const;
