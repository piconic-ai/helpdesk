# helpdesk

A self-hosted email helpdesk for developers supporting several projects. Read requests in one inbox, reply from each project’s own address, and keep the conversation on the customer’s existing email thread.

An operator can turn a conversation into a GitHub issue, publish help articles, or use the CLI and MCP server to find requests and prepare replies for approval. Install the Worker, D1, private R2 storage and Queues in your Cloudflare account.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/piconic-ai/helpdesk)

The button clones this repository and runs `cf build` and `cf deploy --prebuilt` without prompting for bindings. Set the three text values and `domains` in the clone’s `cloudflare.config.ts`, apply D1 migrations manually, and configure Access and email. Read [the setup steps and unverified items](docs/dev/self-hosting.md#deploy-to-cloudflare-ボタンで始める) first.

Start with the local walkthrough, then follow the self-hosting guide to connect a domain and protect the operator inbox with Cloudflare Access. The setup and development guides are in Japanese.

To try the inbox with sample conversations, run `pnpm install --frozen-lockfile` and `pnpm dev:demo`, then open [the demo inbox](http://127.0.0.1:8788/). You can reply, leave an internal note, or ask a question in [the help chat](http://127.0.0.1:8788/help/chat/slide). Email delivery and article recommendations are simulated locally. The sample data resets when you restart the demo.

[Embed the help chat](docs/dev/embedding.md) · [Local walkthrough](docs/dev/development.md) · [Self-hosting](docs/dev/self-hosting.md) · [CLI and MCP](docs/dev/machine-access.md) · [Extension development](docs/dev/extensions.md) · [日本語](README.ja.md)

## License

Helpdesk uses the [MIT License](LICENSE). The UI components adapted from BarefootJS retain the [BarefootJS copyright and license notice](src/ui/BAREFOOT-LICENSE).
