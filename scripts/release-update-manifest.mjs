// Entry point for the in-app updater's release contract (see
// scripts/lib/release-update-manifest.mjs for the pure logic and odd/tasks/apk-updater.md, S8).
// Invoked by `.github/workflows/release.yml`. Subcommands:
//   generate        --badging <f> --apk <f> --tag vX.Y.Z --repo owner/name --notes <f>
//                   --signer-sha256 <hex> [--min-supported-version-code <n>]   (JSON on stdout)
//   check-monotonic --previous <file|none> --next <file>
//   parse-signers   (reads `apksigner verify --print-certs` on stdin, prints the SHA-256)
//   compare         --expected <file> --actual <file>
// Every failure prints one `release-update-manifest:` line to stderr and exits 1.

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { checkMonotonic, generateManifest, manifestsEqual, parseSignerDigest, validateManifest } from './lib/release-update-manifest.mjs';

/** Parses `--name value` pairs after the subcommand into a plain object. */
function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i];
    if (!name.startsWith('--') || argv[i + 1] === undefined) throw new Error(`bad argument: ${name}`);
    flags[name.slice(2)] = argv[i + 1];
  }
  return flags;
}

/** Returns a required flag's value or throws naming it. */
function required(flags, name) {
  if (flags[name] === undefined) throw new Error(`missing --${name}`);
  return flags[name];
}

/** Reads and parses one JSON file. */
function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** `generate`: builds, validates and prints update.json. */
function runGenerate(flags) {
  const apk = required(flags, 'apk');
  const minSupportedVersionCode = Number(flags['min-supported-version-code'] ?? '0');
  const manifest = generateManifest({
    badging: readFileSync(required(flags, 'badging'), 'utf8'),
    apkBytes: readFileSync(apk),
    apkName: basename(apk),
    tag: required(flags, 'tag'),
    repo: required(flags, 'repo'),
    notes: readFileSync(required(flags, 'notes'), 'utf8'),
    signerSha256: required(flags, 'signer-sha256'),
    minSupportedVersionCode,
  });
  process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`);
}

/** `check-monotonic`: fails unless the next versionCode is strictly greater. */
function runCheckMonotonic(flags) {
  const previousPath = required(flags, 'previous');
  const next = readJson(required(flags, 'next'));
  const errors = validateManifest(next);
  if (errors.length > 0) throw new Error(`next manifest is invalid: ${errors.join('; ')}`);
  const verdict = checkMonotonic(previousPath === 'none' ? null : readJson(previousPath), next);
  if (!verdict.ok) throw new Error(verdict.reason);
  console.log(`release-update-manifest: ${verdict.reason}`);
}

/** `parse-signers`: prints the one signer digest read from stdin. */
function runParseSigners() {
  process.stdout.write(`${parseSignerDigest(readFileSync(0, 'utf8'))}\n`);
}

/** `compare`: fails unless both JSON files are deeply equal. */
function runCompare(flags) {
  if (!manifestsEqual(readJson(required(flags, 'expected')), readJson(required(flags, 'actual')))) {
    throw new Error('the published update.json differs from the generated one');
  }
  console.log('release-update-manifest: published update.json matches the generated one');
}

/** Subcommand name to its runner. */
const COMMANDS = {
  generate: runGenerate,
  'check-monotonic': runCheckMonotonic,
  'parse-signers': runParseSigners,
  compare: runCompare,
};

/** Returns the runner for `command`, or throws when there is none. */
function resolveCommand(command) {
  const run = COMMANDS[command];
  if (!run) throw new Error(`unknown command: ${command}`);
  return run;
}

/** Dispatches the subcommand and turns any failure into one stderr line and exit code 1. */
function main() {
  const [command, ...rest] = process.argv.slice(2);
  try {
    resolveCommand(command)(parseFlags(command === 'parse-signers' ? [] : rest));
  } catch (error) {
    console.error(`release-update-manifest: ${error.message}`);
    process.exit(1);
  }
}

main();
