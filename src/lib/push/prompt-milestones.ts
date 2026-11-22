/** Browser-local hand-off from a successful application to its destination screen. */
export function markOrganizerApplicationSubmitted(id: string) {
  try {
    sessionStorage.setItem("push-application-submitted", id);
  } catch {
    // Storage restrictions cannot interrupt navigation after the application succeeds.
  }
}

export function hasOrganizerApplicationMarker(id: string) {
  try {
    return sessionStorage.getItem("push-application-submitted") === id;
  } catch {
    return false;
  }
}

export function clearOrganizerApplicationMarker(id: string) {
  try {
    if (hasOrganizerApplicationMarker(id)) sessionStorage.removeItem("push-application-submitted");
  } catch {
    // The browser may restrict storage.
  }
}

export function hasSeenPushMilestone(key: string) {
  try {
    return localStorage.getItem(`push-offer:${key}`) === "seen";
  } catch {
    return false;
  }
}

export function markPushMilestoneSeen(key: string) {
  try {
    localStorage.setItem(`push-offer:${key}`, "seen");
  } catch {
    // The server still records dismissals if the browser restricts storage.
  }
}
