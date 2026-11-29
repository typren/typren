// Apart from git.ts, which spawns processes, so the browser editor and the
// root entry can import these without pulling in node:child_process.
import type { GitRepo } from "./git";

/** A git failure whose message is a plain-language reason the person saving
 *  or pushing can act on, not git's own text. */
export class GitError extends Error {
  override name = "GitError";
}

export const GIT_NO_BRANCH = "Check out a branch in your site folder to save.";

/**
 * Runs `write` and commits `files` (absolute, inside the checkout) as one
 * change: a detached HEAD is refused before anything is written, and a
 * failed write or commit runs `restore` to put the written files back before
 * the error (a plain-language `GitError` for the commit) is rethrown. `files` may be a function, read
 * once the write is done, for a write that only knows its paths afterwards.
 */
export async function commitOrRestore<T>(
  git: GitRepo,
  files: string[] | (() => string[]),
  message: string,
  restore: () => unknown,
  write: () => Promise<T>
): Promise<T> {
  if (!(await git.outgoing()).branch) throw new GitError(GIT_NO_BRANCH);
  try {
    // Inside the try: a write that throws part-way is put back too.
    const result = await write();
    await git.commit(typeof files === "function" ? files() : files, message);
    return result;
  } catch (e) {
    await restore();
    throw e;
  }
}
