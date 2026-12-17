/**
 * x-cloud-chat — the local stdio MCP server that gives Claude Desktop the doors it has
 * no shell to open for itself: CST handoffs against the shared store, YouTube
 * transcripts, the clio snapshot, and the firelink doors (trophy-sys + the steamac vm).
 *
 * Wiring only. Each tool family owns its own module, and the handoff family
 * owns nothing at all — it forwards to `x handoff`, the fleet cli, so cc and
 * cloud-chat read one set of store rules.
 */

/* Core */
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { registerClioTools } from './clio.js';
import { registerFirelinkTools } from './firelink.js';
import { registerHandoffTools } from './handoff.js';
import { registerTranscriptTools } from './transcripts.js';

// src and dist both sit one level under the package
const { version } = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { version: string };

const server = new McpServer(
    { name: 'x-cloud-chat', version },
    {
        instructions:
            "Dima's mac doors for a chat with no shell: CST handoffs in the shared store (handoff_*), YouTube transcripts (yt_transcript_*), " +
            'the clio coordinator snapshot (clio_mode), and his games: trophy-sys and the steamac vm (firelink_*).',
    },
);

registerHandoffTools(server);
registerTranscriptTools(server);
registerClioTools(server);
registerFirelinkTools(server);

const transport = new StdioServerTransport();
await server.connect(transport);
