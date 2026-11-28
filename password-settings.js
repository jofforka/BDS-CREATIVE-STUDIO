(() => {
  'use strict';
  const passwordAuth = window.BDSPasswordAuth;

  window.BDSPasswordSettings = function ({ host, activeToken, finish }) {
    const panel = document.createElement('details');
    panel.className = 'password-settings';
    panel.innerHTML = `
      <summary>Account settings</summary>
      <form class="password-form">
        <h3>Change password</h3>
        <label for="settings-current">Current password</label>
        <div class="password-field"><input id="settings-current" name="current" type="password" autocomplete="current-password" required>
          <button type="button" data-password-toggle="settings-current" aria-label="Show or hide current password" aria-controls="settings-current" aria-pressed="false">Show</button></div>
        <label for="settings-new">New password</label>
        <div class="password-field"><input id="settings-new" name="replacement" type="password" autocomplete="new-password" aria-describedby="settings-strength" required>
          <button type="button" data-password-toggle="settings-new" aria-label="Show or hide new password" aria-controls="settings-new" aria-pressed="false">Show</button></div>
        <p id="settings-strength"></p>
        <label for="settings-confirm">Confirm new password</label>
        <div class="password-field"><input id="settings-confirm" name="confirmation" type="password" autocomplete="new-password" required>
          <button type="button" data-password-toggle="settings-confirm" aria-label="Show or hide confirmation" aria-controls="settings-confirm" aria-pressed="false">Show</button></div>
        <button type="submit">Change password</button>
        <p role="status" aria-live="polite"></p>
      </form>`;
    host.replaceChildren(panel);
    panel.querySelector('#settings-strength').textContent = passwordAuth.strengthMessage;
    passwordAuth.toggleVisibility(panel);
    const form = panel.querySelector('form');
    const submit = form.querySelector('[type=submit]');
    const feedback = form.querySelector('[role=status]');
    let generation = 0, revokeToken;

    function clear() {
      generation += 1;
      revokeToken = undefined;
      panel.open = false;
      form.reset();
      for (const button of form.querySelectorAll('[data-password-toggle][aria-pressed=true]')) button.click();
      form.querySelectorAll('input').forEach(input => { input.disabled = false; });
      submit.textContent = 'Change password';
      submit.disabled = false;
      feedback.textContent = '';
    }

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const run = generation;
      submit.disabled = true;
      let verifiedToken;
      try {
        if (!revokeToken) {
          const { current, replacement, confirmation } = form.elements;
          const password = replacement.value;
          passwordAuth.validate(password, confirmation.value);
          if (password === current.value) throw Error('Choose a password different from your current password.');
          const session = await activeToken();
          if (!session || run !== generation) throw Error('Sign in again to change your password.');
          verifiedToken = await passwordAuth.reauthenticate(session, current.value);
          if (run !== generation) return;
          try { await passwordAuth.updatePassword(verifiedToken, password); }
          catch { throw Error('The password could not be changed. Try a different password or sign in again.'); }
          if (run !== generation) {
            await passwordAuth.revoke(verifiedToken).catch(() => {});
            return;
          }
          revokeToken = verifiedToken;
          form.reset();
          form.querySelectorAll('input').forEach(input => { input.disabled = true; });
          submit.textContent = 'Retry session sign-out';
        }
        try { await passwordAuth.revoke(revokeToken); }
        catch { throw Error('Password changed. Session sign-out could not be confirmed. Retry session sign-out.'); }
        if (run !== generation) return;
        verifiedToken = undefined;
        passwordAuth.shareSignOut();
        clear();
        await finish();
      } catch (error) {
        if (run === generation) feedback.textContent = error.message || 'Unable to change your password.';
      } finally {
        if (verifiedToken && !revokeToken) await passwordAuth.localSignOut(verifiedToken).catch(() => {});
        if (run === generation) submit.disabled = false;
      }
    });
    return { clear };
  };
})();
