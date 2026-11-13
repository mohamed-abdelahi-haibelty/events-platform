/** Do Not Track is checked before import, initialisation and every capture. */
export function allowsAnalytics(): boolean {
  return (
    typeof navigator !== "undefined" &&
    navigator.doNotTrack !== "1" &&
    navigator.doNotTrack !== "yes"
  );
}
