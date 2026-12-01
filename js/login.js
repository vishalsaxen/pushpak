import { getSchool, clearSchool } from "./school.js";

const school = getSchool();
if (!school) {
  // No school selected yet: send the user back to the first page.
  window.location.replace("index.html");
} else {
  document.getElementById("school-name").textContent = school.name;
  document.getElementById("school-code").textContent = school.code;
}

document.getElementById("change-school").addEventListener("click", () => {
  clearSchool();
  window.location.href = "index.html";
});
