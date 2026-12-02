import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** A filesystem-backed gh executable for real uploader subprocess tests. No network. */
export function mockReleaseCli(root) {
  const bin = join(root, "mock-bin");
  mkdirSync(bin);
  const gh = join(bin, "gh");
  writeFileSync(gh, `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const args = process.argv.slice(2);
const directory = path.join(process.cwd(), "mock-release", args[2]);
fs.mkdirSync(directory, { recursive: true });
if (args[0] === "run" && args[1] === "list") { process.stdout.write("[]"); process.exit(0); }
if (args[0] !== "release") throw new Error("Only fixture Release commands are supported");
if (args[1] === "view") process.stdout.write(JSON.stringify({ assets: fs.readdirSync(directory).map((name) => ({ name })) }));
else if (args[1] === "download") process.stdout.write(fs.readFileSync(path.join(directory, args[args.indexOf("-p") + 1])));
else if (args[1] === "upload") fs.copyFileSync(args[3], path.join(directory, path.basename(args[3])), fs.constants.COPYFILE_EXCL);
else throw new Error("Unsupported fixture command");
`);
  chmodSync(gh, 0o755);
  return { PATH: `${bin}:${process.env.PATH}`, GH_TOKEN: "fixture", GITHUB_REPOSITORY: "fixture/repo" };
}
