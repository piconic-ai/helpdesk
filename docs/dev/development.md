# ローカルで開発する

## 例示データで操作する

Node.js 24 と pnpm 12.16.1 を使用します。次のコマンドで問い合わせ・課題・記事候補の入った Worker を起動し、表示されたループバック URL を開きます。佐藤 優としてログインできます。メールと GitHub はローカルの模擬サービスに接続し、操作したデータはプロセスの終了時に消去されます。

```sh
pnpm install --frozen-lockfile
pnpm dev:demo
```

Slide と Desk の窓口に加え、開催年別のカンファレンスが登録されています。サイドバーで選べる使用中のプロジェクトは8件です。デモを起動し直すと元の状態に戻ります。[ハンズオン](../hands-on.md)

## 空の窓口から始める

Node.js 24 と pnpm 12.16.1 を使います。リポジトリのルートで次を実行してください。

このプロジェクトは Node.js 24 を使います（cf は 22.18 以上が必要で、Bun は使えません）。`cf dev` の既定の `development` モードでのみ、Vite の開発サーバーが `ENVIRONMENT=local`、`LOCAL_OPERATOR=operator@example.com`、`SENDING_DOMAINS=example.com` を設定します。次の UUID は開発用 D1 の固定値です。必ず `--local` を付けてください。

`pnpm build` は `cf build` を呼び、画面、CSS、Worker を生成します。`pnpm cf-typegen` は型定義を更新します。全体の型検査は CI で実行します。

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm exec cf d1 migrations apply 00000000-0000-4000-8000-000000000001 --local --dir migrations
pnpm build
pnpm dev
```

## 受信から完了まで

1. ブラウザで `http://127.0.0.1:8787/settings` を開きます。初回の運営者が全体の管理者になります。
2. **全体の設定 → プロジェクトと窓口 → プロジェクトを追加** を開き、**プロジェクト名** に `Shop`、**窓口アドレスの先頭** に `support` を入力し、**送信ドメイン** で `example.com` を選びます。自動送信の条件を確認し、**自動送信を承認して窓口を登録** を押します。送信拡張を無効にした環境では **窓口を登録** と表示されます。
3. 別の端末で、添付と HTML 本文を含むメールをローカルの受信口に渡します。

   ```sh
   curl --fail-with-body --data-binary @tests/fixtures/mail-flow.eml \
     'http://127.0.0.1:8787/cdn-cgi/local/email?from=person@example.net&to=support@example.com'
   ```

4. **未対応** を開きます。キューがメールを取り込むと **Receipt download** が現れます。会話を開くと送信元、本文、添付、返信欄が表示されます。
5. **返信** に本文を書き、**プレビュー** で確認して **送信** を押します。ローカルの Email Service が送信を受け付けると、会話は `pending` になります。必要に応じてページを再読み込みしてください。
6. 同じ会話に相手の返事が入ることを確かめます。次のメールを投入し、会話を再読み込みしてください。本文が追加され、状態が `open` に戻ります。

   ```sh
   curl --fail-with-body --data-binary @tests/fixtures/mail-follow-up.eml \
     'http://127.0.0.1:8787/cdn-cgi/local/email?from=person@example.net&to=support@example.com'
   ```

7. **完了にする** を押すと、既定の受信箱から会話が消えます。サイドバーの **完了** を開くと、完了済みの会話を確認できます。

開発用の固定運営者はループバックだけで使用します。cf は D1 と R2 の状態を `.cloudflare/state/v3` に保存します。同じメールを再投入すると再配送として扱います。新しい会話を試すときは、例を別ファイルに複製し、Message-ID を変えてください。

この手順の自動テストは、一時ディレクトリに DB を作成して Chromium で操作します。受信には cf のローカルメール入口を使い、送信はローカルに記録されます。受信者のメールソフトへの到達性とスレッド表示は、本番用の窓口で人が確認します。

```sh
pnpm exec vitest run tests/mail-flow.test.ts
```

[Cloudflare のローカル受信手順](https://developers.cloudflare.com/email-service/observability/local-development/routing/)と[ローカル送信の仕組み](https://developers.cloudflare.com/email-service/observability/local-development/sending/)も参照してください。

## 変更を検証する

```sh
pnpm format:check
pnpm build
pnpm exec tsc --noEmit
pnpm test:coverage
python3 scripts/check-docs.py
cccc .
```

CI は Chromium と cccc v1.8.6 を使用します。カバレッジの内訳は `coverage/coverage-summary.json` に出ます。`scripts/layers.test.mjs` は各ファイルの依存方向と核から拡張への依存を検査します。BarefootJS のコンポーネントを編集したら、再度 `pnpm build` を実行してテンプレートとブラウザ用のスクリプトを更新してください。

記事の推薦を変更するときは、[モデルと費用、確率の基準](article-suggestions.md)と[日本語の評価手順](../reports/suggest-eval.md)を参照してください。
