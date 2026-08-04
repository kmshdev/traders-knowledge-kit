# TRACE ICT Knowledge Interface

This package adds three deliberately separate interfaces over the local ICT Omnigraph graph:

- a browser notebook built from `ict-knowledge.notebook.yaml` and the published `@modernrelay/notebook` renderer;
- a typed status and compatibility layer using `@modernrelay/omnigraph` directly;
- a stdio MCP process built with `@modernrelay/omnigraph-mcp`.

The browser is read-only and sends only stored-query names and typed parameters. The local BFF injects the bearer token into `/og` requests; the token is never included in notebook YAML or browser configuration.

## Install and validate

From the repository root:

```sh
npm --prefix omnigraph/ict-knowledge/interface install
npm --prefix omnigraph/ict-knowledge/interface run typecheck
npm --prefix omnigraph/ict-knowledge/interface test
npm --prefix omnigraph/ict-knowledge/interface run build
```

With `omnigraph-server` running:

```sh
export OMNIGRAPH_TOKEN="your-local-token"
npm --prefix omnigraph/ict-knowledge/interface run notebook:validate
npm --prefix omnigraph/ict-knowledge/interface run dev
```

Open `http://127.0.0.1:4321`. Runtime configuration is documented in `.env.example`; the server reads process environment directly and does not load `.env` files itself.

## MCP

Run the stdio server directly:

```sh
OMNIGRAPH_BASE_URL=http://127.0.0.1:8080 \
OMNIGRAPH_GRAPH_ID=ict-knowledge \
OMNIGRAPH_DEFAULT_BRANCH=main \
OMNIGRAPH_TOKEN="your-local-token" \
npm --prefix omnigraph/ict-knowledge/interface run mcp
```

`mcp.example.json` shows the corresponding host configuration. Store the real token in the host's secret mechanism, not in this repository.
