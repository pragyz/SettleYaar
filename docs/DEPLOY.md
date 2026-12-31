# Putting SettleKaro online (one time)

## 1. Switch on payments (Supabase)
Supabase > project `split-with-friends` > **SQL Editor** > **New query**. Paste everything in `db/001_payments.sql` and press **Run**. Then do the same with `db/002_payment_method.sql`, which adds the Cash / UPI label.
It only adds things; your trips stay as they are. Until you do this, the app works but hides the payment buttons.

## 2. Host it on Vercel
1. Log in to vercel.com with GitHub > **Add New** > **Project** > pick this repository > **Import**.
2. Framework: **Other**. Leave the build settings empty. No keys to add. Press **Deploy**.

## 3. Rename in Supabase
In the login emails (see `LOGIN_SETUP.md`), change SettleYaar to SettleKaro in the sender name, subject and message.

## Keep the old address running
Keep GitHub Pages on, and don't rename the GitHub repository yet: either one would break trip links already shared.
A new address also starts with an empty trip list on each phone. Logging in, or opening a trip link there, brings trips back.
