import { ERROR_CODES, ROLES, resolvePermissions } from '@recrm/shared';
import { memberRepository } from '../repositories/memberRepository';
import { sessionRepository } from '../repositories/sessionRepository';
import { userRepository } from '../repositories/userRepository';
import type { AuthContext } from '../types/context';
import { forbidden, unauthorized } from '../utils/AppError';
import type { AccessClaims } from './tokenService';
import { licenseService } from '../platform/licenseService';
import { usageService } from '../platform/usageService';

/**
 * Turns verified token claims into an AuthContext by checking live state:
 * the session is not revoked, the user is enabled and the membership is still
 * active. Permissions are read from the membership on every request, so
 * revoking a permission or a session takes effect immediately rather than
 * when the access token expires. Shared by HTTP middleware and Socket.IO.
 */
export async function resolveAuthContext(claims: AccessClaims): Promise<AuthContext> {
  const [session, member, user] = await Promise.all([
    sessionRepository.findActiveById(claims.sid, claims.sub),
    memberRepository.findActiveForAuth(claims.bid, claims.mid, claims.sub),
    userRepository.findById(claims.sub),
  ]);

  if (!session || session.memberId.toString() !== claims.mid) {
    throw unauthorized(ERROR_CODES.SESSION_REVOKED, 'Session has ended. Please sign in again.');
  }
  if (!user || user.status !== 'ACTIVE') {
    throw unauthorized(ERROR_CODES.ACCOUNT_DISABLED, 'Account is disabled');
  }
  if (!member) {
    throw forbidden(ERROR_CODES.NO_ACTIVE_MEMBERSHIP, 'You no longer have access to this business');
  }
  // Suspension by the platform takes effect on the next request, not when the token expires.
  await licenseService.assertTenantActive(claims.bid);
  usageService.request(claims.bid);

  // Owners and members with branch access ALL are not branch-restricted (undefined scope).
  const restricted = member.role !== ROLES.OWNER && member.branchAccess === 'SELECTED';
  const allowed = restricted ? (member.branchIds ?? []).map(String) : undefined;
  return {
    userId: claims.sub,
    businessId: claims.bid,
    memberId: claims.mid,
    sessionId: claims.sid,
    role: member.role,
    permissions: resolvePermissions(member.role, member.permissions),
    mustChangePassword: user.mustChangePassword,
    branchIds: allowed,
    allowedBranchIds: allowed,
  };
}
