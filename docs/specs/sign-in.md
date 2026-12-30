# Sign-in and people

Signing in and out, the user menu, people's names, and who added and last changed each record. Part of [the spec](../spec.md), which has the index.

## Requirements

**R26. Sign-in.** Nobody sees or changes anything in Accountable without signing in, with an email and password.

- Signed out, every address shows the sign-in screen. After signing in, the person lands on the page they asked for, or on the Dashboard if they opened `/`.
- There is no sign-up page. The owner adds and removes people in Supabase's dashboard. The app has no password reset.
- Everyone who can sign in can do everything. There are no roles.
- A person stays signed in on their browser, through a reload and a restart, until they sign out or their session ends.
- Signing out signs out every tab of that browser, and leaves the person's other devices signed in. No record stays on the screen or in the page's memory.
- Every API route refuses a request without a valid sign-in, except the health check (4.5). The backend checks each request, and takes the person from the sign-in token. It never takes them from anything else in the request.
- A person who is removed in Supabase can no longer sign in. A session already open can last until its current token runs out, one hour by Supabase's default.

**R27. Who added and last changed each record.** Each organization, contact, deal and activity records the person who added it and the person who last changed it.

- A detail page shows "Added by Jane Smith on 23 Nov 2026". Once the record has been changed, it also shows "Last changed by Sam Lee on 2 Dec 2026".
- An activity in a timeline shows "Added by Jane Smith", and "Last changed by Sam Lee" once it has been changed.
- A change the app makes to a linked record counts as a change by the person who caused it. This covers a contact that becomes a customer (R14) and a link cleared by a delete (R8). Moving a card within its column changes no record's details, so it doesn't count.
- The sample data is added by "Sample data". A record from before Accountable kept this shows "Not recorded".
- The tables, the pipeline cards and the stage change entries don't show a person.

**R28. Names come from the email.** jane.smith@company.com shows as Jane Smith, with the initials JS. There is no name to set up or edit.

**R29. The user menu.** A button with the person's initials sits at the right of the top bar on every page. It opens a menu with their name and email, the theme (R25) and Sign out.

## 4.3 Data model

**people**: id (the person's id in Supabase Auth), email, name. Holds no password. A person's row is added or brought up to date in the same transaction as each thing they save, so someone who has only looked has no row.

**created_by** and **updated_by**, on organizations, contacts, deals and activities: the id of a person, or empty for a record from before they were kept. They are set wherever `created_at` and `updated_at` are set.

A person removed in Supabase keeps their row, so their records still show their name.

## 4.4 Rules

- `person_name(email)`: takes the part before the @, drops anything from a + on, splits the rest at dots, underscores and hyphens, and gives each word a capital. If nothing is left, it returns the email.
- `initials(name)`: the first letters of the first and last words, in capitals. A name of one word gives one letter, so info@company.com shows as Info, with the initial I.

## 4.5 API

| Method and path | Purpose |
|---|---|
| GET /api/me | The signed-in person's name, initials and email, and the team's time zone (R30). |

- Each request carries the token as `Authorization: Bearer <token>`.
- 401 when the token is missing, wrong or out of date. 503 when the backend can't fetch the keys it needs to check a token, so a fault at Supabase doesn't look like a bad sign-in.
- Each organization, contact, deal and activity comes back with `created_by` and `updated_by`, as names. A request that tries to set either gets a 422.

## 4.7 Screens

**Sign-in**: no sidebar and no top bar. One panel sits in the middle of the page background, with the Accountable wordmark, the heading "Sign in", an Email field, a Password field and a Sign in button. The email field has focus. It opens in the theme saved in the browser.

| When | Message |
|---|---|
| A field is empty | "Enter your email." or "Enter your password.", beside the field |
| The email or password is wrong | "Wrong email or password." It doesn't say which. |
| Too many tries | "Too many tries. Wait a few minutes, then try again." |
| Supabase can't be reached | "Can't reach the sign-in service. Check your internet connection." |
| The session has ended | "Your session has ended. Sign in again." |

While it signs in, the button is off and says "Signing in…". After an error the email stays, and the password field is cleared and takes focus.

**User menu**: the button opens a floating panel (4.8) under itself. From the top: the name, the email, a group of radio buttons labelled "Theme" with Light, Dark and System, and a Sign out button. Choosing a theme applies it at once and leaves the menu open. Until the name has loaded, the button shows a person icon and is called "Your menu", and the panel says "Loading…", or "Your name did not load." if it failed. The theme and Sign out work all the same.

## 4.8 Visual design

- The user menu's button is a Sea Mist circle with the initials in Midnight, 8.3:1, in both modes. A screen reader hears the person's name, such as "Jane Smith, menu".
- The Sign in button is a primary button, Sea Green. Sign out is a secondary button, Sea Mist.

## 4.9 Frontend: sign-in and the user menu

- `auth.ts` signs in and out through `@supabase/auth-js`. The browser sends the email and password straight to Supabase Auth, so they never reach Accountable's backend.
- The browser learns the Supabase address and the publishable key from `GET /config.json`, which the backend serves without a sign-in. Both are public by design. The browser never holds any other key. If it doesn't load, the page tries three times over about three seconds, then shows the sign-in screen with the "Can't reach the sign-in service" message. Signing in tries again.
- The library keeps the session in the browser's `localStorage` and renews the token before it runs out.
- Signing out takes effect at once in every tab, with or without a connection. If the token has run out or is about to, Supabase isn't told, and the browser only forgets the session.
- If someone else signs in from another tab, every page starts afresh for them, so nothing of the first person's stays on screen.
- `api.ts` adds the token to every request. After a 401 it renews the token and tries once more. If that fails too, the app clears every stored query and shows the sign-in screen. A 503 shows a message and doesn't sign the person out. Supabase being out of reach during the renewal is treated the same way.
- The user menu's button sets `aria-expanded`. Escape, a click outside or tabbing out of it closes the menu, so it never covers the control that has focus. Escape returns focus to the button.

## 4.10 Backend: checking the token

- `auth.py` checks the token's signature against the Supabase project's public keys, then its issuer, audience, expiry and role. It accepts only ES256 and RS256, and no anonymous sign-ins.
- The backend keeps Supabase's public keys for a few minutes. It fetches them again at most every 30 seconds, and waits 5 seconds after a fetch that failed, so signed-out requests can't cause a fetch each. After Supabase changes its keys, a new one can take up to 30 seconds to work.
- The check is a dependency on the whole `/api` router, so a new route is closed until someone opens it on purpose. The health check is the only open route under `/api`. Outside it, `/config.json` is open too. A signed-out request gets a 401 even when its body can't be read.
- No setting turns sign-in off. The tests use the same check, against a stand-in for Supabase Auth (4.13).

## 5. Design decisions

25\. **Supabase Auth handles passwords.** Accountable never sees or stores one. The backend checks tokens itself, which keeps each request quick. The cost is that a removed person's open session can last until its token runs out (R26).

26\. **Names come from the email.** Nobody has a profile to set up or keep current. A shared address, such as info@, shows as one person.

27\. **Who did it is kept as two columns, without a history.** They answer who added a record and who changed it last. When two people edit the same record, the last save wins.
