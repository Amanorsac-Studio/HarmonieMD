# HarmonieMD sign-up emails through Resend

Supabase's built-in email sender only sends a few emails an hour, so on a busy day sign-up codes stop
arriving. These steps send them through the studio's Resend account from `harmoniemd@amanorsac.studio`
(amanorsac.studio is already verified in Resend, so there is no DNS to change).

## 1. A Resend key just for HarmonieMD
Resend → API Keys → Create API key
- Name: `HarmonieMD Supabase SMTP`
- Permission: **Sending access**, Domain: **amanorsac.studio**
- Copy the key (`re_…`). It is shown once. Don't paste it anywhere but step 2.

## 2. Supabase custom SMTP
https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/auth/smtp → Enable custom SMTP

| Field | Value |
|---|---|
| Sender email | `harmoniemd@amanorsac.studio` |
| Sender name | `HarmonieMD` |
| Host | `smtp.resend.com` |
| Port | `465` |
| Minimum interval between emails | `30` seconds |
| Username | `resend` |
| Password | the `re_…` key from step 1 |

Save.

## 3. Allow more emails an hour
https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/auth/rate-limits
Set **Rate limit for sending emails** to `100` per hour (Resend's free plan allows 100 a day, 3,000 a month).

## 4. The branded emails
https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/auth/templates
For each template, set the subject and paste the whole file as the message body:

| Template | Subject | File |
|---|---|---|
| Confirm signup | `Your HarmonieMD code: {{ .Token }}` | `confirm-signup.html` |
| Reset password | `Your HarmonieMD reset code: {{ .Token }}` | `reset-password.html` |
| Change email address | `Confirm your new HarmonieMD email` | `change-email.html` |

The app asks for the 6-digit code (`{{ .Token }}`); the button is there for people who open the email on
the same device.

## 5. Site URL
https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/auth/url-configuration
- Site URL: `https://harmoniemd.amanorsac.studio`
- Redirect URLs: add `https://harmoniemd.amanorsac.studio/**`

## Check
Sign up with a new address on harmoniemd.amanorsac.studio. The email should arrive within a minute from
HarmonieMD <harmoniemd@amanorsac.studio>, and show in Resend → Emails.
