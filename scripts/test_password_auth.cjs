const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {test} = require('node:test');

function harness(responses = []) {
  const calls = [];
  const window = {};
  window.BDS_ACADEMY_CONFIG = {supabaseUrl:'https://example.supabase.co',supabasePublishableKey:'test-public-key'};
  vm.runInNewContext(fs.readFileSync('password-auth.js','utf8'), {
    window, TextEncoder, encodeURIComponent, fetch: async (url, options) => {
      calls.push({url, ...options});
      const response = responses.shift();
      assert(response, 'Unexpected Auth API call');
      return {ok:response.status < 400, status:response.status, json:async () => response.data};
    }
  });
  return {auth:window.BDSPasswordAuth,calls};
}

const ok = data => ({status:200,data});
const user = {id:'account-one',email:'member@example.test'};

test('password validation checks length, strength, byte limit and confirmation', () => {
  const {auth} = harness();
  assert.doesNotThrow(() => auth.validate('Example phrase 9!', 'Example phrase 9!'));
  assert.throws(() => auth.validate('lowercaseonly', 'lowercaseonly'), /12 characters/);
  assert.throws(() => auth.validate('É'.repeat(37)+'9a!', 'É'.repeat(37)+'9a!'), /72 bytes/);
  assert.throws(() => auth.validate('Example phrase 9!', 'different'), /do not match/);
});

test('recovery requests use the exact production Pages URL', async () => {
  const {auth,calls} = harness([ok({})]);
  await auth.recover('member@example.test');
  const url = new URL(calls[0].url);
  assert.equal(url.pathname, '/auth/v1/recover');
  assert.equal(url.searchParams.get('redirect_to'), 'https://jofforka.github.io/BDS-CREATIVE-STUDIO/reset-password.html');
  assert.equal(JSON.parse(calls[0].body).email, user.email);
  assert.equal(calls[0].headers.Authorization, undefined);
});

test('recovery is restricted to a Supabase-verified recovery token and user', async () => {
  const {auth,calls} = harness([ok({access_token:'recovery-jwt',user}),ok(user),ok(user),{status:204}]);
  await assert.rejects(auth.verifyRecovery('signed-in-jwt'), /Invalid recovery link/);
  const token = await auth.verifyRecovery('a'.repeat(56));
  assert.equal(token,'recovery-jwt');
  assert.equal(JSON.parse(calls[0].body).type,'recovery');
  assert.equal(calls[1].headers.Authorization,'Bearer recovery-jwt');
  await auth.updatePassword(token,'Example phrase 9!');
  await auth.revoke(token);
  assert.equal(calls[2].method,'PUT');
  assert.match(calls[3].url,/logout\?scope=global$/);
});

test('expired recovery or a mismatched user cannot produce a reset session', async () => {
  const expired = harness([{status:403,data:{error_code:'otp_expired'}}]);
  await assert.rejects(expired.auth.verifyRecovery('a'.repeat(56)), error => error.code === 'otp_expired');
  assert.equal(expired.calls.length,1);
  const mismatch = harness([ok({access_token:'jwt',user}),ok({id:'different-user'})]);
  await assert.rejects(mismatch.auth.verifyRecovery('b'.repeat(56)),/Invalid recovery session/);
});

test('change verifies the active user and their current password before using a fresh token', async () => {
  const {auth,calls} = harness([ok(user),ok({access_token:'fresh-jwt',user}),ok(user),{status:204}]);
  const token = await auth.reauthenticate('existing-jwt','Current password 1!');
  await auth.updatePassword(token,'New password phrase 9!');
  await auth.revoke(token);
  assert.equal(calls[0].headers.Authorization,'Bearer existing-jwt');
  assert.deepEqual(JSON.parse(calls[1].body),{email:user.email,password:'Current password 1!'});
  assert.equal(calls[2].headers.Authorization,'Bearer fresh-jwt');
  assert.equal(calls[3].headers.Authorization,'Bearer fresh-jwt');
});

test('bad current password and wrong account stop before mutation', async () => {
  const bad = harness([ok(user),{status:400,data:{error_code:'invalid_credentials'}}]);
  await assert.rejects(bad.auth.reauthenticate('active','wrong'),/current password/);
  assert.equal(bad.calls.length,2);
  const other = harness([ok(user),ok({access_token:'fresh',user:{id:'other'}})]);
  await assert.rejects(other.auth.reauthenticate('active','password'),/account could not be verified/);
  assert.equal(other.calls.length,2);
});
