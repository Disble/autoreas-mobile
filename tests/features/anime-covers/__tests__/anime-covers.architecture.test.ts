import * as fs from 'node:fs';
import * as path from 'node:path';

/** Absolute path of the repository root. */
const REPO_ROOT = path.join(__dirname, '../../../..');

/** Absolute path of the app `src/` directory. */
const SRC_ROOT = path.join(REPO_ROOT, 'src');

/**
 * Other suites create and remove temporary fixtures under `tests/` while this one walks the tree
 * (Jest runs suites in parallel), so a directory or file can vanish between being listed and being
 * read. A path that is gone holds no source, so it reads as empty instead of failing the walk.
 */
function listDirectory(directory: string): fs.Dirent[] {
  try {
    return fs.readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }

    throw error;
  }
}

/** Reads one source file, or an empty string when it vanished after being listed. */
function readSource(file: string): string {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return '';
    }

    throw error;
  }
}

/** Every `.ts` / `.tsx` file under `directory`, as absolute paths. */
function listSourceFiles(directory: string, pattern: RegExp = /\.tsx?$/): string[] {
  return listDirectory(directory).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      return entry.name === 'node_modules' || entry.name === 'build' ? [] : listSourceFiles(fullPath, pattern);
    }

    return pattern.test(entry.name) ? [fullPath] : [];
  });
}

describe('anime covers architecture', () => {
  const sources = listSourceFiles(SRC_ROOT).map((file) => ({
    file: path.relative(SRC_ROOT, file).split(path.sep).join('/'),
    text: fs.readFileSync(file, 'utf8'),
  }));

  it('has exactly one function that sets what the cards show', () => {
    const setters = sources.filter((source) => /useAnimeCoversStore\.setState\(/.test(source.text));

    expect(setters.map((source) => source.file)).toEqual([
      'features/anime-covers/anime-covers-publish.helpers.ts',
    ]);
    expect(setters[0].text.match(/useAnimeCoversStore\.setState\(/g)).toHaveLength(2);
  });

  it('does not reach into the previous implementation', () => {
    const offenders = sources.filter(
      (source) =>
        source.file.startsWith('features/anime-covers/') &&
        /cover-sweep|cover-uri-store/.test(source.text),
    );

    expect(offenders.map((source) => source.file)).toEqual([]);
  });

  it('is not imported by the sync feature', () => {
    const offenders = sources.filter(
      (source) => source.file.startsWith('features/sync/') && /anime-covers/.test(source.text),
    );

    expect(offenders.map((source) => source.file)).toEqual([]);
  });

  it('leaves no symbol of the previous implementation in src, tests or modules', () => {
    // Built from fragments so this file does not contain the names it forbids.
    const deleted = [
      ['cover', 'sweep'].join('-'),
      ['hydrate', 'CoverUris'].join(''),
      ['run', 'CoverSweep'].join(''),
      ['trigger', 'CoverSweep'].join(''),
      ['use', 'CoverUriStore'].join(''),
      ['use', 'ForegroundResync'].join(''),
      ['use', 'foreground', 'resync'].join('-'),
      ['cover', 'uri', 'store'].join('-'),
      ['adopt', 'CoverInbox('].join(''),
      ['readCoverManifest', 'Result'].join(''),
      ['readCoverInbox', 'Entries'].join(''),
    ];
    const roots = ['src', 'tests', 'modules'].map((root) => path.join(REPO_ROOT, root));
    const files = roots
      .flatMap((root) => listSourceFiles(root, /\.(tsx?|kt)$/))
      .filter((file) => !file.split(path.sep).join('/').includes('tests/features/anime-covers/'));
    const offenders = files.filter((file) => {
      const text = readSource(file);

      return deleted.some((symbol) => text.includes(symbol));
    });

    expect(offenders.map((file) => path.relative(REPO_ROOT, file))).toEqual([]);
  });
});
