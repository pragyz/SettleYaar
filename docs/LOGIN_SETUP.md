# Login setup (one time, in the Supabase website)

SettleYaar's login is optional. Without these steps the app still works, but login codes can only be sent to a few
emails an hour and the email shows a link instead of a code. Do these steps once. Nothing secret goes into any project file.

Where: supabase.com, open the project `split-with-friends`, then **Authentication**.

## 1. Send the emails from your Gmail
1. In your Google account, turn on **2-Step Verification**, then create an **App password** (name it "SettleYaar"). Google shows a 16-letter password once.
2. Supabase > Authentication > **Emails** > **SMTP Settings** > turn on **Enable custom SMTP**.
3. Fill in:
   - Sender email: your Gmail address
   - Sender name: SettleYaar
   - Host: `smtp.gmail.com`
   - Port: `465`
   - Username: your Gmail address
   - Password: the 16-letter app password (type it here only, never in a file or in chat)
4. Save.

## 2. Make the email show the 6-digit code
Supabase > Authentication > **Emails** > **Templates**. Edit both **Confirm sign up** and **Magic link**.
Use this subject: `Your SettleYaar code`
Use this message:

```
<h2>Your SettleYaar code</h2>
<p>Type this code in the app:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
<p>It expires soon. If you did not ask for it, ignore this email.</p>
```

## 3. Check
Supabase > Authentication > **Sign In / Providers** > **Email** is on. Code length 6.

## 4. Try it
Open the app > **You** > **Log in**, type your email, and enter the code from your inbox (check spam).

## What is stored
Your email lives in Supabase's login service. SettleYaar only stores a link between your account and the trips you opened
(table `account_trips`). Logging in does not make a trip private: anyone with the link can still open it.
