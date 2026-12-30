# AI workflow: Split with friends

A phone-friendly web app for splitting trip costs among friends. No login. Live at https://pragyz.github.io/SettleYaar/

(The app was renamed from SettleYaar to SettleKaro on 2026-12-30. The old web address keeps the old name.)

## 1. AI tools used

| Tool | What I used it for |
|---|---|
| Claude Code (in VS Code) | My main assistant. It wrote the PRD, the code, the tests and this document, and ran commands for me. I planned with it before it wrote any code. |
| My own Claude skills (`write-prd`, `ai-workflow-doc`) | Saved the way I like a PRD and this document written, so I can reuse them in other projects. |
| A design file (`Trip Home.dc.html`) | I attached it. It holds 8 screen options. Claude built option 2a, "Peach Glass", because it was closest to my reference screenshot. (Which tool made the file isn't recorded in it. Please confirm.) |
| Supabase (through Claude's connected tools) | The online database: created the project, the tables, the locks and the rules, and checked them. |
| GitHub and GitHub CLI | Stores the code (a public repository) and pushes changes. |
| GitHub Pages | Hosts the live app so the link works on any phone. |
| Claude in Chrome (browser extension) | Clicked and typed in the live app like a user, for the acceptance checks. |
| Python's built-in web server | Previewed the app on my computer at `localhost:8000` while building. |
| macOS script runner | Ran the money-maths tests without installing anything. |

## 2. The most important prompts

1. **"Create CLAUDE.md in this folder, under 10 lines, saying who I am and how to work with me: I'm a product manager learning to build small web apps with AI… Explain everything in plain English… ask about the product and its users, not technology…"**
   Produced: `CLAUDE.md`, which every later session reads. Later extended with the project's folders and rules.

2. **"I want to build 'Split with friends'… No login. It must work well on a phone. Write a PRD of at most 2 pages… plain HTML, CSS and JavaScript files, nothing to install… Then propose a step-by-step build plan. Don't write any code yet."**
   Produced: the folder structure, `docs/PRD.md` (9 sections) and an 8-step build plan. I approved the plan before anything was built.

3. **"Build version 1 from the plan, matching the screens in design/… save everything in the browser (localStorage), not online… Then start the app for me and give me the link."**
   Produced: the working app (`index.html`, `css/styles.css`, `js/store.js`, `js/calc.js`, `js/app.js`), `design/DESIGN.md`, 20 money-maths checks, and a local link.

4. **"who am i in the app? there is no way to enter my name in the app"**
   Produced: a "Your name" field when creating a trip, "(you)" next to my name, "Who paid?" starting on me, and a "Which one is you?" tap for trips made elsewhere.

5. **"Write docs/ACCEPTANCE.md: 6 to 8 checks… Then test the app against every check, in the browser, clicking and typing like a real user… Fix anything that fails and test again. Clean up the test trips at the end."**
   Produced: `docs/ACCEPTANCE.md` (8 checks). Reading the code found two bugs before testing (typing 12.5 became ₹125, and there was no way to delete a trip); both were fixed. The final run on the live site passed 8 of 8, with 22 screenshots in `tests/screenshots/` and a results file.

6. **"Before we touch Supabase: propose how the app's data should be stored online, in plain words… There is no login… say this plainly. Show it as small tables. Don't create anything yet."**
   Produced: a proposal of 4 tables, a who-can-do-what rules table, and a plain warning that the link code is not real privacy.

7. **"Yes, create them with the 30-day hide"**
   Produced: a Supabase project (Mumbai), the 4 tables, locks so the app can't read them directly, 8 named requests, and a nightly job that erases hidden trips after 30 days. Testing caught a bug that would have stopped that nightly job; it was fixed and retested.

8. **"Yes, connect the app now", then "Yes, put it on GitHub Pages"**
   Produced: `js/api.js` and `js/config.js`, a rewritten `js/app.js` and `js/store.js`, a Share link button, loading and offline screens, and the live site.

## 3. What I changed or decided myself

- **The product:** a group-trip app with no login, rupees only, equal splits, built phone-first.
- **How to work with me:** plain English, product questions instead of technical ones, short answers.
- **The plan:** version 1 saves in the browser, and a later step moves it online.
- **The folder layout** and what each folder is for.
- **The rules in `CLAUDE.md`:** plain files with nothing to install, no secrets in any file, and **whole rupees with no paise**. That last rule replaced Claude's own plan of counting paise.
- **The design:** I supplied the reference screenshot and design file.
- **A gap I spotted:** the app never asked who I was.
- **The tests I wanted:** the Goa example (Asha, Ravi, Meera), plus an empty trip, a split between only some friends, and the leftover rupee. I insisted on testing in a real browser, keeping older test runs, and cleaning up afterwards.
- **Safety choices:** "hide a deleted trip for 30 days" instead of erasing it at once, and creating the Supabase project only after I said yes.
- **Sharing:** I made the GitHub repository public, kept secrets and my personal Claude settings out of it, and asked for GitHub Pages.

Everything not listed here was an AI default that I accepted.

## 4. Key trade-offs

| Choice | Gained | Given up |
|---|---|---|
| **No login** | Friends join with one link and nothing to sign up for | Anyone with the link can see and change the trip. There's no record of who did what, no undo, and access can't be taken back. |
| **Browser-only first, online second** | A working app quickly | The version 1 link couldn't work for other people. Old test trips saved in my browser didn't carry over. |
| **Whole rupees only** | Simple maths, nothing odd on screen | An uneven split gives the extra rupee to the first people in the list, so it isn't perfectly fair over many expenses. |
| **Locked tables and 8 named requests** | The app can only do what I allowed, even without a login | More database code to keep up to date than simply opening the tables |
| **"Delete" hides for 30 days** | A careless tap can be undone | The data stays for 30 days after "delete". There's no restore button yet. |
| **Plain HTML, CSS and JavaScript** | Nothing to install, easy to host | `js/app.js` builds every screen by hand, so it will get harder to change as it grows |
| **Key and code in a public repository** | Free hosting and easy sharing | Anyone can read the database address. Only the locks keep the data safe. |
| **Refresh every 20 seconds** | Simple and reliable | A friend's new expense can take up to 20 seconds to show |

**What was and wasn't tested:** all 8 acceptance checks passed on the live site in desktop Chrome at phone width. It has not been tried on a real phone, or with a second phone opening the same link.

## 5. Technical concepts this project used

| Concept | In plain words | In this project |
|---|---|---|
| **PRD** | A short document saying what to build, for whom, and why. | `docs/PRD.md` |
| **CLAUDE.md** | A note the AI reads at the start of every session about you and the project. | `CLAUDE.md` |
| **Skill** | A saved set of instructions the AI follows when I type a short command. | `write-prd` and `ai-workflow-doc`, kept in my own Claude settings (not in this repository) |
| **Design system** | A short list of colours, fonts and shapes so every screen looks like the same app. | `design/DESIGN.md` and the "Peach Glass" look in `css/styles.css` |
| **HTML, CSS, JavaScript** | HTML is the page's content, CSS is how it looks, JavaScript is what it does. | `index.html`, `css/`, `js/` |
| **localStorage** | A small notebook a website keeps inside your own browser. It stays on that device. | `js/store.js`. It first held whole trips. Now it only remembers which trips this phone opened and who "you" is. |
| **Whole-number money maths** | Working in whole rupees avoids tiny rounding errors. | `js/calc.js`: equal shares, balances, and the fewest "who pays whom" payments |
| **Database table** | A spreadsheet tab. Each row is one thing, each column is one detail about it. | Four tabs in Supabase: trips, friends, expenses, expense_shares (`docs/DATABASE.md`) |
| **Locks and named requests** | The tabs are locked. The app can only use a few set requests, and each must show the trip's code. | The 8 requests: create_trip, get_trip, add_friend, remove_friend, add_expense, delete_expense, delete_trip, restore_trip |
| **Public (publishable) key and its rules** | A key made to sit in a web page. It isn't secret, so the locks do the protecting. | `js/config.js`, with the rules in `docs/DATABASE.md` |
| **API request** | The app asking the online database for something over the internet. | `js/api.js` |
| **Long random link code** | A 32-character code in the link. It can't be guessed, but anyone who has the link can use it. | `trips.code`, and links like `…/#/t/<code>` |
| **Hiding instead of deleting** | Mark something deleted and erase it later, so mistakes can be undone. | `trips.deleted_at` and the nightly job that erases trips hidden for 30 days |
| **Tests and acceptance checks** | Tests check the maths automatically. Acceptance checks are "when I do X, I should see Y" scenarios. | `tests/calc-tests.js`, `docs/ACCEPTANCE.md`, `tests/results-2026-12-13.md` and `tests/screenshots/` |
| **Git commit and repository** | A commit is a saved snapshot of the project. A repository is the project plus all its snapshots. | Two commits so far ("First commit" and "Connect the app to the online database"), pushed to a public GitHub repository |
| **Deployment (hosting)** | Putting the app on the internet so other people can open it. | GitHub Pages serves the files at https://pragyz.github.io/SettleYaar/ |
