# Pocket Notes

Select **New note** and type. Titles are optional. The first line appears in the list. Use **All notes** for favorites, folders, tags, archive, trash and examples. Use **Aa** for formatting or **…** for note actions.

## Saving and syncing

Edits save first in the browser's IndexedDB. Each site address, browser profile and verified email has its own local notebook. On the custom domain, Cloudflare Access checks the login. GitHub serves the application files. Notes are never committed to this repository.

Use **Storage & backup → Connect Google Drive** to connect a notebook. Both allowed email logins can merge their separate local notes by connecting to the same storage. Check that you can store the notes in your personal Drive before connecting. The connection includes folders, archive, trash and images. Examples are excluded until edited.

- **Drive for desktop** works in browsers that offer a writable directory picker. Choose the private Pocket Notes directory in My Drive, containing `PocketNotes.json`. The app verifies the marker before writing. Keep it in place. A folder save confirms a local write. Check the Drive desktop client to verify upload. If permissions expire, choose the directory again.
- **Manual transfer** works with a file picker. Save a sync file to Drive, then open it on another device. A sync file merges changes, including deletions, using the original note IDs. Keep the original file name when saving to the desktop sync folder.
- **Direct web sync** is configured for the custom domain. Select **Continue with Google**. It uses Drive's private application data area, separate from the desktop folder. Connect each browser to the same account and project. A browser keeps the access token in memory only. Reconnect after reloading or when Google authorization expires. Disconnect stops this app's sync. It does not erase any local or Drive files.

The first upload of a Google session is downloaded and compared before the app reports success. Sync is delayed briefly while you type. Leave the tab open until the save finishes. Each browser notebook maintains its own snapshot. The application checks for remote changes while open and uses version vectors to preserve conflicting note edits in recovered copies. Large photo collections increase transfer size. A deleted note can remain in older snapshots, revision history and backups.

## Backups

**Download backup** produces a portable JSON backup. **Import backup** adds copies and reuses matching folders. Files and local storage are unencrypted at the application level. Keep them private. Site-data cleanup, private browsing and automatic browser eviction can erase local data. Export a backup before clearing site data or changing devices. The upload limit for new photos is 10 MB per image.

## Direct web configuration

Use a dedicated Google Cloud project, enable the Google Drive API, and set up Google Auth Platform with the notebook owner as a test user. Add only `https://www.googleapis.com/auth/drive.appdata` for Drive access. Register a Web application with `https://blog.kelvinw.app` as the authorized JavaScript origin. Set `WEB_CLIENT` in `drive.mjs` before building. Never publish a client secret or access token. The notebook verifies the Drive owner before exchanging any notes.

## Build and tests

Use Node.js 22 or later. Run `npm ci`, `npm test` and `npm run build`. Deploy `index.html` at the root of the Pages branch. The build embeds its illustration, fonts, editor and dependency notices. The optional Google authorization flow loads Google Identity Services when connecting. Tests simulate independent browser databases and Drive responses. They do not authorize a live Google account.
