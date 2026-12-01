# Manual test checklist

Unit tests cover the money math, CSV import, database layer, optimizer, and planning services.
Screens are not covered by automated UI tests yet, so walk through this list on a development
build (`npm run mobile:ios`) after significant changes. Use a fresh install or **Settings → Delete
all local data** to start clean.

Tip: a sample CSV makes setup fast. Create one with three months of history, for example:

```csv
Date,Description,Amount
2026-08-01,Payroll,3200.00
2026-08-02,Rent,-1400.00
2026-08-10,Fresh Market,-420.00
2026-08-15,Noodle House,-150.00
2026-08-20,Video streaming,-17.99
2026-09-01,Payroll,3200.00
2026-09-02,Rent,-1400.00
2026-09-10,Fresh Market,-410.00
2026-09-15,Noodle House,-160.00
2026-09-20,Video streaming,-17.99
2026-10-01,Payroll,3200.00
2026-10-02,Rent,-1400.00
2026-10-10,Fresh Market,-430.00
2026-10-15,Noodle House,-140.00
2026-10-20,Video streaming,-17.99
```

## Startup and storage

- [ ] First launch shows "Unlocking your data…", then Home. No error screen.
- [ ] Settings shows "Encrypted with SQLCipher" and a version.
- [ ] In Expo Go, the app shows "Encrypted storage unavailable" and stores nothing.

## Accounts and transactions

- [ ] Activity → Add account: create "Checking" (USD, opening balance 0). It appears with a $0.00
      balance.
- [ ] Add a "Money out" transaction. The balance and Home update.
- [ ] Edit it: change amount and category. The changes persist after relaunch.
- [ ] Invalid input shows field errors: empty description, `12.345`, date `11/01/2026`.
- [ ] Add a Savings account, then Transfer $100. Both balances change, and Home income and
      expenses do not.
- [ ] Open a transfer leg: it is read-only. Deleting it removes both legs.
- [ ] Search finds transactions case-insensitively.

## CSV import

- [ ] Import the sample CSV into Checking. Columns are detected and the preview shows correct signs.
- [ ] Review shows the expected count. Import completes, and transactions appear in Activity.
- [ ] Import the same file again. Rows are flagged as likely duplicates and switched off.
- [ ] Import a file with a bad row (for example `2026-02-30`). It is listed under "can't be
      imported".
- [ ] Re-importing a file with the same header row uses the saved format.

## Categories

- [ ] Settings → Categories: edit "Dining Out" and set "Easy to cut". This saves.
- [ ] Set a minimum on an essential category (Groceries, $300). This saves.
- [ ] Assign categories to the imported transactions (Rent, Groceries, Dining Out, Subscriptions,
      Salary).

## Goals and plans

- [ ] Goals tab shows "Typical month · estimate" with income, expenses, and the months used.
- [ ] Add goal "Emergency Fund", $5,000, in 1 year, high priority. Status "On track" and a
      monthly amount appear.
- [ ] Add a goal large enough to need cuts. Status "Needs changes", and the detail screen lists
      category changes that add up to the gap.
- [ ] Switch strategies: comfort first, balanced, fastest, and custom. The plan and comparison
      update, and the custom "Don't touch" toggles take effect.
- [ ] A what-if rent increase changes the plan, and the card says "What-if estimate". Clearing it
      restores the original plan.
- [ ] Make a goal out of reach. The alternatives list a later deadline, a lower target, and the
      extra income needed.
- [ ] "Follow this plan" shows the saved-plan card with this month's actual spending. "Stop
      following" removes it.
- [ ] Link a goal to the Savings account. Its progress follows the account balance.
- [ ] Delete a goal. It disappears, and transactions are unchanged.

## Home insights

- [ ] With history, Home shows up to three insights. Goal insights open the goal.
- [ ] Spending well above the typical month in a category produces an "above your typical month"
      insight.

## Recurring payments

- [ ] With a few months of history (the sample CSV works), Activity → Recurring suggests Rent,
      Payroll, and Video streaming with a match percentage.
- [ ] Confirm one and dismiss another. Confirmed shows a monthly total, and dismissed is hidden
      behind "Show dismissed".
- [ ] A confirmed payment due within 14 days appears under "Upcoming payments" on Home.
- [ ] "Not recurring" and "Restore" return a pattern to the suggestions.

## Bank connections (mock mode)

- [ ] On the Mac: set up `services/bank-connector/.env` (see its README), then run
      `npm run connector`. It prints a URL.
- [ ] Settings → Bank connections: enter the URL (simulator: `http://127.0.0.1:8787`) and pairing
      token, then Save and test. It shows "mock mode".
- [ ] A wrong token shows "The pairing token does not match the connector."
- [ ] Connect a bank: two accounts are offered. Turn one off, then Add and sync. Only the chosen
      account appears in Activity, with a balance matching the mock bank.
- [ ] Sync now again: "0 new". The connector log shows only method, path, status, and duration.
- [ ] Recurring now suggests Netflix, Spotify, Rent, and Payroll from the synced data.
- [ ] Stop the connector, then Sync now: a clear "could not reach" message, and the connection
      shows an error.
- [ ] Disconnect, keeping data: the connection disappears and the transactions remain.
      Reconnect, then disconnect and delete data: that account disappears.

## Data deletion

- [ ] Settings → Delete all local data → confirm. The app returns to empty states.
