# Pushpak

Multi-school web app, hosted on GitHub Pages, backed by Firebase (project `pushpak-a24d8`).

## Flow

1. **School page** (`index.html`): the user enters School Name and School Code. The app looks up `schools/{CODE}` in Firestore and checks that the name matches and the school is active.
2. **Login** (`login.html`): placeholder for now; shows the selected school.

## Setup

1. **Firebase config**: in the Firebase console open *Project settings > General > Your apps*, add a Web app if there isn't one, and copy its config into `js/firebase-config.js`.
2. **Firestore**: create a Firestore database (*Build > Firestore Database*), then paste `firestore.rules` into the *Rules* tab and publish.
3. **Add a school**: in Firestore create collection `schools`, and add a document whose **Document ID is the school code in UPPERCASE** (e.g. `SPS001`) with fields:
   - `name` (string): e.g. `Sunrise Public School`
   - `active` (boolean): `true`
4. **GitHub Pages**: *Settings > Pages*, Source: *Deploy from a branch*, Branch: `main`, folder `/ (root)`.
5. **Authorized domains**: in Firebase *Authentication > Settings > Authorized domains*, add `vishalsaxen.github.io` (needed later for login).

Name matching ignores upper/lower case and extra spaces. Codes are always uppercased.

## Run locally

```
python3 -m http.server 8000
```
Then open http://localhost:8000.
