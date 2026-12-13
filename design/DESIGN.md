# Design: SettleYaar (mint and orange)

Name: **SettleYaar**. Tagline: **Money sorted. Friendship untouched.**
Phone-first, one centred column (max 430px). Soft mint background, white cards, orange for actions, green for "money coming back". Based on the reference screen the user shared.

## Colours
| Use | Colour |
|---|---|
| Actions, active tab, + button | Orange `#EF5B3A` to `#F58A4F` |
| Text | Navy `#0F1B3D`; soft text `#5F6C85` |
| Page background | Mint `#EAF8F1` |
| Chips and highlights | Light green `#D6F1E1` on dark green text |
| Money you get back | Green `#1E8E5A` (with a + sign) |
| Money you owe | Red `#D13F2B` (with a − sign) |

Money is never shown by colour alone: there is always a + or − sign and the words.

## Pages (bottom bar: Home, Groups, +, Activity, You)
- **Home:** logo and name, headline "Settle up, stay close.", beach banner (drawn from emoji; swap for real art later), "You're owed ₹X" card with Settle up, the open trip with its payments to square up, recent activity.
- **Groups:** a card per trip, settled trips below, and the new-trip form.
- **Activity:** latest expenses across all trips.
- **You:** change your name; plain note that there is no login.
- **Trip page:** header in the trip colour, settle-smart card, friends, balances (tap for "Why this amount?"), timeline with notes and "How was this split?". The + button adds an expense.

## Trip colours (picked when creating a trip)
Indigo, Coral, Lime, Marigold, Magenta, Peacock. Each is a soft gradient used on the trip's header and its home card. Text on Lime and Marigold is dark; on the others it is white.

## Screens
- **Your trips (home):** a colourful card per trip with its picture, a status chip ("You're owed ₹640", "You owe ₹220", "All square", "No expenses yet", "All settled 🎉") and a stack of friends' initials. Settled trips move to a "Settled" list below. Under the cards: the "Start a new trip" form with name, your name, colour and picture.
- **Trip page:** header in the trip's colour with total spent; a lime "settle smart" card ("2 payments settle everyone") or a lime "All settled" banner; friends; balances (tap one for "Why this amount?"); a timeline of expenses grouped by day, each with an optional note and "How was this split?".
- **Pop-ups (from the bottom):** add friends, add expense (with optional note), settle smart (with a Nudge button on payments owed to you), why this amount, how was this split, nudge, share link, confirm delete.

## Nudge
Pick a tone (gentle, quick, playful), see the message, then the phone's share menu opens. The person sends it themselves. Nothing is stored or sent by the app.

## Motion
Confetti when a trip becomes settled. It is switched off for people who asked their phone for less motion.

## Type
Poppins (400, 500, 600, 700). Form text is 16px so phones don't zoom in.
