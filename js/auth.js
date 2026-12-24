/**
 * Sign-in and accounts, using Supabase Auth.
 *
 * Students sign in with an email address OR an Ethiopian mobile number, plus a password.
 * Supabase accounts need an email, so a phone number is stored as an internal
 * address: 0911 234 567 → 251911234567@phone.passmatric.com. No SMS is sent
 * (SMS costs money). For this to work, "Confirm email" must be turned off in
 * Supabase (see docs/supabase-setup.md).
 *
 * Forgotten passwords are reset with a one-time recovery code instead of SMS or email
 * (see the recovery-code part of supabase/schema.sql).
 *
 * A copy of the signed-in user is kept in localStorage so pages can draw at once;
 * verifySession() then checks it with Supabase.
 */
import { getClient, isNetworkError, SetupError } from './supabase.js';

const SESSION_KEY = 'passmatric.session';
const PHONE_DOMAIN = 'phone.passmatric.com';

export const MIN_PASSWORD_LENGTH = 6;

/* ---------- Email / phone handling ---------- */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * An Ethiopian mobile number in any common form → 2519XXXXXXXX or 2517XXXXXXXX, else null.
 * Accepts 0911 234 567, 911234567, +251 911 234 567, 00251911234567, +251 0911 234 567.
 * 09… numbers are Ethio Telecom, 07… are Safaricom.
 */
export function normalizePhone(value) {
  const digits = String(value || '').trim().replace(/[\s\-().]/g, '');
  const match = /^(?:\+251|00251|251)?0?([79]\d{8})$/.exec(digits);
  return match ? `251${match[1]}` : null;
}

export const isValidEmail = (value) => EMAIL_RE.test(String(value || '').trim());
export const isValidPhone = (value) => normalizePhone(value) !== null;

/** Accepts an email address or an Ethiopian mobile number. */
export function isValidLogin(value) {
  return isValidEmail(value) || isValidPhone(value);
}

/** The email Supabase stores for what the student typed. */
export function loginToEmail(login) {
  const text = String(login || '').trim().toLowerCase();
  if (text.includes('@')) return text;
  return `${normalizePhone(text) || text.replace(/\D/g, '')}@${PHONE_DOMAIN}`;
}

/** +251911234567 → 0911 234 567, as Ethiopians write it. */
function prettyPhone(digits) {
  const local = `0${digits.slice(3)}`;
  return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`;
}

/** Turns the stored email back into what the student typed: a phone number or email. */
function displayLogin(email = '') {
  if (!email.endsWith(`@${PHONE_DOMAIN}`)) return email;
  const digits = email.split('@')[0];
  return /^251[79]\d{8}$/.test(digits) ? prettyPhone(digits) : `+${digits}`;
}

/* ---------- Session ---------- */

/** The signed-in user, { id, name, login }, or null. `id` is the Supabase user id. */
export function getSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}

function remember(user) {
  const session = {
    id: user.id,
    name: user.user_metadata?.full_name || 'Student',
    login: displayLogin(user.email),
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

function forget() {
  localStorage.removeItem(SESSION_KEY);
  resetSyncMarks();
}

/**
 * Pages download progress once per visit (see initPage in app.js). After signing in
 * or out, forget that it was done, so the next page downloads it again.
 */
function resetSyncMarks() {
  Object.keys(sessionStorage)
    .filter((key) => key.startsWith('passmatric.synced.'))
    .forEach((key) => sessionStorage.removeItem(key));
}

/**
 * Checks the saved sign-in with Supabase. Returns the session, or null if the student
 * is signed out. With no internet it trusts the saved copy, so studying still works offline.
 */
export async function verifySession() {
  try {
    const supabase = await getClient();
    const { data, error } = await supabase.auth.getSession();
    if (data?.session) return remember(data.session.user);
    if (error && isNetworkError(error)) return getSession();
    forget();
    return null;
  } catch (err) {
    if (isNetworkError(err)) return getSession();
    if (!(err instanceof SetupError)) console.error(err);
    forget();
    return null;
  }
}

/* ---------- Sign up / in / out ---------- */

export async function signUp({ name, login, password }) {
  try {
    const supabase = await getClient();
    const { data, error } = await supabase.auth.signUp({
      email: loginToEmail(login),
      password,
      options: { data: { full_name: name.trim() } },
    });
    if (error) throw error;
    if (!data.session) {
      console.error('Supabase did not sign the new user in. Turn off "Confirm email": Authentication → Sign In / Providers → Email.');
      throw new Error('Your account was created but can’t be used yet. Please use the contact email at the bottom of the sign-in page.');
    }
    resetSyncMarks();
    return remember(data.user);
  } catch (err) {
    throw friendlyError(err);
  }
}

export async function signIn({ login, password }) {
  try {
    const supabase = await getClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email: loginToEmail(login), password });
    if (error) throw error;
    resetSyncMarks();
    return remember(data.user);
  } catch (err) {
    throw friendlyError(err);
  }
}

export async function signOut() {
  try {
    const supabase = await getClient();
    await supabase.auth.signOut({ scope: 'local' });
  } catch (err) {
    console.warn('Could not reach Supabase while signing out; signing out on this device only.', err);
  }
  forget();
}

/* ---------- Passwords and recovery codes ---------- */

/**
 * Changes the password of the signed-in student. Asks for the current password first,
 * so someone using a phone that was left signed in can't take over the account.
 * The current password is also sent with the change, so Supabase itself can check it when
 * "Require current password" is on (see docs/supabase-setup.md); that can't be skipped.
 */
export async function changePassword({ currentPassword, newPassword }) {
  const session = getSession();
  if (!session) throw new Error('Sign in again, then try once more.');
  const wrongPassword = () => Object.assign(new Error('Your current password is wrong.'), { friendly: true });
  try {
    const supabase = await getClient();
    const { data: { user } } = await supabase.auth.getUser();
    const check = await supabase.auth.signInWithPassword({ email: user?.email, password: currentPassword });
    if (check.error) {
      if (check.error.code === 'invalid_credentials' || /invalid login credentials/i.test(check.error.message)) {
        throw wrongPassword();
      }
      throw check.error;
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword, current_password: currentPassword });
    if (error) {
      if (error.code === 'current_password_invalid') throw wrongPassword();
      if (error.code === 'same_password') {
        throw Object.assign(new Error('Your new password must be different from the old one.'), { friendly: true });
      }
      throw error;
    }
  } catch (err) {
    throw err.friendly ? err : friendlyError(err);
  }
}

/** Errors from the recovery-code functions in supabase/schema.sql. */
function recoveryError(err) {
  if (err?.code === 'PGRST202' || /could not find the function/i.test(err?.message || '')) {
    console.error('Password recovery is not set up: run supabase/schema.sql again in the Supabase SQL Editor (see docs/supabase-setup.md).');
    return Object.assign(new Error('Password reset isn’t available yet. Use the contact email at the bottom of this page.'), { notSetUp: true });
  }
  return friendlyError(err);
}

/** Remembers on this device that the student has a recovery code, so the home page stops asking. */
const codeKey = () => `passmatric.hasRecoveryCode.${getSession()?.id}`;
function noteHasCode() {
  try { localStorage.setItem(codeKey(), '1'); } catch { /* storage blocked */ }
}
export function knownToHaveRecoveryCode() {
  try { return localStorage.getItem(codeKey()) === '1'; } catch { return false; }
}

/**
 * Makes a new recovery code for the signed-in student and returns it, e.g. "K7QM-2XPA-9RTE".
 * The database checks the current password, so someone using a phone that was left signed
 * in can't make a code and take over the account.
 */
export async function createRecoveryCode(currentPassword) {
  let result;
  try {
    const supabase = await getClient();
    const { data, error } = await supabase.rpc('new_recovery_code', { current_password: currentPassword });
    if (error) throw error;
    result = data;
  } catch (err) {
    throw recoveryError(err);
  }
  if (result === 'invalid') throw Object.assign(new Error('Your current password is wrong.'), { wrongPassword: true });
  if (result === 'locked') throw new Error('Too many wrong passwords. Wait 15 minutes, then try again.');
  if (!result) throw new Error('Something went wrong. Please try again.');
  noteHasCode();
  return result;
}

/** true or false, or null if it couldn't be checked (no internet, or not set up). */
export async function hasRecoveryCode() {
  try {
    const supabase = await getClient();
    const { data, error } = await supabase.rpc('has_recovery_code');
    if (error) return null;
    if (data) noteHasCode();
    return Boolean(data);
  } catch {
    return null;
  }
}

/** Sets a new password with a recovery code, then signs the student in. */
export async function resetPassword({ login, code, password }) {
  let result;
  try {
    const supabase = await getClient();
    const { data, error } = await supabase.rpc('reset_password_with_code', {
      login_email: loginToEmail(login), code, new_password: password,
    });
    if (error) throw error;
    result = data;
  } catch (err) {
    throw recoveryError(err);
  }
  if (result === 'invalid') throw new Error('That recovery code doesn’t match this phone number or email. Check both and try again.');
  if (result === 'locked') throw new Error('Too many wrong codes. Wait 15 minutes, then try again.');
  if (result === 'weak') throw new Error(`Choose a password with at least ${MIN_PASSWORD_LENGTH} characters.`);
  if (result !== 'ok') throw new Error('Something went wrong. Please try again.');
  return signIn({ login, password });
}

/** Turns Supabase errors into messages a student understands. */
function friendlyError(err) {
  const code = err?.code || '';
  const message = err?.message || '';
  if (err instanceof SetupError) return err;
  if (code === 'user_already_exists' || /already registered/i.test(message)) {
    return new Error('An account with this email or phone number already exists. Sign in instead.');
  }
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(message)) {
    return new Error('The email, phone number or password is wrong. Check them and try again.');
  }
  if (code === 'reauthentication_needed') {
    return new Error('For safety, sign out and sign in again, then change your password.');
  }
  if (code === 'weak_password') {
    return new Error(`Choose a stronger password with at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (err?.status === 429 || /rate limit/i.test(message)) {
    return new Error('Too many attempts. Wait a minute, then try again.');
  }
  if (isNetworkError(err)) {
    return new Error('We couldn’t connect. Check your internet connection and try again.');
  }
  if (message.startsWith('Your account was created')) return err;
  console.error(err);
  return new Error('Something went wrong. Please try again.');
}
