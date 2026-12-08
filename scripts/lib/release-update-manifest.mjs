// Pure logic behind the in-app updater's release contract (see odd/tasks/apk-updater.md, S8).
// `.github/workflows/release.yml` publishes `update.json` next to the APK; the app reads
// `releases/latest/download/update.json` and rejects anything that breaks the rules below. This
// module owns building that manifest from facts the build already has (aapt2 badging, the APK
// bytes, the signer digest), the same validator the app applies, the never-backwards check, the
// `apksigner` output parser, and the published-copy comparison. It spawns nothing and reads no
// file: the entry point (`scripts/release-update-manifest.mjs`) owns the I/O.

import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

/** Hosts the app accepts for `apkUrl`. Mirrors the native `fetchManifest` validation. */
const ALLOWED_APK_URL_PREFIXES = ['https://github.com/', 'https://objects.githubusercontent.com/'];

/** A SHA-256 digest as the manifest spells it: 64 lowercase hex characters. */
const SHA256_PATTERN = /^[0-9a-f]{64}$/;

/** Matches one `certificate SHA-256 digest: <hex>` line, in every `apksigner` output shape. */
const SIGNER_DIGEST_PATTERN = /certificate SHA-256 digest:\s*([0-9a-fA-F]{64})/g;

/** Returns the lowercase hex SHA-256 of `bytes`. */
function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Reads `versionName` and `versionCode` from the `package:` line of `aapt2 dump badging` output.
 * Throws when either is missing or `versionCode` is not a positive integer.
 */
function parseBadging(badging) {
  const packageLine = badging.split(/\r?\n/).find((line) => line.startsWith('package:')) ?? '';
  const versionName = badgingField(packageLine, 'versionName');
  const versionCode = Number(badgingField(packageLine, 'versionCode'));
  if (!versionName || !isIntegerAtLeast(versionCode, 1)) {
    throw new Error('badging has no versionName or no versionCode (a positive integer) in its "package:" line');
  }
  return { versionName, versionCode };
}

/** Reads one `field='value'` pair from the badging `package:` line; undefined when absent. */
function badgingField(packageLine, field) {
  return new RegExp(`${field}='([^']*)'`).exec(packageLine)?.[1];
}

/**
 * Builds the manifest object. `apkUrl` is pinned to the tag's release asset, never `/latest/`.
 * `notes` is trimmed. Does not validate; `generateManifest` does.
 */
function buildManifest({ versionName, versionCode, repo, tag, apkName, apkSize, apkSha256, signingCertSha256, minSupportedVersionCode, notes }) {
  return {
    versionName,
    versionCode,
    apkUrl: `https://github.com/${repo}/releases/download/${tag}/${apkName}`,
    apkSize,
    apkSha256,
    signingCertSha256,
    minSupportedVersionCode,
    notes: notes.trim(),
  };
}

/** True for a whole number of at least `min`. */
function isIntegerAtLeast(value, min) {
  return Number.isInteger(value) && value >= min;
}

/** True for a string that starts with an allowed host and is pinned to a tag. */
function isPinnedApkUrl(value) {
  return (
    typeof value === 'string' &&
    ALLOWED_APK_URL_PREFIXES.some((prefix) => value.startsWith(prefix)) &&
    !value.includes('/latest/')
  );
}

/** True for a SHA-256 digest spelled as 64 lowercase hex characters. */
function isSha256(value) {
  return typeof value === 'string' && SHA256_PATTERN.test(value);
}

/** One rule per field: the check and the problem reported when it fails. */
const MANIFEST_RULES = [
  [(m) => typeof m.versionName === 'string' && m.versionName.length > 0, 'versionName must be a non-empty string'],
  [(m) => isIntegerAtLeast(m.versionCode, 1), 'versionCode must be a positive integer'],
  [
    (m) => isPinnedApkUrl(m.apkUrl),
    'apkUrl must start with https://github.com/ or https://objects.githubusercontent.com/ and must not contain /latest/',
  ],
  [(m) => typeof m.apkSize === 'number' && Number.isFinite(m.apkSize) && m.apkSize > 0, 'apkSize must be greater than 0'],
  [(m) => isSha256(m.apkSha256), 'apkSha256 must be 64 lowercase hex characters'],
  [(m) => isSha256(m.signingCertSha256), 'signingCertSha256 must be 64 lowercase hex characters'],
  [(m) => isIntegerAtLeast(m.minSupportedVersionCode, 0), 'minSupportedVersionCode must be an integer of at least 0'],
  [(m) => typeof m.notes === 'string', 'notes must be a string'],
];

/**
 * The contract the app enforces on a fetched manifest. Returns a list of human-readable
 * problems; an empty list means valid.
 */
export function validateManifest(manifest) {
  if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return ['manifest is not an object'];
  }
  return MANIFEST_RULES.filter(([isValid]) => !isValid(manifest)).map(([, problem]) => problem);
}

/**
 * Builds the manifest from the build's facts and throws, listing every problem, when it would
 * not pass `validateManifest`. `apkBytes` supplies the size and SHA-256.
 */
export function generateManifest({ badging, apkBytes, apkName, tag, repo, notes, signerSha256, minSupportedVersionCode = 0 }) {
  const { versionName, versionCode } = parseBadging(badging);
  const manifest = buildManifest({
    versionName,
    versionCode,
    repo,
    tag,
    apkName,
    apkSize: apkBytes.length,
    apkSha256: sha256Hex(apkBytes),
    signingCertSha256: signerSha256.trim().toLowerCase(),
    minSupportedVersionCode,
    notes,
  });
  const errors = validateManifest(manifest);
  if (errors.length > 0) throw new Error(`generated update.json is invalid: ${errors.join('; ')}`);
  return manifest;
}

/**
 * Never-backwards rule: `next.versionCode` must be strictly greater than the published one.
 * `previous` is `null` for the first publish. Returns `{ ok, reason }`.
 */
export function checkMonotonic(previous, next) {
  if (previous === null) return { ok: true, reason: 'first publish, nothing to compare' };
  if (!Number.isInteger(previous.versionCode)) return { ok: false, reason: 'published update.json has no integer versionCode' };
  if (next.versionCode > previous.versionCode) {
    return { ok: true, reason: `versionCode ${next.versionCode} > published ${previous.versionCode}` };
  }
  return { ok: false, reason: `versionCode ${next.versionCode} is not greater than published ${previous.versionCode}` };
}

/**
 * Extracts the single signing-certificate SHA-256 from `apksigner verify --print-certs` output.
 * Every scheme may print the same digest; two distinct digests or none is an error.
 */
export function parseSignerDigest(output) {
  const digests = new Set([...output.matchAll(SIGNER_DIGEST_PATTERN)].map((match) => match[1].toLowerCase()));
  if (digests.size === 0) throw new Error('no signer certificate SHA-256 digest found');
  if (digests.size > 1) throw new Error(`expected one signer, found ${digests.size}: ${[...digests].join(', ')}`);
  return [...digests][0];
}

/** Deep equality of two parsed JSON values (key order is irrelevant). */
export function manifestsEqual(expected, actual) {
  return isDeepStrictEqual(expected, actual);
}
