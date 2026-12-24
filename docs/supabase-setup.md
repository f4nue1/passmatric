# Setting up Supabase (free)

PassMatric uses Supabase for two things:

- **Accounts:** sign up and sign in with an email or an Ethiopian mobile number plus a
  password. Forgotten passwords are reset with a recovery code (no SMS or email needed).
- **Progress:** each student's progress is saved in a `progress` table, so it follows
  them to any phone or computer.

Study content (notes, flashcards, questions, papers) is **not** in Supabase. It stays in the
`data/` folder in git.

This takes about 10 minutes and uses the free plan.

## 1. Create the project

1. Go to [supabase.com](https://supabase.com), sign up and click **New project**.
2. Pick any name (e.g. `passmatric`), set a database password (keep it somewhere
   safe; the website doesn't need it), and pick the region closest to Ethiopia
   (e.g. a European region).
3. Wait a minute or two for the project to be ready.

## 2. Create the progress table

1. Open **SQL Editor** → **New query**.
2. Paste everything from [`supabase/schema.sql`](../supabase/schema.sql) and click **Run**.

This creates:

- the `progress` table and the security rules that let each student read and change
  **only their own** progress, and
- the password **recovery codes**: a `recovery_codes` table (students can't read it) and
  three functions the website calls to make a code, check for one, and reset a password.
  Making a code needs the student's current password; a small `recovery_password_checks`
  table counts wrong tries (students can't read it either).

The file is safe to run again. If you set up Supabase before recovery codes were added,
run the whole file once more to add them. If you set it up before new codes needed the
current password, run it again **and** publish the site (`bash tools/deploy.sh`) straight
after: until both are done, students can't make new codes.

## 3. Turn off email confirmation

Students who sign up with a phone number don't have a real email inbox, so Supabase
must not ask them to confirm one.

1. Open **Authentication** → **Sign In / Providers** → **Email**.
2. Make sure **Enable Email provider** is on.
3. Turn **Confirm email** **off** and save.
4. Turn on the setting that **requires the current password** when changing a password, and
   leave **Secure email change** on. Without them, someone holding a signed-in phone could
   go around the website and change the account's password or email. If your site is already
   live, publish it first (`bash tools/deploy.sh`): older versions of the site don't send the
   current password, so changing a password would fail.

## 4. Connect the website

1. Click **Connect** at the top of the dashboard (or open **Project Settings** → **API**).
2. Copy the **Project URL** and the **publishable key** (starts with `sb_publishable_`;
   older projects call it the **anon** key).
3. Paste them into [`js/config.js`](../js/config.js):

   ```js
   export const SUPABASE_URL = 'https://your-project.supabase.co';
   export const SUPABASE_KEY = 'sb_publishable_...';
   ```

Both values are meant to be public and are safe to commit to git. **Never** use the
`service_role` or `secret` key in the website.

## 5. Try it

Start the site (`python3 tools/serve.py`), open <http://localhost:8000>, create an
account and mark a subtopic as done. In Supabase you should now see:

- the new user under **Authentication** → **Users** (a phone number shows as
  `251…@phone.passmatric.com`), and
- one row in **Table Editor** → **progress**.

## Good to know

- **Phone numbers aren't verified.** No SMS is sent, because SMS costs money. Anyone
  could sign up with any number. Only Ethiopian mobile numbers are accepted (09… and 07…,
  written in any usual way, e.g. 0911 234 567 or +251 911 234 567).
- **Forgotten passwords.** When a student creates an account they are shown a one-time
  recovery code such as `K7QM-2XPA-9RTE` and asked to write it down. On the sign-in page,
  **Forgot password?** lets them set a new password with that code; they then get a new
  code. After 5 wrong codes, reset is locked for 15 minutes. Students who signed up
  earlier are reminded on the home page to make a code (also under **Account and password**
  in the account menu). Making a code there needs the current password, and 5 wrong
  passwords lock it for 15 minutes. Only a scrambled (hashed) copy of each code is stored.
- **A student lost their recovery code too.** Open **Authentication** → **Users**, find
  them (a phone number shows as `251…@phone.passmatric.com`) and set a new password for them.
  Then ask them to make a new recovery code from the account menu.
- **Many sign-ups at once.** Supabase limits how many sign-ups and sign-ins can come
  from one internet connection in a short time. If a whole class on one school Wi-Fi
  signs up together and gets "Too many attempts", raise the limits under
  **Authentication** → **Rate Limits**.
- **Free-plan pause.** A free project with no activity for a week is paused. Restore
  it from the dashboard; accounts and progress are kept.
- **Offline.** Students can keep studying without internet. Progress is saved on the
  device and uploaded the next time a page loads with a connection.
