import { takeInstallPrompt } from "@/lib/pwa/install-prompt";

export async function requestNativeInstall() {
  const prompt = takeInstallPrompt();
  if (!prompt) return "unavailable";
  try {
    await prompt.prompt();
    return (await prompt.userChoice).outcome;
  } catch {
    return "unavailable";
  }
}
