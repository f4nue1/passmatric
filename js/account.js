/** Account page: details, change password, recovery code. */
import { initPage, pageUrl, esc, icon, setTitle } from './app.js';
import { changePassword, createRecoveryCode, hasRecoveryCode, MIN_PASSWORD_LENGTH } from './auth.js';
import { getStreamInfo } from './data-loader.js';
import { getStream } from './progress.js';
import { showRecoveryCode } from './login-ui.js';

async function main() {
  const session = await initPage();
  if (!session) return;
  setTitle('Account');
  const root = document.getElementById('main');
  const stream = getStream() ? await getStreamInfo(getStream()).catch(() => null) : null;

  root.innerHTML = `
    <div class="page-head">
      <h1>Your account</h1>
    </div>
    <div class="account">
      <section class="card">
        <h2>Details</h2>
        <dl class="account__details">
          <dt>Name</dt><dd>${esc(session.name)}</dd>
          <dt>Signed in with</dt><dd>${esc(session.login)}</dd>
          <dt>Stream</dt><dd>${esc(stream?.name || 'Not chosen')} · <a href="${pageUrl('pages/streams.html')}">Change</a></dd>
        </dl>
      </section>

      <section class="card" aria-labelledby="pw-title">
        <h2 id="pw-title">Change password</h2>
        <form id="password-form" novalidate>
          <div class="alert" role="alert" data-alert hidden></div>
          <div class="field">
            <label class="label" for="current-password">Current password</label>
            <div class="input-wrap">
              <input class="input" id="current-password" name="current" type="password" autocomplete="current-password" aria-describedby="current-error">
              <button class="input-toggle" type="button" data-toggle-password aria-controls="current-password" aria-pressed="false">Show</button>
            </div>
            <p class="field-error" id="current-error" data-error-for="current"></p>
          </div>
          <div class="field">
            <label class="label" for="new-password">New password</label>
            <div class="input-wrap">
              <input class="input" id="new-password" name="password" type="password" autocomplete="new-password" aria-describedby="new-hint new-error">
              <button class="input-toggle" type="button" data-toggle-password aria-controls="new-password" aria-pressed="false">Show</button>
            </div>
            <p class="hint" id="new-hint">At least ${MIN_PASSWORD_LENGTH} characters.</p>
            <p class="field-error" id="new-error" data-error-for="password"></p>
          </div>
          <button class="btn btn--primary" type="submit">Change password</button>
        </form>
      </section>

      <section class="card" aria-labelledby="code-title" id="recovery">
        <h2 id="code-title">Recovery code</h2>
        <p data-code-status>Checking…</p>
        <div data-code-box hidden>
          <div class="recovery-code">
            <output class="recovery-code__value" data-code></output>
            <button class="btn btn--secondary btn--sm" type="button" data-copy-code>Copy</button>
          </div>
          <p class="hint" data-copy-status role="status"></p>
          <p><strong>Write it down now and keep it somewhere safe. You won’t see it again.</strong></p>
        </div>
        <form data-code-form novalidate hidden>
          <div class="field">
            <label class="label" for="code-password">Current password</label>
            <div class="input-wrap">
              <input class="input" id="code-password" name="current" type="password" autocomplete="current-password" aria-describedby="code-password-error">
              <button class="input-toggle" type="button" data-toggle-password aria-controls="code-password" aria-pressed="false">Show</button>
            </div>
            <p class="field-error" id="code-password-error" role="alert" data-code-error></p>
          </div>
          <button class="btn btn--secondary" type="submit">${icon('key')} <span>Make a recovery code</span></button>
        </form>
      </section>
    </div>`;

  setUpPasswordToggles(root);
  setUpPasswordForm(root.querySelector('#password-form'));
  setUpRecovery(root.querySelector('#recovery'));
}

function setUpPasswordToggles(root) {
  root.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.getAttribute('aria-controls'));
      const visible = input.type === 'password';
      input.type = visible ? 'text' : 'password';
      btn.textContent = visible ? 'Hide' : 'Show';
      btn.setAttribute('aria-pressed', String(visible));
    });
  });
}

function setUpPasswordForm(form) {
  const alert = form.querySelector('[data-alert]');
  const button = form.querySelector('[type="submit"]');
  const say = (kind, text) => {
    alert.className = `alert alert--${kind}`;
    alert.textContent = text;
    alert.hidden = false;
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alert.hidden = true;
    form.querySelectorAll('[data-error-for]').forEach((el) => { el.textContent = ''; });
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    const { current, password } = form.elements;
    const problems = [];
    if (!current.value) problems.push([current, 'current', 'Enter your current password.']);
    if (password.value.length < MIN_PASSWORD_LENGTH) problems.push([password, 'password', `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`]);
    if (problems.length) {
      problems.forEach(([input, name, text]) => {
        input.setAttribute('aria-invalid', 'true');
        form.querySelector(`[data-error-for="${name}"]`).textContent = text;
      });
      problems[0][0].focus();
      return;
    }

    button.disabled = true;
    button.textContent = 'Changing…';
    try {
      await changePassword({ currentPassword: current.value, newPassword: password.value });
      form.reset();
      say('info', 'Your password has been changed. Use the new one next time you sign in.');
    } catch (err) {
      say('error', err.message);
    }
    button.disabled = false;
    button.textContent = 'Change password';
  });
}

async function setUpRecovery(section) {
  const status = section.querySelector('[data-code-status]');
  const box = section.querySelector('[data-code-box]');
  const form = section.querySelector('[data-code-form]');
  const input = form.elements.current;
  const error = section.querySelector('[data-code-error]');
  const button = form.querySelector('[type="submit"]');
  const has = await hasRecoveryCode();

  if (has === null) {
    status.textContent = 'Recovery codes aren’t available right now. Check your internet connection, or try again later.';
    return;
  }
  setStatus(has);
  form.hidden = false;

  function setStatus(hasCode) {
    status.textContent = hasCode
      ? 'You have a recovery code. If you’ve lost it, make a new one. Your old code will stop working.'
      : 'You don’t have a recovery code yet. Make one now, so you can set a new password if you ever forget yours.';
    button.querySelector('span').textContent = hasCode ? 'Make a new recovery code' : 'Make a recovery code';
  }

  function showError(message, { atInput = true } = {}) {
    error.textContent = message;
    if (!atInput) return;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.textContent = '';
    input.removeAttribute('aria-invalid');
    if (!input.value) {
      showError('Enter your current password.');
      return;
    }
    button.disabled = true;
    try {
      const code = await createRecoveryCode(input.value);
      form.reset();
      showRecoveryCode(box, code);
      box.hidden = false;
      status.textContent = 'Here is your new recovery code. Any older code no longer works.';
      form.hidden = true;
    } catch (err) {
      button.disabled = false;
      showError(err.message, { atInput: Boolean(err.wrongPassword) });
    }
  });
}

main();
