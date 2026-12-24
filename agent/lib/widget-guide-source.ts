import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

export const guideSourcePath = (root: string, path: string): string => {
  const base = resolve(root);
  const target = resolve(path);
  const inside = (candidate: string) => {
    const offset = relative(base, candidate);
    return !(
      isAbsolute(offset) ||
      offset === ".." ||
      offset.startsWith(`..${sep}`)
    );
  };
  if (!inside(target)) {
    throw new Error(`guide source outside docs tree: ${path}`);
  }
  let current = base;
  const parts = relative(base, target).split(sep).filter(Boolean);
  for (const part of ["", ...parts]) {
    current = join(current, part);
    if (lstatSync(current).isSymbolicLink()) {
      throw new Error(`guide source symlink: ${current}`);
    }
  }
  if (!inside(realpathSync(target))) {
    throw new Error(`guide source real path outside docs tree: ${path}`);
  }
  return target;
};

const MDX = /\.mdx$/u;

/** The Help Centre's pages under `path`, in its sidebar order from each folder's meta.json. */
export const guidePageOrder = (root: string, path: string): string[] => {
  const directory = guideSourcePath(root, path);
  const entries = readdirSync(directory).map((name) => {
    guideSourcePath(root, join(directory, name));
    return name;
  });
  const meta = join(directory, "meta.json");
  const pages: string[] = existsSync(meta)
    ? (JSON.parse(readFileSync(meta, "utf8")).pages ?? [])
    : [];
  const names = [
    ...pages.filter((page) => !page.startsWith("---")),
    ...entries
      .map((name) => name.replace(MDX, ""))
      .filter((name) => name !== "meta.json"),
  ];
  return [...new Set(names)].flatMap((name) => {
    const full = join(directory, name);
    if (
      existsSync(full) &&
      statSync(guideSourcePath(root, full)).isDirectory()
    ) {
      return guidePageOrder(root, full);
    }
    return existsSync(`${full}.mdx`)
      ? [guideSourcePath(root, `${full}.mdx`)]
      : [];
  });
};
