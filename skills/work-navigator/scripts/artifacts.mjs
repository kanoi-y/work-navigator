import fs from 'node:fs';
import path from 'node:path';

const tags = new Set('h1 h2 h3 h4 p strong em b i small mark s code pre blockquote ul ol li dl dt dd table caption thead tbody tr th td br hr figure figcaption details summary div span section article'.split(' '));
const escape = value => value.replace(/[&<>]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[character]);

function staticMarkup(source) {
  // Re-emit recognized tags with no attributes. All other markup becomes text.
  return source.split(/(<\/?[a-z][a-z0-9]*\b[^<>]*>)/gi).map((part, index) => {
    if (index % 2 === 0) return escape(part);
    const [, closing, name] = /^<(\/?)([a-z][a-z0-9]*)/i.exec(part);
    return tags.has(name.toLowerCase()) ? '<' + closing + name.toLowerCase() + '>' : escape(part);
  }).join('');
}

export function loadArtifact(artifact, outputDirectory, showLocalPaths) {
  const { local, ...metadata } = artifact;
  if (!showLocalPaths || !local) return metadata;
  const result = { ...metadata, local };
  if (!outputDirectory) return result;
  const root = path.resolve(outputDirectory, 'packets');
  const candidate = path.resolve(outputDirectory, local);
  const inside = (parent, child) => child.startsWith(parent + path.sep);
  const extension = path.extname(candidate).toLowerCase();
  const unavailable = { ...result, freshness: result.freshness === 'ready' ? 'unknown' : result.freshness };
  if (!inside(root, candidate) || !['.txt', '.md', '.html', '.htm'].includes(extension)) return unavailable;
  let file;
  try {
    const realRoot = fs.realpathSync(root);
    const realCandidate = fs.realpathSync(candidate);
    if (realRoot !== root && realRoot !== path.join(fs.realpathSync(outputDirectory), 'packets')) return unavailable;
    if (!inside(realRoot, realCandidate) || !fs.statSync(realCandidate).isFile()) return unavailable;
    file = fs.openSync(realCandidate, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    const limit = 256 * 1024;
    const buffer = Buffer.alloc(limit + 1);
    if (!fs.fstatSync(file).isFile()) return unavailable;
    const size = fs.readSync(file, buffer, 0, buffer.length, null);
    if (size > limit) return { ...result, freshness: 'unknown' };
    const body = buffer.toString('utf8', 0, size);
    return { ...result, body: ['.html', '.htm'].includes(extension) ? staticMarkup(body) : '<pre>' + escape(body) + '</pre>' };
  } catch {
    return { ...result, freshness: result.freshness === 'ready' ? 'missing' : result.freshness };
  } finally {
    if (file !== undefined) fs.closeSync(file);
  }
}

export function artifactDocument(markup) {
  return '<!doctype html><html lang="ja"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy"'
    + ' content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">'
    + '<style>html{color-scheme:light}body{margin:12px;font:14px/1.6 system-ui,sans-serif;color:#16313b;background:#fff;overflow-wrap:anywhere}'
    + 'pre{white-space:pre-wrap;font:inherit}table{border-collapse:collapse}td,th{padding:4px 8px;border:1px solid #bccccc}'
    + 'h1,h2,h3{line-height:1.25}summary{cursor:pointer}</style><body>' + markup;
}
