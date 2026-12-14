import type { TestContext } from "node:test";

/** Sets an environment variable for one test and restores it afterwards. */
export function setEnv(context: TestContext, name: string, value: string) {
  const previous = process.env[name];
  process.env[name] = value;
  context.after(() => {
    if (previous === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = previous;
    }
  });
}
