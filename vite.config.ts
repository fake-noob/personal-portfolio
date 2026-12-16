import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Dev-only ingest route.
 *
 * The browser posts a source + the canonical graph inventory here; this
 * middleware (Node, never shipped in the bundle) calls the model with the key
 * from the environment and returns the JSON draft. In production the same
 * contract must be served by a real function that verifies the owner
 * server-side — see docs/LLM-INGESTION.md.
 *
 * `OPENAI_API_KEY` is read without the VITE_ prefix on purpose: only VITE_*
 * values are inlined into client code.
 */
function ingestMiddleware(mode: string): Plugin {
  return {
    name: 'portfolio-ingest-dev-route',
    apply: 'serve',
    configureServer(server) {
      const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
      const apiKey = env.OPENAI_API_KEY ?? env.OPENAI_KEY ?? ''
      const model = env.INGEST_MODEL ?? 'gpt-4o-mini'
      const maxBody = 3 * 1024 * 1024

      server.middlewares.use('/api/ingest', (req, res) => {
        const json = (status: number, payload: unknown) => {
          res.statusCode = status
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify(payload))
        }

        if (req.method !== 'POST') {
          json(405, { error: 'Use POST.' })
          return
        }

        // Local-only: refuse cross-origin browser requests so a random page
        // cannot spend the owner's credits from a dev machine on the LAN.
        const origin = req.headers.origin
        const host = req.headers.host
        if (origin && host && new URL(origin).host !== host) {
          json(403, { error: 'Cross-origin ingest is not allowed.' })
          return
        }

        if (!apiKey) {
          json(503, {
            error:
              'No model credentials: add OPENAI_API_KEY to .env (server-side, no VITE_ prefix) and restart the dev server.',
          })
          return
        }

        let size = 0
        const chunks: Buffer[] = []
        req.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > maxBody) {
            json(413, { error: 'Source too large.' })
            req.destroy()
            return
          }
          chunks.push(chunk)
        })
        req.on('end', async () => {
          let body: {
            source?: { text?: string; filename?: string; kind?: string }
            context?: unknown
            instructions?: string
            schema?: unknown
            schemaName?: string
          }
          try {
            body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          } catch {
            json(400, { error: 'Invalid JSON body.' })
            return
          }

          const text = String(body?.source?.text ?? '').slice(0, 80_000)
          if (!text.trim()) {
            json(400, { error: 'No source text.' })
            return
          }

          try {
            const upstream = await fetch('https://api.openai.com/v1/chat/completions', {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                authorization: `Bearer ${apiKey}`,
              },
              body: JSON.stringify({
                model,
                temperature: 0.2,
                messages: [
                  {
                    role: 'system',
                    content: String(body.instructions ?? 'Extract portfolio content as JSON.'),
                  },
                  {
                    role: 'user',
                    content: JSON.stringify({
                      source: { filename: body.source?.filename, kind: body.source?.kind, text },
                      existingInventory: body.context,
                    }),
                  },
                ],
                response_format: body.schema
                  ? {
                      type: 'json_schema',
                      json_schema: {
                        name: body.schemaName ?? 'portfolio_ingest',
                        strict: true,
                        schema: body.schema,
                      },
                    }
                  : { type: 'json_object' },
              }),
            })

            if (!upstream.ok) {
              const detail = await upstream.text().catch(() => '')
              json(502, {
                error: `Model call failed (${upstream.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`,
              })
              return
            }

            const payload = (await upstream.json()) as {
              model?: string
              choices?: { message?: { content?: string } }[]
            }
            const content = payload.choices?.[0]?.message?.content ?? ''
            let draft: unknown
            try {
              draft = JSON.parse(content)
            } catch {
              json(502, { error: 'The model did not return valid JSON.' })
              return
            }
            json(200, { draft, model: payload.model ?? model })
          } catch (err) {
            json(502, {
              error: err instanceof Error ? err.message : 'Unknown ingest failure.',
            })
          }
        })
      })

      server.config.logger.info(
        apiKey
          ? `[ingest] dev route ready at /api/ingest (model: ${model})`
          : '[ingest] dev route ready at /api/ingest — no OPENAI_API_KEY, requests will 503',
      )
    },
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), ingestMiddleware(mode)],
  server: {
    host: true,
    port: 5173,
  },
}))
