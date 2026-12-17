# Pocket Notes

A standalone, local-first notebook designed for GitHub Pages. Open index.html to write rich text, organize notes in folders, add pictures and checklists, and search titles, tags or text. The application, its illustration, fonts and required libraries are bundled in the HTML file.

## Storage

Notes are saved in IndexedDB for the current browser and origin. Each device, browser profile and different site address has separate storage. On the configured custom domain, Cloudflare Access verifies the visitor before serving the page and the application uses the verified identity for its local database name. The original GitHub Pages project can run independently in local mode. No notes or personal login details belong in this repository.

The notebook does not upload content or sync it to a server. Anyone with access to local browser data may be able to read it. Use a private browser profile on a trusted device. Private browsing, clearing site data or browser storage eviction can erase notes. Use **On this device** to download a JSON backup before switching devices or clearing data. Import adds copies. The backup contains plaintext, so store it privately.

## Build

Use Node.js 22 or later. Run npm ci, npm test and npm run build. Publish the resulting index.html at the root of the Pages branch. The build embeds dependency notices in the document. No deployment keys or account links are needed.
