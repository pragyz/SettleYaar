# Split with friends: Product Requirements

## 1. Problem statement
On a group trip, one person pays for the hotel, another for dinner, another for the cab. Tracking this in chats or notes gets messy. People lose track, the maths goes wrong, and settling up becomes awkward. Existing apps ask everyone to sign up, which friends often won't do.

## 2. Target users
Friend groups of 3 to 8 people on a trip in India, all on phones, who want a quick, fair way to share costs in rupees.

## 3. User personas
- **Riya, the organiser (28).** Plans the trip, pays for most bookings. Wants one place to see who owes her and to avoid chasing people.
- **Kabir, the casual friend (26).** Pays now and then. Won't install or sign up for anything. Wants to add an expense in a few seconds.
- **Meera, the one who owes (30).** Wants to know exactly how much to pay and to whom, without doing sums.

## 4. User journey
1. Riya creates a trip and gives it a name.
2. She shares the link in the group chat.
3. Friends are added to the trip.
4. During the trip, anyone adds an expense: what it was for, who paid, the amount, who shares it.
5. Anyone can check each person's balance at any time.
6. At the end, the app shows the simplest list of "who pays whom". Everyone pays up and the trip is settled.

## 5. Key pain points
- Chasing friends for money feels awkward.
- Manual sums are slow and often wrong.
- One person ends up as the unpaid "accountant".
- Sign-ups and app installs put friends off.
- Hard to see the full picture mid-trip.

## 6. Success metrics
- At least 60% of trips added 2 or more friends and 3 or more expenses.
- Adding an expense takes under 30 seconds.
- At least 50% of trips reach "settled up".
- At least 80% of visits come from phones.

## 7. MVP scope
**In:** create a trip; add friends; add expenses (what for, who paid, amount in rupees, who shares it, split equally); each person's balance; simplest "who pays whom" list; works well on a phone; no login needed. Optional login (email + code) keeps your trips on any phone.
**Out for now:** required login, unequal splits, other currencies, notifications, receipts and photos.

**Important:** in version 1, data is saved in one browser only. So the shared link only works for everyone once data moves online (the later step in the build plan).

## 8. Assumptions
- All amounts are in rupees.
- Equal split is enough for most expenses.
- Friends trust each other, so no login or approval is needed.
- Anyone with the link can add friends and expenses.
- A trip is short-lived (days to weeks), so history is not a priority.

## 9. Features
| Feature | Must-have | Nice-to-have |
|---|---|---|
| Create a trip | ✔ | |
| Add friends | ✔ | |
| Add an expense, equal split | ✔ | |
| Each person's balance | ✔ | |
| Simplest "who pays whom" list | ✔ | |
| Works well on a phone | ✔ | |
| Data saved in this browser | ✔ | |
| Shared link works on every phone (online) | ✔ (after v1) | |
| Edit or delete an expense | | ✔ |
| Mark a payment as paid, receiver confirms | ✔ (added Dec 2026) | |
| Unequal splits | | ✔ |
| Expense categories | | ✔ |
| Share a summary as text | | ✔ |

---

# Build plan
Each step is small. You check it in your browser or on your phone before we move on.

1. **Page shell.** Basic page, phone-friendly layout, empty states. *You see:* a clean page that fits your phone.
2. **Trips.** Create a trip and give it a name. *You see:* your trip still there after a refresh.
3. **Friends.** Add and remove friends. *You see:* the friend list.
4. **Expenses.** Add an expense and see the list. *You see:* expenses with who paid and who shares.
5. **Balances.** Show what each person owes or is owed. *You see:* a balance per person.
6. **Settle up.** Show the fewest payments needed. *You see:* "A pays B ₹X" lines.
7. **Polish and tests.** Check on a real phone, rupee and paise rounding, odd cases (one person, zero amount, nobody selected). Results saved in `tests/`.
8. **Go online (later).** Move data to an online database so the link works on every phone.
