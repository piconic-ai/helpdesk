# helpdesk

複数のプロジェクトを運営する個人開発者向けのメールヘルプデスクです。ひとつの受信箱で問い合わせを読み、それぞれの窓口アドレスから返信します。相手は普段のメールでやりとりを続けられます。

会話から GitHub issue を起票したり、よくある質問をヘルプ記事にしたりできます。CLI と MCP からも同じ操作を呼べます。エージェントが書いた返信は、人が承認するまで送信されません。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/piconic-ai/helpdesk)

ボタンはリポジトリを複製し、設定値を尋ねずに `cf build` と `cf deploy --prebuilt` を実行します。複製先の `cloudflare.config.ts` で 3 つのテキスト値と `domains` を編集し、D1 のマイグレーション、Access、メールを手動で設定します。先に[手順と未確認事項](docs/dev/self-hosting.md#deploy-to-cloudflare-ボタンで始める)をお読みください。

まずローカルでサンプルメールを受信して返信を試してください。自分の Cloudflare アカウントで使う場合は、セルフホストの手順に沿って窓口のドメインと Access を設定します。

[ヘルプチャットの埋め込み](docs/dev/embedding.md) · [ローカル開発手順](docs/dev/development.md)・[セルフホスト](docs/dev/self-hosting.md)・[CLI と MCP](docs/dev/machine-access.md)・[拡張の作り方](docs/dev/extensions.md)・[English](README.md)

## ライセンス

Helpdesk のライセンスは [MIT](LICENSE) です。BarefootJS 由来の UI 部品には、[元の著作権表示とライセンス](src/ui/BAREFOOT-LICENSE)を同梱しています。
