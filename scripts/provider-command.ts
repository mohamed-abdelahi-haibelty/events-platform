import { execFile } from "node:child_process";

export class ProviderCommandError extends Error {}

/** Provider errors can include credentials; only the executable and exit status escape. */
export async function providerCommand(
  command: string,
  args: string[],
  input?: string,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      command,
      args,
      { env: { ...process.env, DEBUG: "", NO_COLOR: "1" }, maxBuffer: 8 * 1024 * 1024 },
      (error, stdout) => {
        if (error)
          reject(new ProviderCommandError(`${command} ${args.slice(0, 2).join(" ")} failed.`));
        else resolve(stdout.trim());
      },
    );
    child.stdin?.end(input);
  });
}
