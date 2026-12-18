// Turns a configured source into one read-only HTTP GET for its bookmarks file.
//
// The extension holds no credentials. A source is the URL of the file as the
// git host shows it in the browser; it is fetched anonymously, or — only when
// the source opts in — with the sign-in the browser already has for that host.

export const SOURCE_DEFAULTS = {
  id: '',
  name: 'Team bookmarks', // title of the managed bookmark folder
  url: '',
  useSession: false, // send the browser's cookies for this host
  parentId: '', // bookmark folder to create the managed folder in; empty = bookmarks bar
};

export const DEFAULT_INTERVAL = 30;
export const MIN_INTERVAL = 5;

// Returns { url, origins } — the raw-file URL and the host permissions needed
// to fetch it. Pure, so the options page can ask for exactly those origins.
export function fileRequest(source) {
  const input = (source.url || '').trim();
  if (!input) throw new Error('File URL is required');
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error(`Not a valid URL: ${input}`);
  }
  if (url.protocol !== 'https:') throw new Error('File URL must start with https://');

  // GitHub ".../blob/<ref>/<path>" and GitLab ".../-/blob/<ref>/<path>" are the
  // HTML pages; the same URL with "raw" serves the file itself.
  url.pathname = url.pathname.replace('/blob/', '/raw/');
  url.hash = '';

  const origins = [`${url.origin}/*`];
  // github.com redirects raw files to this host.
  if (url.host === 'github.com') origins.push('https://raw.githubusercontent.com/*');
  return { url: url.href, origins };
}

// The host's web editor for the file, or null when the URL is not a file in a
// repository (GitHub ".../blob/..." and GitLab ".../-/blob/..." both have ".../edit/...").
export function editUrl(source) {
  let url;
  try {
    url = new URL((source.url || '').trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !/\/(blob|raw)\//.test(url.pathname)) return null;
  url.pathname = url.pathname.replace(/\/(blob|raw)\//, '/edit/');
  url.hash = '';
  url.search = '';
  return url.href;
}

export async function fetchBookmarksFile(source, fetchImpl = fetch) {
  const { url } = fileRequest(source);
  const host = new URL(url).host;
  const signInHint = source.useSession
    ? `sign in to ${host} in this browser and check that you can open the file`
    : `if the repository is private, enable "use my browser sign-in" for this source`;

  let response;
  try {
    response = await fetchImpl(url, {
      credentials: source.useSession ? 'include' : 'omit',
      cache: 'no-store',
    });
  } catch (e) {
    throw new Error(`Could not fetch from ${host} (${e.message}) — the host may be unreachable or redirect to a host this extension has no access to`);
  }
  if (!response.ok) {
    const hint = [401, 403, 404].includes(response.status) ? ` — check the URL; ${signInHint}` : '';
    throw new Error(`${host} answered ${response.status}${hint}`);
  }
  const text = await response.text();
  // A sign-in page arrives as 200 text/html. So can a bookmarks .html file on a
  // plain web server, which is told apart by its doctype.
  const isHtmlPage = (response.headers.get('content-type') || '').includes('text/html');
  if (isHtmlPage && !/^\s*<!DOCTYPE NETSCAPE-Bookmark-file-1>/i.test(text)) {
    throw new Error(`${host} returned a web page instead of the file — ${signInHint}`);
  }
  return text;
}
