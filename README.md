# PassMatric

A study website for Ethiopian students preparing for the Grade 12 national
(university entrance) exam. It covers Grade 9–12 material for the Natural and
Social Science streams. Each subject is organised by topic (Grade 9–12 together)
with notes, flashcards, exam-style practice questions and progress tracking.


## How it's organised

```
index.html            Home (after signing in)
pages/                One HTML file per page: login, streams, subjects, subject,
                      subtopic, flashcards, practice, exam, progress, account
css/main.css          Colours, fonts, layout, header and phone tab bar
css/components.css    Buttons, cards, forms, flashcards, answer options …
css/pages.css         Styles for single pages
js/app.js             Shared helpers: header, sign-in check, links, icons
js/config.js          Supabase URL and public key — fill this in first
js/supabase.js        Connects to Supabase
js/auth.js            Sign up, sign in, sign out, phone numbers, password reset
js/login-ui.js        Phone/Email switch and recovery-code box (login, account pages)
js/progress-merge.js  Combines progress from this device and the database
js/data-loader.js     Reads everything in data/
js/progress.js        Saves progress on the device and syncs it to Supabase
supabase/schema.sql   Database tables, security rules and recovery-code functions
                      (run in the Supabase SQL Editor; safe to run again)
js/<page>.js          One script per page
data/                 All study content — see docs/data-format.md
tools/check-content.py  Checks the content for mistakes and missed textbook sections
tools/serve.py        Local server that always sends the newest files
tools/make-release.sh Copies only the website into ../passmatric-site for uploading
tools/deploy.sh       Publishes the site to Cloudflare (runs make-release first)
textbooks/            Textbook PDFs for reference (kept out of git)
```



## Accounts and progress (Supabase)

Sign-in and saved progress use a free Supabase project. Until it's connected, the
login page shows a "not set up yet" message. 
Students sign in with an email address or a phone number plus a password. 
