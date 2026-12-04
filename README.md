# Pushpak

Multi-school web app, hosted on GitHub Pages, backed by Firebase (project `pushpak-a24d8`).

## Flow

1. **School page** (`index.html`): the user enters School Name and School Code. The app looks up `schools/{CODE}` in Firestore and checks that the name matches and the school is active.
2. **Login** (`login.html`): Blue theme with Parents, Captain and Admin tabs, signing in with Firebase Authentication.
3. **Signed-in pages**: `admin.html` (live map of all buses; add captains and parents, link each parent to a bus, turn people on/off), `captain.html` (start/end a trip and share live location), `parent.html` (live map of the linked bus only).

## Accounts

Each person has a Firebase Authentication login and a Firestore record `users/{uid}` with `role` (`admin`, `captain` or `parent`), `name`, `loginId`, `schoolCode` and `active`.

- **Admins** sign in with their real email and password. The owner creates them by hand (see Setup).
- **Captains** sign in with Captain ID + 4-digit PIN, **parents** with mobile number + password. The school admin creates them from the Admin console. Behind the scenes their login email is built from the ID and school code (e.g. `parent.9876543210.gia001@pushpak-a24d8.firebaseapp.com`), see `js/accounts.js`.

## Setup

1. **Firebase config**: already set in `js/firebase-config.js` (from Firebase console > Project settings > Your apps).
2. **Firestore**: create a Firestore database (*Build > Firestore Database*), then paste `firestore.rules` into the *Rules* tab and publish.
3. **Add a school**: in Firestore create collection `schools`, and add a document whose **Document ID is the school code in UPPERCASE** (e.g. `SPS001`) with fields:
   - `name` (string): e.g. `Sunrise Public School`
   - `active` (boolean): `true`
4. **Name suggestions**: so the first page can suggest names as you type, also add the name to one shared list. In Firestore create collection `directory`, document ID `schools`, with a field `names` (array) holding each school name as a string. This list holds names only; never put codes in it.
5. **GitHub Pages**: *Settings > Pages*, Source: *Deploy from a branch*, Branch: `main`, folder `/ (root)`.
6. **Sign-in**: in Firebase *Authentication > Sign-in method*, enable **Email/Password**. Under *Settings > Authorized domains*, add `vishalsaxen.github.io`.
7. **Add a school admin**: in *Authentication > Users > Add user*, enter the admin's email and a password, then copy the new user's **User UID**. In Firestore create collection `users`, document ID = that UID, with fields `role` = `admin`, `name` (string), `loginId` = the email, `schoolCode` = the school code in capitals, `active` = `true`.

Name matching ignores upper/lower case and extra spaces. Codes are always uppercased.

## Live bus tracking

- The captain taps **Start trip** on `captain.html`. While the trip runs the phone sends its position at most every 10 s (only if the bus moved 15 m or more) plus a heartbeat every 30 s, and adds a point to the drawn route every 25 m. **End trip** stops sharing. The page keeps the screen awake; if the captain locks the phone or leaves the page, viewers see "Signal lost" (a website can't track with the screen off; a screen-off Android app is planned).
- Live data lives in **Firebase Realtime Database** (cheaper than Firestore for frequent updates watched by many parents):
  - `schools/{CODE}/live/{captainUid}`: `lat`, `lng`, `acc`, `speed`, `heading`, `ts`, `onTrip`, `online`, `name`, `bus`
  - `schools/{CODE}/trail/{captainUid}/{id}`: `lat`, `lng`, `t` (current trip's route, cleared at each Start trip)
- Who may see what is enforced by `database.rules.json`. Realtime Database rules can't read Firestore, so the Admin console mirrors access there automatically: `schools/{CODE}/captains/{uid} = true` (may share location) and `schools/{CODE}/parents/{uid} = captainUid` (may see that bus). Only `schools/{CODE}/admins/{uid} = true` is added by the owner by hand.
- In Firestore, a captain's record may have `busNo`; a parent's record has `captainUid` and `captainName`, set from the Admin console.
- Maps use Leaflet. The base map is **Google Maps** when a key is set in `js/maps-config.js` (shown through the Google Maps JavaScript API with the GoogleMutant bridge), otherwise, or if Google refuses the key, the free Esri World Street Map (English place names, no key).

- **Trip start alerts** (`js/alerts.js`, `sw.js`): when a captain taps Start trip, linked parents and the admin get an engine-start sound, a phone notification and a vibration, and the admin sees a green "started a trip" banner. Each person taps **Turn on trip alerts** once per phone (phones only allow sound after a tap, and notifications need permission). These alerts work while the Pushpak page is open; alerts with the page closed need Firebase Cloud Messaging and a Cloud Function (Blaze plan).

- **Arrival time and "bus is near"**: each parent's record can hold their child's stop (`stop: {lat, lng, setBy}` on `users/{uid}`), set by the parent ("Use my current location" or "Choose on the map") or by the admin (Set stop on the parent's row). The parent page shows "Bus reaches your stop in about N min". Road distance comes from Google (Routes API, at most 4 calls per parent per trip, scaled with straight-line distance in between) when the key allows it, otherwise straight-line x 1.35; time uses the bus's average speed over the last 5 minutes (10-40 km/h). Within 1 km it plays a horn sound and shows a notification, once per trip. Needs the latest `firestore.rules` (parents may change only their own `stop`).

- **Not going to school** (`js/absences.js`): on `parent.html` the parent taps **My child is not going to school**, types the child's name and picks Today, Tomorrow or a range of dates (e.g. 7 to 10 Dec, at most 60 days per notice), with an optional note. It is saved in Firestore `absences/{id}` (`schoolCode`, `parentUid`, `parentName`, `parentPhone`, `captainUid`, `childName`, `from`, `to` as `YYYY-MM-DD`, `note`, `createdAt`). The parent can cancel it. The captain of that bus sees a "Children not coming" list on `captain.html` (Today, Tomorrow, Later), and the admin sees every bus's list in the Admin console, where they can also remove a notice. New notices show a "New" badge and a banner, and ring a chime with a phone notification if alerts are turned on, also for notices sent while the page was closed (announced the next time it opens). Like trip alerts, these work while the page is open; alerts with the page closed need Firebase Cloud Messaging and a Cloud Function (Blaze plan). The Admin console deletes notices whose last day was more than 7 days ago. Needs the latest `firestore.rules`.
- **Drop only / Pick only** (same notices, field `kind`): above the button the parent picks a tab, **Not going**, **Drop only** (the bus skips the morning pickup and drops the child after school) or **Pick only** (the bus picks the child up in the morning and skips the drop after school), with the same date choices. `kind` is `absent`, `drop` or `pick` (older notices without it count as `absent`). Captain and admin lists tag each child and show per-day counts, e.g. "Morning pickup: skip 2 · Drop after school: skip 1", and alerts say which leg is skipped. Needs the latest `firestore.rules`.

### Live tracking setup (once)

1. *Build > Realtime Database > Create Database*, location **Singapore (asia-southeast1)**, start in **locked mode**. Check the URL shown at the top of the *Data* tab matches `databaseURL` in `js/firebase-config.js`.
2. *Rules* tab: paste `database.rules.json` and **Publish**.
3. For each school admin, in the *Data* tab add `schools` > `{CODE}` > `admins` > `{admin's User UID}` with value `true` (boolean).
4. The admin opens the Admin console once; this switches tracking on for every captain and parent link of that school.

## Run locally

```
python3 -m http.server 8000
```
Then open http://localhost:8000.
