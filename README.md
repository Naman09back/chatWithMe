# ChatWithMe

A real-time workspace for teams. Switch between organizations, talk in channels, send private messages, and share files directly through a private S3 bucket.

![Orbit Studio demo workspace showing a channel conversation, reactions and the message composer](docs/workspace.png)

## Try it locally

Install Node.js 24 and run these commands from the repository root.

```sh
npm ci
npm run demo
```

Open **http://127.0.0.1:3000** and select **Explore demo workspace**. The first install downloads a MongoDB binary. The demo runs a local MongoDB process, persists data in the ignored `.data/` directory, and stores attachment bytes there. It needs no AWS account. Use the exact loopback URL because the server checks the origin.

To see real-time delivery, click **Invite people**, generate a single-use code and copy it. In a private browsing window, create an account and select **Join with code**. Send a message, reply, attach a file or start a direct conversation. Each new demo session creates its own Orbit Studio and six fictional colleagues.

## What you can do

- Create and switch workspaces. Owners issue single-use invites valid for 24 hours and remove members from the header’s member list.
- Create shared channels or open a two-person conversation. All workspace members can read workspace channels.
- See live presence, typing indicators and unread dots during a session. Reply to a message, toggle emoji reactions and page through older messages.
- Use Ctrl/Cmd + K to search the active conversation. Search and shared files show the latest 50 matches.
- Attach PNG, JPEG, WebP, PDF, TXT, CSV and ZIP files up to 10 MiB with simple ASCII filenames.

## Architecture

```mermaid
flowchart LR
  UI[React + Vite] -->|Session, history, permissions| API[Express]
  UI <-->|Socket.IO over WebSocket| WS[Socket.IO]
  API --> DB[(MongoDB)]
  WS --> DB
  API -->|Presign PUT and GET| UI
  UI -->|Direct transfer| S3[(Private S3)]
  WS -->|Verify object metadata| S3
```

Express serves the built UI and shares one HTTP server with Socket.IO. MongoDB stores users, hashed session identifiers, workspaces, invites, messages, reactions and attachment metadata. Channel history uses a compound index and a time plus message ID cursor.

The server derives the sender from the authenticated session. It checks membership and conversation scope for HTTP requests and socket events. Socket.IO delivers events to server-assigned user rooms. Direct messages go to the two participants. Replies and reactions must reference messages in the same conversation. Removing a member blocks subsequent access checks.

Passwords use salted scrypt. Sessions use HTTP-only SameSite cookies with a seven-day expiry and the Secure flag on HTTPS. Logout invalidates the session and disconnects its sockets. The API checks write origins, limits requests and validates payloads.

## Run with S3

Copy `.env.example` to `.env`. Set `APP_ORIGIN` to the exact browser origin without a trailing slash. Set `AWS_REGION` and `S3_BUCKET` for a dedicated private bucket. See [storage and deployment](docs/deployment.md) for permissions, CORS and the production checklist.

**Docker Compose** starts the Node app and a separate MongoDB container with a named volume. It overrides `MONGO_URI` with its internal address and binds the app to the host loopback interface.

```sh
docker compose up --build
```

**Standalone Node** requires a running MongoDB and a `MONGO_URI` containing the database name. Use a separate database from the demo.

```sh
npm ci
npm run build
npm start
```

Open the configured origin, register and create a workspace. The standard server disables demo login and local file uploads. `GET /health` checks database connectivity.

## Verification

```sh
npm test
npx playwright install chromium
npm run test:browser
```

The Node tests use a disposable MongoDB instance and real Socket.IO clients. They cover membership, invite reuse, direct-message boundaries, origin checks, attachment access, logout, presence, reactions and S3 signing with dummy credentials. The browser test uses two isolated browser contexts at desktop and mobile sizes. Set `BROWSER_CHANNEL=msedge` to use installed Edge. CI also validates Compose and builds the image.

## Project map

| Path | Responsibility |
| --- | --- |
| `src/main.jsx` | Account, session and workspace selection |
| `src/Workspace.jsx` | Navigation, presence and unread state |
| `src/Chat.jsx` | Conversation history, live events and uploads |
| `server/app.js` | Authorization, HTTP routes, persistence and Socket.IO |
| `server/storage.js` | S3 signing and object checks |
| `server/demo.js` | Local demo entry point |
| `tests/` | Integration and browser checks |

Avatars use [Notionists by Zoish](https://heyzoish.gumroad.com/l/notionists) through DiceBear. Inter is bundled locally with Fontsource.
