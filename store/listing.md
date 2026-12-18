# Chrome Web Store submission

Copy-paste text for the Developer Dashboard, tab by tab. Keep it in step with the extension: a
justification that no longer matches the manifest is the usual reason for a rejection.

## Store listing

**Name**

```
Git Bookmark Sync
```

**Summary** (the manifest `description`, max 132 characters)

```
Shared team bookmarks from a file on GitHub or GitLab, kept up to date in your browser. No passwords or keys stored.
```

**Category:** Tools · **Language:** English

**Description**

```
Keep your team's bookmarks in one place and have them show up in everyone's browser.

Your team keeps a simple bookmark file on GitHub or GitLab. Git Bookmark Sync turns that file into a folder in your bookmarks and keeps it up to date. When someone adds a link to the file, it appears in your browser by itself.

WHAT YOU CAN DO
• Add a collection for every team you are in. Each one gets its own folder.
• Put the folder wherever you like: on the bookmarks bar or inside any folder of your own.
• Use files that anyone can see, or private ones you already have access to.
• Start from what you have: the file can be the HTML that any browser's "Export bookmarks" makes, or a small JSON file.
• Suggest changes back. Edit the folder like any other bookmarks; the extension notices, keeps your edits safe, shows what you changed and helps you send it to your team as a pull request.

HOW IT WORKS
1. Open the bookmark file on GitHub or GitLab and copy the link from the address bar.
2. Paste it in the extension's settings and give the collection a name.
3. That's it. The extension checks for updates regularly (you choose how often) and whenever you press "Check now".

Only the folders the extension creates are ever changed. Your own bookmarks are never touched.

PRIVACY AND SAFETY
• No passwords, tokens or keys are asked for or stored. Private files are opened with the sign-in you already have in your browser, so the extension can never see more than you can.
• It asks for access only to the sites your bookmark files are on, at the moment you add them, and gives that access back when you remove them.
• It only reads the file. It never changes anything on GitHub or GitLab; when you suggest changes, you make the pull request yourself.
• Nothing is sent to us or to anyone else. No analytics, no tracking, no account.
• Links that could run code (such as "javascript:" bookmarklets) in a shared file are refused.

Open source under the MIT licence.
```

**Graphics to prepare** (not text; listed so nothing is forgotten)

- Store icon 128×128: `icons/icon128.png`
- Screenshots, 1280×800: `docs/images/1-settings.png`, `docs/images/2-popup.png`, `docs/images/3-share.png`
- Small promo tile 440×280 (optional, but listings without one rank lower)

## Privacy practices

**Single purpose**

```
Git Bookmark Sync keeps bookmark folders in the browser in sync with bookmark files that the user's team maintains in a git repository (GitHub, GitLab or another HTTPS location), and helps the user suggest their own bookmark edits back to that file.
```

**Permission justifications**

`bookmarks`

```
This is the core function. For each bookmark file the user adds, the extension creates one bookmark folder and creates, renames, moves and removes bookmarks inside it so that it matches the file. It reads that same folder to notice when the user has edited it, so those edits can be kept and shown to the user as a list of changes. It reads the names of the user's other bookmark folders only to let the user choose where the synced folder should be placed. Bookmarks outside the folders it created are never modified, and no bookmark data is sent anywhere.
```

`storage`

```
Stores the user's settings on the device: the name and link of each bookmark file, where its folder should go, and how often to check for updates. It also stores the id of each folder it created and a snapshot of that folder's content after the last sync, which is how it tells the user's own edits apart from updates. Everything is kept in local extension storage; nothing is synced or transmitted. No credentials are stored.
```

`alarms`

```
Used to check the user's bookmark files for updates at the interval the user chose (from every 15 minutes to once a day). There is no other scheduled activity.
```

Host permissions (`https://*/*`, declared as optional)

```
The bookmark files live on whatever git host the user's team uses: github.com, gitlab.com, or a company's own GitHub Enterprise or GitLab server. Those addresses cannot be known in advance, so the pattern is declared as an optional host permission and nothing is granted at install. When the user saves a bookmark file link, the extension requests access to that one host only (for github.com also raw.githubusercontent.com, which GitHub redirects file downloads to), and it removes the access again when no saved link uses that host any more. The access is used for a single kind of request: an HTTPS GET of the bookmark file the user configured. If the user marks a file as private, that request is sent with the browser's existing sign-in for that host so the file can be read; otherwise it is sent without credentials. The extension never injects scripts into pages, never reads page content, and never sends data to any host.
```

**Remote code**

```
No, I am not using remote code. All JavaScript is included in the package. The bookmark file the extension downloads is parsed as data (JSON or bookmark HTML read as text) and is never executed.
```

**Data usage**

Tick **none** of the data categories: the extension does not collect or transmit user data. The
bookmark file is downloaded *to* the browser; settings and bookmarks stay on the device. When the
user shares changes, the new file is put on the clipboard and the user pastes it into the git
host's editor themselves.

Tick all three certifications:

- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy**

URL: `https://medavidns.github.io/git-bookmark-sync/privacy.html` (source: `docs/privacy.html`).

**Homepage / support URL:** `https://medavidns.github.io/git-bookmark-sync/` — the manual (`docs/index.html`).

## Notes for the reviewer (optional field)

```
To test: open the extension's Settings, add a collection with a link to a public bookmark file on GitHub (a JSON file such as {"bookmarks":[{"title":"Example","url":"https://example.com"}]}), and press Save. Chrome asks for access to github.com and raw.githubusercontent.com; after allowing it, a folder with the collection's name appears on the bookmarks bar. Editing that folder makes the popup offer "Share my changes…" and "Undo my changes". No account is needed for public files.
```
