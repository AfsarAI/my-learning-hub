export interface ViewerAccessProfile {
  id: string;
  handle: string;
  user_sub: string | null;
  email: string | null;
  pin_enabled: boolean;
  pin_hash: string | null;
  pin_version: number;
}

export interface ViewerAccessGoogleUser {
  sub: string;
  email: string;
}

export interface ViewerAccessCookieSession {
  profileId: string;
  grantType: 'pin' | 'email';
  pinVersion?: number;
  viewerEmail?: string | null;
}

export interface ViewerAccessResult {
  authorized: boolean;
  isOwner: boolean;
  grantType: 'owner' | 'email' | 'pin' | null;
}

/**
 * Pure, testable owner/viewer access evaluator used by api/monitor.ts.
 * - Verified Google Bearer matching profile.user_sub OR (case-insensitive) profile.email
 *   ALWAYS unlocks the profile as owner — bypassing any public passcode/PIN lock.
 * - Invited Google emails unlock via email grant.
 * - Valid HttpOnly viewer cookies unlock via matching pinVersion or invited email.
 * - Everyone else receives authorized=false (401 LOCKED).
 */
export async function evaluateViewerAccess(params: {
  profile: ViewerAccessProfile;
  googleUser: ViewerAccessGoogleUser | null;
  cookieSession: ViewerAccessCookieSession | null;
  isEmailInvited: (profileId: string, email: string) => Promise<boolean>;
}): Promise<ViewerAccessResult> {
  const { profile, googleUser, cookieSession, isEmailInvited } = params;
  const profileEmail = (profile.email ?? '').trim().toLowerCase();

  if (googleUser) {
    const googleEmail = googleUser.email.trim().toLowerCase();
    const subMatches = Boolean(profile.user_sub && googleUser.sub && googleUser.sub === profile.user_sub);
    const emailMatches = Boolean(profileEmail && googleEmail && googleEmail === profileEmail);
    if (subMatches || emailMatches) {
      return { authorized: true, isOwner: true, grantType: 'owner' };
    }
    if (googleEmail && (await isEmailInvited(profile.id, googleEmail))) {
      return { authorized: true, isOwner: false, grantType: 'email' };
    }
  }

  if (!cookieSession || cookieSession.profileId !== profile.id) {
    return { authorized: false, isOwner: false, grantType: null };
  }

  if (cookieSession.grantType === 'pin') {
    if (profile.pin_enabled && profile.pin_hash && cookieSession.pinVersion === profile.pin_version) {
      return { authorized: true, isOwner: false, grantType: 'pin' };
    }
    return { authorized: false, isOwner: false, grantType: null };
  }

  if (cookieSession.grantType === 'email' && cookieSession.viewerEmail) {
    const cookieEmail = cookieSession.viewerEmail.trim().toLowerCase();
    if (profileEmail && cookieEmail === profileEmail) {
      return { authorized: true, isOwner: true, grantType: 'owner' };
    }
    if (cookieEmail && (await isEmailInvited(profile.id, cookieEmail))) {
      return { authorized: true, isOwner: false, grantType: 'email' };
    }
  }

  return { authorized: false, isOwner: false, grantType: null };
}
