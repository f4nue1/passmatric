/** Login page: sign in, create an account, reset a forgotten password with a recovery code. */
import {
  getSession, signIn, signUp, resetPassword, createRecoveryCode,
  isValidEmail, isValidPhone, MIN_PASSWORD_LENGTH,
} from './auth.js';
import { setStream } from './progress.js';
import { param, safeNext } from './app.js';
import { isConfigured } from './supabase.js';
import { setupLoginField, showRecoveryCode } from './login-ui.js';

const next = safeNext(param('next'));
// Don't leave the page while a new recovery code is on screen.
if (getSession() && !sessionStorage.getItem('passmatric.showingCode')) location.replace(next);

const tabs = [...document.querySelectorAll('[data-tab]')];
const tabList = document.querySelector('[role="tablist"]');
const forms = {
  signin: document.getElementById('signin-form'),
  signup: document.getElementById('signup-form'),
  reset: document.getElementById('reset-form'),
};
const codePanel = document.getElementById('code-panel');

/* ---------- Switching between sign in, create account and reset ---------- */
const TITLES = { signin: 'Sign in', signup: 'Create account', reset: 'Reset password', code: 'Save your recovery code' };

function show(name, { focus = false } = {}) {
  tabList.hidden = name === 'reset' || name === 'code';
  for (const tab of tabs) {
    const selected = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
  for (const [key, form] of Object.entries(forms)) form.hidden = key !== name;
  codePanel.hidden = name !== 'code';
  document.title = `${TITLES[name]} · PassMatric`;
  if (focus && forms[name]) forms[name].querySelector('input:not([type="radio"])').focus();
}

tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => show(tab.dataset.tab, { focus: true }));
  tab.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const other = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    other.focus();
    show(other.dataset.tab);
  });
});
document.querySelectorAll('[data-switch], [data-show]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.switch || btn.dataset.show;
    // Carry the phone number or email over, so it needn't be typed twice.
    const from = Object.values(forms).find((f) => !f.hidden);
    if (from && forms[target] && from !== forms[target]) copyLogin(from, forms[target]);
    show(target, { focus: true });
  });
});

const loginFields = Object.values(forms).map((form) => setupLoginField(form.querySelector('[data-login-field]')));
// Keep the Phone / Email choice the same in all three forms.
loginFields.forEach((field) => field.onChange((method) => loginFields.forEach((f) => f.setMethod(method, { silent: true }))));

function copyLogin(from, to) {
  const value = from.elements.login.value;
  if (!value.trim() || to.elements.login.value.trim()) return;
  to.elements.login.value = value;
}

show(param('mode') === 'signup' ? 'signup' : param('mode') === 'reset' ? 'reset' : 'signin');

// Shown only to whoever is setting up the site, until js/config.js is filled in.
if (!isConfigured()) {
  for (const form of Object.values(forms)) {
    showAlert(form, 'Sign-in isn’t set up yet: add the Supabase Project URL and key to js/config.js (see docs/supabase-setup.md).');
  }
}

/* ---------- Show / hide password ---------- */
document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = document.getElementById(btn.getAttribute('aria-controls'));
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    btn.textContent = visible ? 'Hide' : 'Show';
    btn.setAttribute('aria-pressed', String(visible));
  });
});

/* ---------- Errors ---------- */
function clearErrors(form) {
  form.querySelectorAll('[data-error-for]').forEach((el) => { el.textContent = ''; });
  form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  const alert = form.querySelector('[data-alert]');
  alert.hidden = true;
  alert.textContent = '';
}

function fieldError(form, name, message) {
  form.querySelector(`[data-error-for="${name}"]`).textContent = message;
  const target = form.querySelector(`[data-group="${name}"]`) || form.elements[name];
  target.setAttribute('aria-invalid', 'true');
}

function showAlert(form, message) {
  const alert = form.querySelector('[data-alert]');
  alert.textContent = message;
  alert.hidden = false;
}

function focusFirstError(form) {
  const first = form.querySelector('[aria-invalid="true"]');
  if (!first) return false;
  (first.matches('fieldset') ? first.querySelector('input') : first).focus();
  return true;
}

function setBusy(form, busy, label) {
  const button = form.querySelector('[type="submit"]');
  button.disabled = busy;
  if (busy) {
    button.dataset.label = button.textContent;
    button.textContent = label;
  } else if (button.dataset.label) {
    button.textContent = button.dataset.label;
  }
}

function checkLogin(form) {
  const { login, method } = form.elements;
  const value = login.value.trim();
  if (method.value === 'phone') {
    if (!value) fieldError(form, 'login', 'Enter your phone number.');
    else if (isValidEmail(value)) fieldError(form, 'login', 'That’s an email address. Tap “Email” above to use it.');
    else if (!isValidPhone(value)) fieldError(form, 'login', 'Enter an Ethiopian mobile number, like 0911 234 567 or 0711 234 567.');
  } else if (!value) fieldError(form, 'login', 'Enter your email address.');
  else if (isValidPhone(value)) fieldError(form, 'login', 'That’s a phone number. Tap “Phone number” above to use it.');
  else if (!isValidEmail(value)) fieldError(form, 'login', 'That doesn’t look like an email address, e.g. name@gmail.com.');
}

function checkPassword(form, { isNew = false } = {}) {
  const { password } = form.elements;
  if (!password.value) fieldError(form, 'password', isNew ? 'Choose a password.' : 'Enter your password.');
  else if (password.value.length < MIN_PASSWORD_LENGTH) fieldError(form, 'password', `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
}

/* ---------- Sign in ---------- */
forms.signin.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = forms.signin;
  clearErrors(form);
  checkLogin(form);
  checkPassword(form);
  if (focusFirstError(form)) return;

  setBusy(form, true, 'Signing in…');
  try {
    await signIn({ login: form.elements.login.value, password: form.elements.password.value });
    location.href = next;
  } catch (err) {
    showAlert(form, err.message);
    setBusy(form, false);
  }
});

/* ---------- Create account ---------- */
forms.signup.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = forms.signup;
  clearErrors(form);
  if (form.elements.name.value.trim().length < 2) fieldError(form, 'name', 'Enter your full name.');
  checkLogin(form);
  checkPassword(form, { isNew: true });
  const stream = form.elements.stream.value;
  if (!stream) fieldError(form, 'stream', 'Choose your stream. You can change it later.');
  if (focusFirstError(form)) return;

  setBusy(form, true, 'Creating account…');
  try {
    sessionStorage.setItem('passmatric.showingCode', '1');
    await signUp({
      name: form.elements.name.value,
      login: form.elements.login.value,
      password: form.elements.password.value,
    });
    setStream(stream);
    await offerRecoveryCode(form.elements.password.value);
  } catch (err) {
    sessionStorage.removeItem('passmatric.showingCode');
    showAlert(form, err.message);
    setBusy(form, false);
  }
});

/* ---------- Reset a forgotten password ---------- */
forms.reset.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = forms.reset;
  clearErrors(form);
  checkLogin(form);
  const code = form.elements.code.value.replace(/[^a-z0-9]/gi, '');
  if (!code) fieldError(form, 'code', 'Enter your recovery code.');
  else if (code.length !== 12) fieldError(form, 'code', 'A recovery code has 12 letters and numbers, like K7QM-2XPA-9RTE.');
  checkPassword(form, { isNew: true });
  if (focusFirstError(form)) return;

  setBusy(form, true, 'Setting password…');
  try {
    sessionStorage.setItem('passmatric.showingCode', '1');
    await resetPassword({
      login: form.elements.login.value,
      code: form.elements.code.value,
      password: form.elements.password.value,
    });
    await offerRecoveryCode(form.elements.password.value, 'Your password has been changed and your old recovery code is used up. Here is your new one: write it down and keep it somewhere safe.');
  } catch (err) {
    sessionStorage.removeItem('passmatric.showingCode');
    showAlert(form, err.message);
    setBusy(form, false);
  }
});

/**
 * After signing up or resetting: make a recovery code and show it once.
 * If recovery isn't set up yet (or there's no connection), just carry on; the student
 * can make a code later on the Account page.
 */
async function offerRecoveryCode(password, intro) {
  let code;
  try {
    code = await createRecoveryCode(password);
  } catch (err) {
    console.warn('No recovery code made; the student can make one on the Account page.', err);
  }
  if (!code) {
    sessionStorage.removeItem('passmatric.showingCode');
    location.href = next;
    return;
  }
  show('code');
  showRecoveryCode(codePanel, code, { intro });
  codePanel.querySelector('[data-code-continue]').addEventListener('click', () => {
    sessionStorage.removeItem('passmatric.showingCode');
    location.href = next;
  }, { once: true });
  codePanel.querySelector('h2').focus?.();
}
