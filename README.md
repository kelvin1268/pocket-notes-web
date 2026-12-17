# Pocket Notes

A standalone notebook for GitHub Pages. Choose **New note** and start typing. Skip the title to use your first line in the list. Notes save as you type.

- Use **All notes** for favorites, folders, tags, archive, trash and examples.
- Choose **Aa** for more formatting or **…** for note actions.
- Press **Alt + N** for a new note. Press **/** outside the editor to search.

## Storage and backup

This site stores notes and pictures in IndexedDB. Each device, browser profile, website address and verified email has its own notebook. GitHub serves the application files. The editor never uploads note content or syncs it to a server. On the custom domain, Cloudflare Access verifies the visitor and the app reads the verified identity to select the local database. Running the application elsewhere uses a separate local notebook.

There is no fixed number of notes. Image uploads are limited to 10 MB per image. **Storage & backup** shows estimated usage and quota for the whole site when the browser provides them. Actual available space varies. Large notebooks with many pictures can slow the editor.

Use a trusted device and a regular browser profile. Clearing site data, private browsing and automatic browser cleanup can erase local notes. Anyone with access to local browser data may be able to read it.

Use **Storage & backup → Download backup** regularly and before switching devices or clearing site data. Keep the unencrypted JSON file private. The backup includes your folders, notes, pictures, archive and trash. Untouched examples are omitted. **Import backup** adds copies without replacing existing notes.

## Build

Use Node.js 22 or later. Run `npm ci`, `npm test` and `npm run build`. Publish the resulting `index.html` at the root of the Pages branch. The build embeds its illustration, fonts, libraries and dependency notices. Keep credentials, backups and private notes out of this repository.
