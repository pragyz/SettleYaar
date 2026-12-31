# Acceptance checks

The app must pass all of these. Each one is: when I do X, I should see Y.
Amounts are whole rupees. "Me" is Asha in every check.

## 1. Start a trip
When I open the app, type the trip name "Goa" and my name "Asha", and tap Create trip,
I should see the Goa trip page with "1 friend", "Asha (you)" in the friends list, and a total of ₹0.

## 2. Empty trip
When I open a trip that has friends but no expenses,
I should see "No expenses yet", every balance at ₹0 saying "all square", and, if I tap Settle up, a message that there is nothing to settle yet.

## 3. Add friends
When I add Ravi and then Meera to the Goa trip,
I should see three friends: Asha (you), Ravi and Meera. When I try to add Ravi a second time, I should see a message that Ravi is already on the trip, and no second Ravi.

## 4. Settle up: the main example
Trip "Goa", friends Asha, Ravi, Meera. When Asha pays 3000 for the hotel and Ravi pays 600 for dinner, both split between all three,
I should see: Meera pays Asha 1200, Ravi pays Asha 600.
(Balances: Asha +₹1,800, Ravi −₹600, Meera −₹1,200. Total spent ₹3,600.)

## 5. A split between only some friends
When Meera pays 300 for a cab and I split it between Meera and Ravi only (Asha unticked),
I should see Asha stays at ₹0 "all square", Meera is owed ₹150, Ravi owes ₹150, and Settle up shows one line: Ravi pays Meera ₹150.

## 6. The leftover rupee
When Asha pays 100 for snacks and I split it between all three,
I should see a hint while typing that one person pays ₹1 extra, balances of Asha +₹66, Ravi −₹33, Meera −₹33 (they add up to zero), and Settle up showing Ravi pays Asha 33 and Meera pays Asha 33.

## 7. Bad entries are refused
When I try to save an expense with no title, or with an amount of 0 or empty, or with nobody ticked in the split,
I should see a short message saying what to fix, and no expense is added.
When I type an amount with paise, like 12.5, I should not see it turn into a different amount: it must be refused or shown clearly as whole rupees.

## 8. Data stays, and a trip can be removed
When I reload the page, I should still see all my trips, friends and expenses.
When I delete a trip and confirm, I should see it gone from the trips list, and after a reload it is still gone.

## 9. Payments
When Ravi taps "I've paid" for ₹600 to Asha, I should see it under "Waiting to be confirmed", and his balance stays the same.
When Asha taps "Yes, I got it", Ravi should become "all square". If she removes the payment, the ₹600 is owed again.

## 10. Groups are easy to start and remove
From Home, Groups or the + button, I should be able to start a new group.
Inside a group, tapping the three dots should show Delete group. It asks me to confirm, and then the group is gone from my list.

## 11. Cash or UPI
When I record a payment, I can pick Cash or UPI, or skip it. The choice shows in the group and in Activity, like "Payment received · Cash".

## 12. Change who I am
If I picked the wrong name, I can tap the three dots in the group, tap "You are ...", and pick another name.

## 13. Share that I paid
After I tap "I've paid", I should see "Share update on WhatsApp". It opens WhatsApp with the amount and the group link already written. I choose the chat and press send.
