# Database (Supabase)

Project: `split-with-friends`, region Mumbai (`ap-south-1`). The app talks to it from `js/api.js`.

## Tabs
- **trips**: id, code (32 random characters, the secret part of the link), name, created_at, deleted_at, colour (one of 6 trip colours), emoji (the trip's picture)
- **friends**: id, trip, name (no two the same name on one trip)
- **expenses**: id, trip, title, amount (whole rupees, 1 to 1,00,00,000), paid_by, created_at, note (optional, up to 80 characters)
- **expense_shares**: expense, friend (who an expense is split between)
- **account_trips** (only for people who log in): account, trip, which friend is "you". Emails are kept by Supabase's login service, not in our tabs.

Balances and "who pays whom" are never stored. The app works them out from the expenses.
Which friend is "you" is never stored online. Each phone remembers it for itself.

## Rules
- The four tabs are locked. The app cannot read or write them directly.
- The app can only make these requests, and each one must show the trip's code:
  `create_trip`, `get_trip`, `add_friend`, `remove_friend`, `add_expense`, `delete_expense`, `delete_trip`
  (plus `restore_trip`, which has no button in the app yet).
- Logged-in people can also use `my_trips`, `link_trip`, `unlink_trip`. These refuse anyone not logged in, and only ever show your own trips.
- Limits: 30 friends and 500 expenses per trip. Names up to 20 characters, trip names and titles up to 40.
- "Delete trip" only hides the trip. A nightly job erases trips hidden for more than 30 days.
- Deleting an expense is permanent. A friend who is part of an expense cannot be removed.

## The link is not real privacy
Anyone who has a trip's link can see everything in it and change it. There is no login, so nobody
can tell who did what, and access can't be taken back. The only fix is a new trip with a new link.

## The key in js/config.js
It is a "publishable" key, made to sit in a web page. It is not a secret. The locks above are what
protect the data. Never put a "secret" or "service role" key in this project.
