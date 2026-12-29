import type { CaptainJoinRequest } from '../services/joinRequestService';

export const REQUEST_FILTERS = [
  { key: 'pending', label: 'Pending' },
  { key: 'invited', label: 'Invited' },
  { key: 'joined', label: 'Joined' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'expired', label: 'Expired' },
  { key: 'declined', label: 'Declined' },
  { key: 'spam', label: 'Spam' },
] as const;
export type RequestFilter = (typeof REQUEST_FILTERS)[number]['key'];

type FilterFields = Pick<CaptainJoinRequest, 'status' | 'isSpam'>;

/** Each request appears under exactly one filter. */
export function requestFilter({ status, isSpam }: FilterFields): RequestFilter {
  if (isSpam && (status === 'PENDING' || status === 'REJECTED')) return 'spam';
  switch (status) {
    case 'PENDING': return 'pending';
    case 'INVITED': return 'invited';
    case 'ACCEPTED':
    case 'LEFT': return 'joined';
    case 'REJECTED': return 'rejected';
    case 'DECLINED': return 'declined';
    case 'EXPIRED': return 'expired';
  }
}

type ActionFields = Pick<
  CaptainJoinRequest,
  'status' | 'isParticipant' | 'activeInvite' | 'invitesBlocked' | 'previouslyRejected'
>;

/** The captain's next step for a request, or the reason there is none. The server checks again. */
export function requestAction(
  request: ActionFields,
  match: { slotsOpen: number; isClosed?: boolean } | undefined,
): { label: string; invites: boolean } | { blocked: string } {
  if (request.isParticipant) return { blocked: 'This player is in the match.' };
  if (request.activeInvite) {
    return {
      blocked: request.activeInvite.status === 'OPENED'
        ? 'Invite opened. They have up to 90 seconds to answer.'
        : 'Invite sent. Waiting for them to open it.',
    };
  }
  if (!match || match.isClosed) return { blocked: 'This match is closed.' };
  if (request.invitesBlocked) return { blocked: 'This player does not want more invites for this match.' };
  if (match.slotsOpen <= 0) return { blocked: 'The match is full. You can invite again if a spot opens.' };
  if (request.status === 'PENDING' && !request.previouslyRejected) return { label: 'Approve', invites: false };
  return { label: request.status === 'PENDING' ? 'Approve and invite' : 'Re-invite', invites: true };
}
