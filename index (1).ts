import webpush from 'npm:web-push@3.6.7';

type Job = {
  device_endpoint:string;
  reminder_day:string;
  task_count:number;
  p256dh:string;
  auth_key:string;
  attempt:number;
};

function sameSecret(provided: string, expected: string) {
  const a = new TextEncoder().encode(provided);
  const b = new TextEncoder().encode(expected);
  let difference = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) difference |= (a[i] || 0) ^ b[i];
  return difference === 0;
}

function isPushEndpoint(raw:string) {
  try {
    const url = new URL(raw);
    const permitted = new Set([
      'fcm.googleapis.com','android.googleapis.com','updates.push.services.mozilla.com',
      'web.push.apple.com','api.push.apple.com','notify.windows.com',
    ]);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      (permitted.has(url.hostname) || /^[a-z0-9-]+\.notify\.windows\.com$/.test(url.hostname));
  } catch { return false; }
}

Deno.serve(async req => {
  if (req.method !== 'POST') return Response.json({ error:'Method not allowed' }, { status:405 });
  const expected = Deno.env.get('CRON_SECRET');
  if (!expected || expected.length < 32 || !sameSecret(req.headers.get('x-cron-secret') || '', expected)) {
    return Response.json({ error:'Unauthorized' }, { status:401 });
  }

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const subject = Deno.env.get('VAPID_SUBJECT');
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY');
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  if (!url || !serviceKey || !subject || !publicKey || !privateKey) {
    return Response.json({ error:'Reminder secrets missing' }, { status:503 });
  }
  try {
    const headers = { apikey:serviceKey, Authorization:'Bearer ' + serviceKey, 'Content-Type':'application/json' };
    const rest = url + '/rest/v1/';
    const claim = await fetch(rest + 'rpc/nestivity_claim_reminders', { method:'POST', headers, body:'{}' });
    if (!claim.ok) return Response.json({ error:'Unable to claim reminders' }, { status:503 });
    const jobs: Job[] = await claim.json();
    const outcomes = await Promise.all(jobs.map(async job => {
      const endpoint = encodeURIComponent(job.device_endpoint);
      const removeDevice = async () => fetch(rest + 'nestivity_push_devices?endpoint=eq.' + endpoint, {
        method:'DELETE', headers,
      });
      try {
        if (!isPushEndpoint(job.device_endpoint)) {
          const removed = await removeDevice();
          return removed.ok ? 'expired' : 'failed';
        }
        await webpush.sendNotification(
          { endpoint:job.device_endpoint, keys:{ p256dh:job.p256dh, auth:job.auth_key } },
          JSON.stringify({ count:job.task_count }),
          { vapidDetails:{ subject, publicKey, privateKey }, TTL:3600, topic:'nestivity-upcoming', timeout:8000 },
        );
        const query = 'nestivity_push_deliveries?endpoint=eq.' + endpoint + '&reminder_day=eq.' +
          encodeURIComponent(job.reminder_day) + '&attempts=eq.' + job.attempt;
        const marked = await fetch(rest + query, {
          method:'PATCH', headers, body:JSON.stringify({ sent_at:new Date().toISOString() }),
        });
        return marked.ok ? 'sent' : 'failed';
      } catch (error) {
        const status = (error as { statusCode?:number })?.statusCode;
        if (status === 404 || status === 410) {
          try { return (await removeDevice()).ok ? 'expired' : 'failed'; } catch { return 'failed'; }
        }
        return 'failed';
      }
    }));
    return Response.json({
      claimed:jobs.length,
      sent:outcomes.filter(result => result === 'sent').length,
      expired:outcomes.filter(result => result === 'expired').length,
      failed:outcomes.filter(result => result === 'failed').length,
    });
  } catch {
    return Response.json({ error:'Reminder service temporarily unavailable' }, { status:503 });
  }
});
