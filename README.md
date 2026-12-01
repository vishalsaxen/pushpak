# Pushpak

Multi-school web app, hosted on GitHub Pages, backed by Firebase (project `pushpak-a24d8`).

## Flow

1. **School page** (`index.html`): the user enters School Name and School Code. The app looks up `schools/{CODE}` in Firestore and checks that the name matches and the school is active.
2. **Login** (`login.html`): Blue theme with Parents, Captain and Admin tabs. The screen is a preview; sign-in is not connected to Firebase yet.

## Setup

1. **Firebase config**: already set in `js/firebase-config.js` (from Firebase console > Project settings > Your apps).
2. **Firestore**: create a Firestore database (*Build > Firestore Database*), then paste `firestore.rules` into the *Rules* tab and publish.
3. **Add a school**: in Firestore create collection `schools`, and add a document whose **Document ID is the school code in UPPERCASE** (e.g. `SPS001`) with fields:
   - `name` (string): e.g. `Sunrise Public School`
   - `active` (boolean): `true`
4. **Name suggestions**: so the first page can suggest names as you type, also add the name to one shared list. In Firestore create collection `directory`, document ID `schools`, with a field `names` (array) holding each school name as a string. This list holds names only; never put codes in it.
5. **GitHub Pages**: *Settings > Pages*, Source: *Deploy from a branch*, Branch: `main`, folder `/ (root)`.
6. **Authorized domains**: in Firebase *Authentication > Settings > Authorized domains*, add `vishalsaxen.github.io` (needed later for login).

Name matching ignores upper/lower case and extra spaces. Codes are always uppercased.

## Run locally

```
python3 -m http.server 8000
```
Then open http://localhost:8000.
