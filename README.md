# Godot Docs MCP

![demo.png](demo.png)

*This project is [hosted on Cloudflare using their Agents framework](https://developers.cloudflare.com/agents/)*

> [!WARNING]
> Without an API key the server answers 15 requests per 60 seconds from one IP address. With the key of the deployment it answers 120, see [API key](#api-key-for-the-higher-limit).

Look up documentation in Godot: pages by title or name, and class members by name. Supports `stable`, `latest` and the newest three numbered versions; a new one replaces the oldest (see [Weekly refresh](#weekly-refresh)). The default version is "stable".

## Tools

**search_docs** `(searchTerm, version = "stable")`

> At most 10 matches, one `Title - URL` per line, and how many more there are. Finds page titles (`how to export for web`), classes, and members (`move_and_slide`, `Node3D.position`, `@export_range`, `body_entered`) with the anchor of each.

**get_docs_page_for_term** `(searchTerm, version = "stable", section?, page?)`

> The term can also be a docs URL or path. For a member it returns that member's description only, also for an inherited one. Otherwise it returns the table of contents of the page; `section` returns sections, `page` reads on in long ones. The text is lean Markdown: links inside the docs are plain text.

## Configure the MCP server

### Claude Code

Run this command to add the MCP server:

```sh
claude mcp add --transport http godot-docs https://godot-docs-mcp.j2d.workers.dev/mcp
```

### Claude Desktop, Cursor, and other clients (native HTTP support)

Add this to your MCP config file:

```json
{
  "mcpServers": {
    "godot-docs": {
      "type": "http",
      "url": "https://godot-docs-mcp.j2d.workers.dev/mcp"
    }
  }
}
```

### Clients without native HTTP MCP support

Use `mcp-remote` as a bridge (requires Node.js):

```json
{
  "mcpServers": {
    "godot-docs": {
      "command": "npx",
      "args": [
        "mcp-remote",
        "https://godot-docs-mcp.j2d.workers.dev/mcp"
      ]
    }
  }
}
```

### How this works

The docs site uses a frontend search tool to handle the docs search. There is a file called `searchindex.js` in the docs site that contains an index of all the pages (URLs and titles, not content) on the site.

From those files this project makes two compact lists per version:

- `pages.json`, from `searchindex.js`: every page with its title, searched with [lucaong/minisearch](https://github.com/lucaong/minisearch)
- `members.json`, from `objects.inv`: every class member, found by its exact name

Pages are fetched when asked for, turned into Markdown and kept for up to 6 hours.

## Local development

### Prerequisites

- [Node.js](https://nodejs.org/) v22.12+ (recommended to install via [nvm](https://github.com/nvm-sh/nvm))
- [Wrangler](https://developers.cloudflare.com/workers/wrangler/) (installed via `npm install`)

### MCP server

```sh
npm install
npm run dev
```

Then, set up your tool:

```json
{
  "mcpServers": {
    "godot-docs": {
      "command": "npx",
      "args": [
        "mcp-remote",
        "http://localhost:8787/mcp"
      ]
    }
  }
}
```

To debug the server, you can use [this browser tool](https://github.com/modelcontextprotocol/inspector):

```sh
# in another tab
npx @modelcontextprotocol/inspector
```

Then open http://localhost:6274/#tools.

You can also use https://www.mcpplayground.io/ to look at the tools in the live HTTP server.

### Generating the docs

Download and generate the lists for all supported versions:

```sh
npm run generate-indexes
```

Or for specific versions only:

```sh
npm run generate-indexes -- stable 4.6
```

Run `npm run generate-indexes -- --help` for more details.

## Deploy to Cloudflare

To avoid rate limits, it is recommended to deploy your own instance of the Godot Docs MCP server.

### Option 1: Direct Git Deployment (Recommended)

This is the easiest way to keep your server up-to-date. When you push to your repository, Cloudflare will automatically build and deploy your worker.

1. Fork this repository to your GitHub account.
2. In the [Cloudflare Dashboard](https://dash.cloudflare.com/), go to **Workers & Pages** > **Create application** > **Create Worker**.
3. Select **Deploy from a Git repository** and connect your forked repo.
4. In the **Build settings** section, configure the following:
   - **Build command:** `npm run build`
   - **Build output directory:** (Leave empty)
5. After the first deployment, go to **Settings** > **Runtime** and ensure:
   - **Compatibility Date:** `2025-03-10` or later.
   - **Compatibility Flags:** Add `nodejs_compat`.
6. Go to **Settings** > **Bindings** and ensure the following are configured (Wrangler usually handles this, but verify in the dashboard):
   - **Durable Object:** Name: `MCP_OBJECT`, Class: `MyMCP`.
   - **Rate Limiters:** `MCP_RATE_LIMITER`, ID `1001`, and `MCP_RATE_LIMITER_KEYED`, ID `1002`.

### Weekly refresh

`.github/workflows/refresh-docs.yml` runs every Monday. It updates the versions in `src/versions.ts` (stable, latest, newest three), downloads the current lists, checks them and tries a build. If anything has changed it commits `src/versions.ts` and a new fingerprint (`indexes.sha256`) to `production`, and Cloudflare rebuilds the server. A failing step leaves `production` as it was. To start it by hand: **Actions** > **Refresh docs** > **Run workflow**, or `gh workflow run refresh-docs.yml`.

The file must be on the default branch (`main`), because GitHub runs scheduled jobs only from there. To update the versions right away: `npm run update-versions`.

### Option 2: Manual CLI Deployment (Wrangler)

If you prefer deploying from your local machine:

1. Create a free [Cloudflare account](https://dash.cloudflare.com/sign-up).
2. Install and authenticate Wrangler:
   ```sh
   npm install -g wrangler
   wrangler login
   ```
3. Clone the repository and install dependencies:
   ```sh
   git clone https://github.com/your-repo/godot-docs-mcp.git
   cd godot-docs-mcp
   npm install
   ```
4. Deploy the server:
   ```sh
   npm run deploy
   ```
   *Note: This script will verify that search indexes are generated before deploying.*

### 5. Update your server URL

After deployment (via either method), update your MCP config with your worker URL:

```json
{
  "mcpServers": {
    "godot-docs": {
      "type": "http",
      "url": "https://godot-docs-mcp.YOUR-SUBDOMAIN.workers.dev/mcp"
    }
  }
}
```

## API key for the higher limit

Callers who send `Authorization: Bearer <key>` with the key stored in the Worker secret `MCP_API_KEY` get 120 requests per 60 seconds, counted per key. Without a key, with a wrong one, or with no secret set, the limit is 15 per IP address.

After the server is deployed, run this yourself:

```sh
npm run setup-key -- https://godot-docs-mcp.YOUR-SUBDOMAIN.workers.dev/mcp
```

It makes a random key, stores it as the secret (with `wrangler login` if needed), and writes it into your user settings of Claude Code (`~/.claude.json`, backup beside it). The address can be left out if `godot-docs` is already set up there. Running it again replaces the key. `-- --dry-run` changes nothing. On a second computer use `-- --local-only <url>` and paste the key of the first one.

## Adjusting the Rate Limit

The limits are in `wrangler.jsonc` under `ratelimits`: `MCP_RATE_LIMITER` (15, without a key) and `MCP_RATE_LIMITER_KEYED` (120, with the key). Deploy after changing them. The build variables `RATE_LIMIT` and `RATE_PERIOD`, if set in Cloudflare, override the limit without a key.
