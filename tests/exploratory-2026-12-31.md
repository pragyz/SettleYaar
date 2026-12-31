# Exploratory testing: 2026-12-31

Done in Chrome with temporary groups on the real database (all deleted afterwards).

**Held up well:** blank and odd names, special characters, duplicate friends, zero, letters, paise and very large amounts, uneven splits,
part payments, a second payment while one waits, confirming, undoing, no internet, broken links, wrong file types for bills, bill photos,
and asking the database directly for data without a group link (refused).

**Found and fixed**
1. The phone's back button left the page when a pop-up was open. It now closes the pop-up.
2. Confirming a payment the payer had just undone showed an error but kept the old list. The list now refreshes.
3. No warning when recording more than is owed, or when deleting an expense after payments. Both now explain what happens.
4. Names with an emoji showed a broken symbol in the circle.
5. The app said "trip" in some places and "group" in others. It now says "group".

**Checks after the fixes:** money maths 31 of 31, main click-through 26 of 26, new checks 11 of 11.

**Not tested:** iPhone, a real UPI payment, and login by email code.
