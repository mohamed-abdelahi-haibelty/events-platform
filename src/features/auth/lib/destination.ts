/** Where signing in leads when no page asked for it: administrators go to the console. */
export function signInFallback(role: "user" | "admin"): "/admin" | "/profile" {
  return role === "admin" ? "/admin" : "/profile";
}
