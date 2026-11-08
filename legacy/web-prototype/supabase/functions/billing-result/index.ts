// HarmonieMD — billing-result
// Tiny page Stripe redirects to after checkout. The user just returns to the
// desktop app; the webhook has already activated their plan.
// Deploy:  supabase functions deploy billing-result --no-verify-jwt
Deno.serve((req) => {
  const status = new URL(req.url).searchParams.get('status')
  const ok = status === 'success'
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>HarmonieMD</title></head>
<body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#0b0e1a;color:#e7e9f4;font-family:system-ui,sans-serif">
  <div style="text-align:center;max-width:420px;padding:32px">
    <div style="font-size:44px;margin-bottom:12px">${ok ? '🎉' : '🙂'}</div>
    <h2 style="margin:0 0 8px">${ok ? 'Payment complete!' : 'Checkout cancelled'}</h2>
    <p style="color:#8b93b5;font-size:14px;line-height:1.5">
      ${ok
        ? 'Your HarmonieMD plan is now active. Go back to the app — your new member limit applies immediately (the app refreshes on focus).'
        : 'No charge was made. You can close this tab and return to HarmonieMD.'}
    </p>
  </div>
</body></html>`
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
})
