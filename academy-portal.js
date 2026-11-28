const $=id=>document.getElementById(id),status=$('portal-status'),auth=$('portal-auth'),dashboard=$('portal-dashboard'),form=$('portal-form'),submit=$('portal-submit'),email=$('portal-email'),password=$('portal-password');
const initialMode=new URLSearchParams(location.search).get('mode')==='register'?'register':'login';
let mode=initialMode,client;
const setStatus=message=>{status.textContent=message};
const config=window.BDS_ACADEMY_CONFIG||{};
const valid=(()=>{try{const u=new URL(config.supabaseUrl);return u.protocol==='https:'&&/^[a-z0-9-]+\.supabase\.co$/i.test(u.hostname)&&typeof config.supabasePublishableKey==='string'&&config.supabasePublishableKey.length>20}catch{return false}})();
function selectMode(next){
  mode=next;
  for(const [id,value] of [['tab-login','login'],['tab-register','register']]) $(id).setAttribute('aria-pressed',String(mode===value));
  password.autocomplete=mode==='register'?'new-password':'current-password';
  submit.textContent=mode==='register'?'Create account':'Sign in';
  setStatus('');
}
async function refresh(){const {data:{user},error}=await client.auth.getUser();if(error&&error.name!=='AuthSessionMissingError')throw error;const loggedIn=!!user;auth.hidden=loggedIn;dashboard.hidden=!loggedIn;if(!loggedIn){setStatus(mode==='register'?'Create a free account to access the full course.':'Sign in or create your account to continue.');return}$('portal-user').textContent=user.email||'Signed in';setStatus('Signed in successfully.');const target=$('portal-enrollments');target.replaceChildren();const {data, error:queryError}=await client.from('academy_enrollments').select('course_id,academy_courses(title,slug)').eq('student_id',user.id).limit(100);if(queryError){target.textContent='Enrolment records are not available yet.';return}if(!data?.length){target.textContent='No enrolled courses yet.'}else{for(const item of data){const row=document.createElement('div');row.className='portal-course';const heading=document.createElement('strong');heading.textContent=item.academy_courses?.title||'Course';row.append(heading);target.append(row)}}const {data:published,error:catalogError}=await client.from('academy_courses').select('id,title,slug').eq('status','published').order('title').limit(100);if(catalogError){setStatus('Signed in. Course enrollment is temporarily unavailable.');return}const enrolled=new Set((data||[]).map(item=>item.course_id));for(const course of published||[]){if(enrolled.has(course.id))continue;const row=document.createElement('div');row.className='portal-course';const name=document.createElement('strong');name.textContent=course.title;const enroll=document.createElement('button');enroll.type='button';enroll.textContent='Enroll free';enroll.addEventListener('click',async()=>{enroll.disabled=true;setStatus('Enrolling…');const {error:enrollError}=await client.from('academy_enrollments').insert({student_id:user.id,course_id:course.id});if(enrollError){setStatus(enrollError.message||'Unable to enroll.');enroll.disabled=false;return}await refresh()});row.append(name,enroll);target.append(row)}}

async function start() {
  if (!valid) return setStatus('Student access is temporarily unavailable.');
  const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  client=createClient(config.supabaseUrl,config.supabasePublishableKey,{
    auth:{flowType:'pkce',detectSessionInUrl:true,autoRefreshToken:true,persistSession:true}
  });
  const account=window.BDSPasswordSettings({
    host:$('portal-password-settings'),
    activeToken:async()=>(await client.auth.getSession()).data.session?.access_token,
    finish:async()=>{
      dashboard.hidden=true;
      location.replace('academy-portal.html?password=updated');
    }
  });
  window.BDSPasswordAuth.toggleVisibility(auth);
  window.BDSPasswordAuth.onPasswordChanged(()=>{
    account.clear();
    dashboard.hidden=true;
    location.replace('academy-portal.html?password=updated');
  });

  const updated=new URLSearchParams(location.search).get('password')==='updated';
  if(updated){
    const {error}=await client.auth.signOut({scope:'local'});
    if(error)throw error;
    history.replaceState(null,'',location.pathname);
  }
  for(const [id,action] of [['tab-login','login'],['tab-register','register']]){
    $(id).addEventListener('click',()=>selectMode(action));
  }
  selectMode(initialMode);
  auth.hidden=false;

  form.addEventListener('submit',async event=>{
    event.preventDefault();
    submit.disabled=true;
    setStatus('Processing your request…');
    try{
      const credentials={email:email.value.trim(),password:password.value};
      const registration=mode==='register';
      const result=registration
        ? await client.auth.signUp({...credentials,options:{emailRedirectTo:new URL('academy-portal.html',location.href).href}})
        : await client.auth.signInWithPassword(credentials);
      if(result.error)throw result.error;
      if(registration&&!result.data.session)setStatus('Check your email, then open the confirmation link in this browser.');
      else await refresh();
    }catch(error){setStatus(error.message||'Unable to complete your request.')}
    finally{password.value='';submit.disabled=false;}
  });
  $('portal-signout').addEventListener('click',async()=>{
    const {error}=await client.auth.signOut();
    if(error)setStatus(error.message);
    else{account.clear();await refresh();}
  });
  client.auth.onAuthStateChange(event=>{
    if(event==='SIGNED_OUT')account.clear();
    if(event!=='INITIAL_SESSION')setTimeout(()=>refresh().catch(()=>setStatus('Unable to load your learning dashboard.')),0);
  });
  await refresh();
  if(updated)setStatus('Password updated. Sign in with your new password.');
}

start().catch(()=>{
  auth.hidden=true;
  dashboard.hidden=true;
  setStatus('Student access is temporarily unavailable.');
});
