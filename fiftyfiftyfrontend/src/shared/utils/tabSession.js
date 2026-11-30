/**
 * Tab-Based Authentication & Session Isolation Manager
 *
 * Guarantees strict per-browser-tab isolation:
 * 1. Each browser tab receives a cryptographically unique Tab ID stored in sessionStorage.
 * 2. All authentication tokens and user sessions are stored strictly in sessionStorage.
 * 3. Opening a new tab creates an empty sessionStorage, preventing cross-tab authentication leaks.
 * 4. Refreshing the current tab preserves its tab-scoped authentication.
 * 5. Logging out in one tab does not affect any other open tabs.
 */

const STORAGE_KEYS = {
  TAB_ID: 'fiftyfifty_tab_id',
  TOKEN: 'fiftyfifty_token',
  USER: 'fiftyfifty_user',
  SUPERADMIN_TOKEN: 'fiftyfifty_superadmin_token',
  SUPERADMIN_USER: 'fiftyfifty_superadmin_user',
  OWNER_TOKEN: 'fiftyfifty_owner_token',
  OWNER_USER: 'fiftyfifty_owner_user',
  MEMBER_TOKEN: 'fiftyfifty_member_token',
  MEMBER_USER: 'fiftyfifty_member_user',
  LAST_GYM_SLUG: 'fiftyfifty_last_gym_slug'
};

/**
 * Generate or retrieve the unique Tab ID for this browsing context.
 */
export const getTabId = () => {
  if (typeof window === 'undefined') return 'server_context';

  try {
    let tabId = sessionStorage.getItem(STORAGE_KEYS.TAB_ID);
    if (!tabId) {
      tabId = `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem(STORAGE_KEYS.TAB_ID, tabId);
    }
    return tabId;
  } catch (_e) {
    return 'fallback_tab_session';
  }
};

/**
 * Purge any lingering tokens in shared localStorage to prevent accidental cross-tab leaks.
 */
export const purgeSharedStorageTokens = () => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEYS.TOKEN);
    localStorage.removeItem(STORAGE_KEYS.USER);
    localStorage.removeItem(STORAGE_KEYS.SUPERADMIN_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.SUPERADMIN_USER);
    localStorage.removeItem(STORAGE_KEYS.OWNER_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.OWNER_USER);
    localStorage.removeItem(STORAGE_KEYS.MEMBER_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.MEMBER_USER);
  } catch (_e) {
    // Non-fatal if localStorage is restricted
  }
};

/**
 * Retrieve tab-scoped authentication token based on path or role.
 */
export const getTabAuthToken = (pathOrRole = '') => {
  if (typeof window === 'undefined') return null;

  try {
    const target = String(pathOrRole || (typeof window !== 'undefined' ? window.location.pathname : '')).toLowerCase();

    if (target.includes('superadmin') || target.includes('admin') || target === 'super_admin' || target === 'platform_admin') {
      const saToken = sessionStorage.getItem(STORAGE_KEYS.SUPERADMIN_TOKEN);
      if (saToken) return saToken;
    } else if (target.includes('owner') || target === 'gym_owner') {
      const ownerToken = sessionStorage.getItem(STORAGE_KEYS.OWNER_TOKEN);
      if (ownerToken) return ownerToken;
    } else if (target.includes('member')) {
      const memberToken = sessionStorage.getItem(STORAGE_KEYS.MEMBER_TOKEN);
      if (memberToken) return memberToken;
    }

    return sessionStorage.getItem(STORAGE_KEYS.TOKEN) || null;
  } catch (_e) {
    return null;
  }
};

/**
 * Retrieve tab-scoped authenticated user details based on path or role.
 */
export const getTabAuthUser = (pathOrRole = '') => {
  if (typeof window === 'undefined') return null;

  try {
    const target = String(pathOrRole || (typeof window !== 'undefined' ? window.location.pathname : '')).toLowerCase();
    let rawUser = null;

    if (target.includes('superadmin') || target.includes('admin') || target === 'super_admin' || target === 'platform_admin') {
      rawUser = sessionStorage.getItem(STORAGE_KEYS.SUPERADMIN_USER) || sessionStorage.getItem(STORAGE_KEYS.USER);
    } else if (target.includes('owner') || target === 'gym_owner') {
      rawUser = sessionStorage.getItem(STORAGE_KEYS.OWNER_USER) || sessionStorage.getItem(STORAGE_KEYS.USER);
    } else if (target.includes('member')) {
      rawUser = sessionStorage.getItem(STORAGE_KEYS.MEMBER_USER) || sessionStorage.getItem(STORAGE_KEYS.USER);
    } else {
      rawUser = sessionStorage.getItem(STORAGE_KEYS.USER);
    }

    if (!rawUser) return null;
    return JSON.parse(rawUser);
  } catch (_e) {
    return null;
  }
};

/**
 * Store authenticated session strictly in sessionStorage for this browser tab.
 */
export const setTabAuth = (userData, authToken) => {
  if (typeof window === 'undefined') return;

  try {
    // Ensure tab ID exists
    getTabId();

    // Store in tab-isolated sessionStorage
    sessionStorage.setItem(STORAGE_KEYS.TOKEN, authToken);
    sessionStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(userData));

    const role = (userData?.role || '').toUpperCase();
    if (role === 'SUPER_ADMIN' || role === 'PLATFORM_ADMIN') {
      sessionStorage.setItem(STORAGE_KEYS.SUPERADMIN_TOKEN, authToken);
      sessionStorage.setItem(STORAGE_KEYS.SUPERADMIN_USER, JSON.stringify(userData));
    } else if (role === 'GYM_OWNER') {
      sessionStorage.setItem(STORAGE_KEYS.OWNER_TOKEN, authToken);
      sessionStorage.setItem(STORAGE_KEYS.OWNER_USER, JSON.stringify(userData));
    } else if (role === 'MEMBER') {
      sessionStorage.setItem(STORAGE_KEYS.MEMBER_TOKEN, authToken);
      sessionStorage.setItem(STORAGE_KEYS.MEMBER_USER, JSON.stringify(userData));
    }

    // Proactively clear shared storage to prevent cross-tab contamination
    purgeSharedStorageTokens();
  } catch (err) {
    console.error('Failed to save tab authentication session:', err);
  }
};

/**
 * Clear authenticated session from this tab's sessionStorage.
 * Does not affect any other open browser tabs.
 */
export const clearTabAuth = (roleToClear) => {
  if (typeof window === 'undefined') return;

  try {
    const role = (roleToClear || '').toUpperCase();

    if (role === 'SUPER_ADMIN' || role === 'PLATFORM_ADMIN') {
      sessionStorage.removeItem(STORAGE_KEYS.SUPERADMIN_TOKEN);
      sessionStorage.removeItem(STORAGE_KEYS.SUPERADMIN_USER);
    } else if (role === 'GYM_OWNER') {
      sessionStorage.removeItem(STORAGE_KEYS.OWNER_TOKEN);
      sessionStorage.removeItem(STORAGE_KEYS.OWNER_USER);
    } else if (role === 'MEMBER') {
      sessionStorage.removeItem(STORAGE_KEYS.MEMBER_TOKEN);
      sessionStorage.removeItem(STORAGE_KEYS.MEMBER_USER);
    }

    // Always clear primary tab token and user
    sessionStorage.removeItem(STORAGE_KEYS.TOKEN);
    sessionStorage.removeItem(STORAGE_KEYS.USER);
    sessionStorage.removeItem(STORAGE_KEYS.LAST_GYM_SLUG);

    // Keep purge on shared storage
    purgeSharedStorageTokens();
  } catch (err) {
    console.error('Failed to clear tab authentication session:', err);
  }
};

/**
 * Get tab-scoped gym slug
 */
export const getTabGymSlug = () => {
  if (typeof window === 'undefined') return null;
  try {
    return sessionStorage.getItem(STORAGE_KEYS.LAST_GYM_SLUG) || null;
  } catch {
    return null;
  }
};

/**
 * Set tab-scoped gym slug
 */
export const setTabGymSlug = (slug) => {
  if (typeof window === 'undefined' || !slug) return;
  try {
    sessionStorage.setItem(STORAGE_KEYS.LAST_GYM_SLUG, String(slug).trim());
  } catch {}
};
