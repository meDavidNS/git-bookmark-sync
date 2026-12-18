# Git Bookmark Sync

A Chrome extension (Manifest V3) that keeps bookmark folders identical to bookmark files (JSON or
Netscape HTML) in git repositories. Edit the file, merge the PR, and everyone's bookmarks follow. Add one source per
team you are in; each gets its own folder.

The sync is **one-way**: the repository is the source of truth. Everything inside a managed folder
follows the repository; bookmarks outside it are never touched. Edits you make inside a managed folder
are kept aside until you propose or discard them (see *Proposing changes back*).

User manual: <https://medavidns.github.io/git-bookmark-sync/> (source in `docs/`).

## Install

1. Open `chrome://extensions` and switch on **Developer mode**.
2. **Load unpacked** → select this directory.
3. The settings page is under the extension's toolbar icon → **Settings**.

## Sources

| Field | Meaning |
| --- | --- |
| Name | name of the managed folder for this collection |
| Link to the bookmark file | the bookmarks file as your git host shows it — open the file and copy the address bar. `…/blob/…` page URLs (GitHub, GitLab) are turned into the raw file URL; any other `https://` URL is fetched as is |
| This file is private | off: fetched anonymously. On: fetched with the sign-in this browser already has for that host |
| Where can changes be suggested? (under *More options*) | only for a file that is served from somewhere other than its repository (for example an internal site): the file's page on GitHub or GitLab, so *Share my changes…* knows what to open |
| Where should the folder go? (under *More options*) | any existing bookmark folder; the collection's folder is created inside it. Default: the bookmarks bar. Changing it moves the folder |

One interval applies to all collections (15 minutes to once a day). The settings call a source a
*collection*. A sync also runs when Chrome starts and
from **Check now** in the popup. One source failing does not stop the others.

## Access and least privilege

- **No credentials are stored.** There is no token field. A private file is read with your
  existing browser session, so the extension can never see more than you can, and access ends when
  you sign out or leave the team.
- **Cookies are sent only for sources that opt in**, and only on a read-only `GET` of that one file.
- **Host access is per host and asked on save**: only the hosts your sources use (for `github.com`
  also `raw.githubusercontent.com`, where it redirects raw files). Removing the last source for a
  host gives that access back.
- The trade-off to know about: Chrome grants host access per site, not per repository or path. So
  for a host with the sign-in option on, the *permission* covers that whole site as you — the code
  only ever requests the configured file, but that is a property of this code, not of the grant. A
  read-only deploy token would be narrower on paper, at the cost of a long-lived secret in the
  browser profile; this extension chooses not to hold one.
- `javascript:` and `data:` URLs in a bookmarks file are rejected, so a repository cannot plant
  bookmarklets.

## Proposing changes back

Edit a managed folder like any other bookmarks. The extension notices within a couple of seconds:
the icon gets a **±** badge, that folder stops syncing so your edits are not reverted, and the popup
offers two choices for it. (Chrome does not let extensions add items to the right-click menu of
bookmarks, so the actions live in the popup.)

- **Share my changes…** shows what you added and removed compared with the repository, copies
  the new file and opens the git host's own editor for it. You paste, commit to a new branch and
  open the pull request there — as yourself, with the host's normal review rules. The extension
  never writes to a repository and holds no credentials. Offered when the collection's link is a
  file in a repository (a `…/blob/…` or `…/raw/…` URL), or when *Where can changes be suggested?*
  is filled in.
- **Undo my changes** puts the folder back to what the repository says.

Syncing resumes by itself once the repository matches your folder — normally when your pull
request is merged. If it is merged with changes, or a colleague's change lands first, the folder
stays paused and the popup says the repository has changed too: propose again (the comparison is
always against the current file) or discard.

The sync is still one-way: the repository only ever changes through a pull request you create.

## Bookmarks file

```json
{
  "bookmarks": [
    { "title": "Company wiki", "url": "https://wiki.example.com" },
    {
      "title": "Engineering",
      "children": [{ "title": "CI", "url": "https://ci.example.com" }]
    }
  ]
}
```

A node with `children` is a folder, a node with `url` is a bookmark; a bare top-level array works
too. See `bookmarks.example.json`.

### Netscape HTML

The file may also be the HTML that every browser's *Export bookmarks* writes and *Import
bookmarks* reads (`bookmarks.example.html`). The format is recognised from the content, not the
file name, so nothing has to be configured.

- A raw export can be committed as is. Its dates and icons are ignored. Chrome puts the bar's
  content in a folder called "Bookmarks bar", and that folder is synced like any other — remove
  the wrapper from the file if you do not want it.
- **Share my changes…** writes the format the repository already uses. For HTML it writes
  structure, titles and URLs only, so the first proposal on a raw export also drops the dates and
  icons from the file.

In both formats an invalid file (unparseable, a missing link, a `javascript:` URL — browser
exports may contain bookmarklets) fails that source's sync and leaves its bookmarks as they were;
the popup shows where the error is.

## How it works

- An extension cannot speak the git protocol, so each file is read over HTTPS from the host's raw
  file URL (`lib/source.js`).
- `lib/sync.js` diffs the folder against the file and only writes the difference, so an unchanged
  file causes no bookmark writes and bookmark ids stay stable.
- Each managed folder is tracked by id: drag it wherever you like and it stays there until you
  change *Where should the folder go?*. Delete it and the next sync recreates it. Removing a source keeps its folder as ordinary bookmarks.

## Development

```sh
npm test          # node --test, no dependencies
npm run package   # dist/git-bookmark-sync-<version>.zip for the Chrome Web Store
```

## Licence

[MIT](LICENSE)
