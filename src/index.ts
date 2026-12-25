import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { McpAgent } from 'agents/mcp';
import { z } from 'zod';
import packageJson from '../package.json';
import { getDocsPageForTerm, searchDocs } from './utils';
import { SUPPORTED_VERSIONS } from './versions';

const version = z
  .enum(SUPPORTED_VERSIONS, { error: () => `Unsupported version. Supported: ${SUPPORTED_VERSIONS.join(', ')}` })
  .optional()
  .default('stable');

// Define our MCP agent with tools
export class MyMCP extends McpAgent {
  server = new McpServer({
    name: 'Godot Documentation',
    version: packageJson.version,
  });

  async init() {
    this.server.tool(
      'search_docs',
      'Search the Godot documentation by page title, class name or class member (e.g. "move_and_slide", "Node3D.position", "@export_range"). Returns at most 10 matches, one "Title - URL" per line. Read them with get_docs_page_for_term.',
      {
        searchTerm: z.string(),
        version,
      },
      ({ searchTerm, version }) => searchDocs(searchTerm, version),
    );
    this.server.tool(
      'get_docs_page_for_term',
      'Fetch content from the Godot documentation by term, docs URL or path. A class member ("Class.member", a member name, or a URL with its anchor) returns that member\'s description. Otherwise, without a section parameter, returns a table of contents with nested section addresses and sizes. With a section address (e.g. "3", "5.1"), returns that section\'s content. Large sections are automatically paginated.',
      {
        searchTerm: z.string(),
        version,
        section: z.string().optional()
          .describe('Section address from the TOC using dot notation (e.g., "3", "5.1", "5.1.2"). Omit to get the table of contents. You can fetch multiple sections at once by separating addresses with spaces (e.g., "1 3 5.1").'),
        page: z.number().int().min(1).optional()
          .describe('Page number for large sections (1-indexed). Only needed when section content exceeds ~10000 chars.'),
      },
      ({ searchTerm, version, section, page }) => getDocsPageForTerm(searchTerm, version, section, page),
    );
  }
}

type Env = Cloudflare.Env & { MCP_API_KEY?: string };

/** A name for the API key the caller sent, if it is the right one. Compares digests in constant time. */
async function apiKeyId(request: Request, secret: string | undefined): Promise<string | null> {
  const sent = /^Bearer (.+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!secret || !sent) return null;
  const digest = (text: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const [a, b] = await Promise.all([digest(sent), digest(secret)]);
  if (!crypto.subtle.timingSafeEqual(a, b)) return null;
  return `key:${Array.from(new Uint8Array(b).slice(0, 8), (byte) => byte.toString(16)).join('')}`;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);

    if (url.pathname === '/mcp') {
      const keyed = await apiKeyId(request, env.MCP_API_KEY);
      if (!keyed) {
        const why = !env.MCP_API_KEY
          ? 'This server has no API key yet. Its owner has to run: npm run setup-key'
          : request.headers.has('authorization')
            ? 'Wrong API key. Run npm run setup-key again, or check the Authorization header.'
            : 'API key missing. Send the header "Authorization: Bearer <key>".';
        return new Response(why, { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } });
      }

      // setup-key asks here whether the server knows the new key
      if (request.method === 'GET' && !request.headers.get('accept')?.includes('text/event-stream')) {
        return new Response('OK', { status: 200 });
      }

      const { success } = await env.MCP_RATE_LIMITER.limit({ key: keyed });
      if (!success) {
        return new Response('Rate limited. Wait 60 seconds.', { status: 429, headers: { 'Retry-After': '60' } });
      }

      return MyMCP.serve('/mcp').fetch(request, env, ctx);
    }

    // Clients look here for a sign-in page after a 401. There is none, only the key.
    if (url.pathname.startsWith('/.well-known/')) return new Response('Not found', { status: 404 });

    return Response.redirect(
      'https://github.com/james2doyle/godot-docs-mcp',
      302,
    );
  },
};
