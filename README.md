# Pushpak

Multi-school web app, hosted on GitHub Pages, backed by Firebase (project `pushpak-a24d8`).

## Flow

1. **School page** (`index.html`): the user enters School Name and School Code. The app looks up `schools/{CODE}` in Firestore and checks that the name matches and the school is active.
2. **Login** (`login.html`): Blue theme with Parents, Captain and Admin tabs, signing in with Firebase Authentication.
3. **Signed-in pages**: `admin.html` (add captains and parents, turn them on/off), `captain.html` and `parent.html` (placeholders for now).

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

## Run locally

```
python3 -m http.server 8000
```
Then open http://localhost:8000.
