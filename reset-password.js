(() => {
  'use strict';
  const auth = window.BDSPasswordAuth;
  const $ = id => document.getElementById(id);
  const status = $('recovery-status');
  const request = $('recovery-form');
  const reset = $('password-reset-form');
  const verify = $('verify-reset');
  const resend = request.querySelector('button');
  const next = reset.querySelector('[type=submit]');
  const cooldownKey = 'bds-password-recovery-until';
  let recoveryHash, token, changed = false, deadline = 0, callbackVersion = 0;
  const invalid = 'This recovery link is invalid, expired or already used. Request a new link below.';
  $('reset-strength').textContent = auth.strengthMessage;
  auth.toggleVisibility(reset);

  function showRequest(message) {
    token = undefined;
    reset.hidden = true;
    verify.hidden = true;
    request.hidden = false;
    status.textContent = message;
  }

  try { deadline = Number(localStorage.getItem(cooldownKey)) || 0; } catch {}
  function cooldown() {
    const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    resend.disabled = seconds > 0;
    resend.textContent = seconds ? 'Resend in ' + seconds + 's' : 'Send reset link';
    if (seconds) setTimeout(cooldown, Math.min(1000, seconds * 1000));
  }
  cooldown();

  request.addEventListener('submit', async event => {
    event.preventDefault();
    if (Date.now() < deadline) return;
    const attempt = callbackVersion;
    deadline = Date.now() + 60_000;
    try { localStorage.setItem(cooldownKey, String(deadline)); } catch {}
    cooldown();
    status.textContent = 'Requesting a recovery link…';
    try { await auth.recover(request.elements.email.value.trim()); }
    catch { /* Keep every email outcome identical in the interface. */ }
    finally { if (attempt === callbackVersion) status.textContent = auth.recoveryMessage; }
  });

  function readCallback() {
    const hasCallback = Boolean(location.search || location.hash);
    recoveryHash = new URLSearchParams(location.hash.slice(1)).get('token_hash');
    if (hasCallback) history.replaceState(null, '', location.pathname);
    callbackVersion += 1;
    changed = false;
    reset.reset();
    reset.querySelectorAll('input').forEach(input => { input.disabled = false; });
    next.textContent = 'Set new password';
    showRequest(hasCallback ? invalid : 'Enter the email address for your BDS account.');
    if (recoveryHash) {
      request.hidden = true;
      verify.hidden = false;
      verify.disabled = false;
      status.textContent = 'Verify your recovery link to set a new password.';
    }
  }

  readCallback();
  window.addEventListener('hashchange', () => {
    if (reset.hidden) readCallback();
  });

  verify.addEventListener('click', async () => {
    verify.disabled = true;
    const attempt = callbackVersion;
    const hash = recoveryHash;
    recoveryHash = undefined;
    try {
      const session = await auth.verifyRecovery(hash);
      if (attempt !== callbackVersion) {
        await auth.localSignOut(session).catch(() => {});
        return;
      }
      token = session;
      reset.hidden = false;
      verify.hidden = true;
      status.textContent = 'Recovery verified. Choose a new password.';
      reset.elements.replacement.focus();
    } catch {
      if (attempt === callbackVersion) showRequest(invalid);
    }
  });

  reset.addEventListener('submit', async event => {
    event.preventDefault();
    if (!token) return;
    next.disabled = true;
    try {
      if (!changed) {
        const password = reset.elements.replacement.value;
        auth.validate(password, reset.elements.confirmation.value);
        try { await auth.updatePassword(token, password); }
        catch (error) {
          if (error.status === 401 || error.status === 403) { showRequest(invalid); return; }
          throw Error('The password could not be updated. Try a different password or request a new link.');
        }
        changed = true;
        reset.reset();
        reset.querySelectorAll('input').forEach(input => { input.disabled = true; });
        next.textContent = 'Retry session sign-out';
      }
      try { await auth.revoke(token); }
      catch { throw Error('Password updated. Session sign-out could not be confirmed. Retry session sign-out.'); }
      token = undefined;
      auth.shareSignOut();
      reset.hidden = true;
      $('back-studio').href += '?password=updated';
      $('back-academy').href += '?password=updated';
      status.textContent = 'Password updated. Sign in again with your new password.';
    } catch (error) { status.textContent = error.message; }
    finally { next.disabled = false; }
  });
})();
