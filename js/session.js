import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { auth, db } from "./firebase.js";
import { getSchool } from "./school.js";

// Reads the signed-in person's record from users/{uid}.
export async function loadProfile(uid) {
  const snap = await getDoc(doc(db, "users", uid));
  return snap.exists() ? { uid, ...snap.data() } : null;
}

// Makes sure someone with this role, at the selected school, is signed in.
// Otherwise sends them back to the login page. Resolves with their profile.
export function requireRole(role) {
  return new Promise((resolve) => {
    const school = getSchool();
    if (!school) return window.location.replace("index.html");
    const stop = onAuthStateChanged(auth, async (user) => {
      stop();
      if (!user) return window.location.replace("login.html");
      try {
        const profile = await loadProfile(user.uid);
        if (!profile || profile.role !== role || profile.schoolCode !== school.code || profile.active === false) {
          await signOut(auth);
          return window.location.replace("login.html");
        }
        resolve({ profile, school });
      } catch (err) {
        console.error(err);
        await signOut(auth);
        window.location.replace("login.html");
      }
    });
  });
}

export async function logout() {
  await signOut(auth);
  window.location.href = "login.html";
}
