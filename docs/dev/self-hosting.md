# 自分の Cloudflare アカウントで運営する

まずローカルで窓口を開設し、メールを 1 件受け取って書き出します。本番で必要になるのは、自分が管理する Cloudflare アカウント、Cloudflare が権威 DNS を提供するドメイン、Workers Paid、運営者の認証に使う Cloudflare Access です。

## 空のローカル環境で試す

Node.js 24、pnpm 12.16.1、Python 3、bash、curl を用意し、このリポジトリのルートに移動してください。以下は新しいチェックアウトと空の D1 を前提とします。Cloudflare へのログインは不要です。

**端末 1** で依存関係を導入します。Vite のビルドで画面を生成し、マイグレーションでテーブルを作ります。

<!-- verify:install -->
```sh
pnpm install --frozen-lockfile
pnpm build
pnpm exec wrangler d1 migrations apply DB --local --persist-to .wrangler/self-host
```

同じ端末でローカル Worker を起動します。固定の運営者を使うため、接続先をループバックに限定します。

<!-- verify:serve -->
```sh
pnpm exec wrangler dev --local --ip 127.0.0.1 --port "${HELPDESK_PORT:-8787}" --persist-to .wrangler/self-host --var ENVIRONMENT:local --var LOCAL_OPERATOR:operator@example.com --var SENDING_DOMAINS:example.com
```

**端末 2** を同じディレクトリで開きます。画面で操作する場合は `http://127.0.0.1:8787/settings` を開き、**全体の設定 → プロジェクトと窓口 → プロジェクトを追加** を開いて、プロジェクト名と窓口アドレスを登録します。以下は curl で同じ窓口を登録する例です。新しい環境で最初にアクセスした `operator@example.com` が全体の管理者になります。API トークンは発行時だけ表示されるので、この端末の環境変数に受け取ります。

<!-- verify:configure -->
```sh
export HELPDESK_URL="http://127.0.0.1:${HELPDESK_PORT:-8787}"
curl -fsS -o /dev/null "$HELPDESK_URL/settings"
curl -fsS -o /dev/null -H "Origin: $HELPDESK_URL" \
  -d 'product=shop&name=Shop&address=support@example.com' "$HELPDESK_URL/actions/mailbox"
HELPDESK_TOKEN=$(curl -fsS -H "Origin: $HELPDESK_URL" -d 'label=self-host&access=read' "$HELPDESK_URL/tokens" \
  | python3 -c 'import re,sys; print(re.search(r"<code>(hd_[0-9a-f]{64})</code>", sys.stdin.read())[1])')
export HELPDESK_TOKEN
node cli/helpdesk.mjs --json doctor
curl -fsS -o /dev/null -H "Origin: $HELPDESK_URL" -d 'enabled=yes' "$HELPDESK_URL/extensions/export"
curl -fsS -o /dev/null -H "Origin: $HELPDESK_URL" -d 'enabled=yes' "$HELPDESK_URL/settings/projects/shop/extensions/export"
curl -fsS -o /dev/null --data-binary @tests/fixtures/mail-flow.eml \
  "$HELPDESK_URL/cdn-cgi/local/email?from=person@example.net&to=support@example.com"
```

診断結果の `ready` が `true` になり、キューが受信メールを取り込むと、受信箱に **Receipt download** が表示されます。画面で会話を開き、本文と添付を確認できます。CLI で会話、メッセージ、操作履歴を JSON Lines に書き出すには、取り込み後、端末 2 で次を実行してください。メールアドレスと連絡先名は既定で伏せられます。本文には問い合わせに含まれる情報が残るので、保存先へのアクセスを制限してください。

<!-- verify:export -->
```sh
node cli/helpdesk.mjs --json list '{}'
umask 077
node cli/helpdesk.mjs --json export.jsonl '{}' \
  | python3 -c 'import json,sys; sys.stdout.write(json.load(sys.stdin)["result"])' > helpdesk-export.jsonl
```

端末 1 で Ctrl-C を押すと Worker が終了します。ローカルの状態は `.wrangler/self-host` に残ります。同じ手順を自動で試す場合は、次のコマンドだけで、一時ディレクトリに環境を作成し、上の各コマンドを実行して JSONL の内容を検査できます。

```sh
python3 scripts/test-self-host.py
```

## 費用とドメインを決める

2026 年 11 月 18 日に確認した料金では、任意のお問い合わせ元に返信するには Workers Paid（月額最低 5 米ドル）が必要です。送信はアカウント全体で月 3,000 通まで含まれ、超過は 1,000 通あたり 0.35 米ドルです。Free でもアカウントで検証済みの宛先への送信はできます。受信ルーティングの通数は無制限で、メールを処理する Worker には Workers の料金が適用されます。[Email Service の料金](https://developers.cloudflare.com/email-service/platform/pricing/)・[Workers の料金](https://developers.cloudflare.com/workers/platform/pricing/)

会話と履歴には D1 の読み書き・保存容量、元メールと添付には R2 の容量・操作数、受信と送信のジョブには Queues の操作数がかかります。各プランの含有枠とアカウント全体の使用量を確認してください。R2 はアカウントで有効にします。[D1 の料金](https://developers.cloudflare.com/d1/platform/pricing/)・[R2 の料金](https://developers.cloudflare.com/r2/pricing/)・[Queues の料金](https://developers.cloudflare.com/queues/platform/pricing/)

既存のメールサーバーを使っている場合は、窓口専用のサブドメイン（例 `support@mail.example.com`）を選ぶと、既存のメール配送を維持できます。以下では運営画面を `desk.example.com`、送受信するドメインを `mail.example.com` とします。例を自分のドメインに置き換えてください。

## Deploy to Cloudflare ボタンで始める

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/piconic-ai/helpdesk)

ボタンは、次の手順のうち、リソースの作成とデプロイを代わりに行います。Cloudflare がこのリポジトリを自分の GitHub アカウントに複製し、`wrangler.jsonc` を読んで D1・R2・Queues を作り、Workers Builds でビルドして Worker をデプロイします。以後は、複製したリポジトリに push するたびに、同じ流れでデプロイされます。[Deploy to Cloudflare ボタン](https://developers.cloudflare.com/workers/platform/deploy-buttons/)

ボタンでは終わらないものがあります。運営画面の Access、カスタムドメイン、メールの送受信、最初の窓口の登録です。Access の値が足りないか正しくないあいだ、Worker は運営者を決められず、運営画面にはだれも入れません。次の順に進めてください。

1. 運営画面のホスト(例 `desk.example.com`)に、Zero Trust の Self-hosted application を作ります。Worker はまだなくてかまいません。アプリの Application Audience (AUD) とチーム名(チームのドメイン `チーム名.cloudflareaccess.com` の前の部分)を控えます。チーム名は、`curl -sS -o /dev/null -w '%{http_code}\n' https://チーム名.cloudflareaccess.com/cdn-cgi/access/certs` が 200 を返すことで確かめられます。
2. 上のボタンを押し、複製先のリポジトリ名と Worker 名を決めます。設定画面で `ACCESS_TEAM`(チーム名)、`ACCESS_AUDIENCE`(AUD)、`SENDING_DOMAINS`(送信ドメイン)を入力します。この 3 つは Worker の secret として保存され、あとのデプロイで上書きされません。
3. ビルドとデプロイの設定は、既定のまま使います。デプロイのたびに、`package.json` の `deploy` が、D1 のマイグレーションと `wrangler deploy` を順に行います。Dead Letter Queue(`helpdesk-dead-letters`)は、存在しなければ Cloudflare が作ります。[Dead Letter Queues](https://developers.cloudflare.com/queues/configuration/dead-letter-queues/)
4. 複製先のリポジトリの `wrangler.jsonc` に、運営画面のホストを `routes`、`workers_dev: false`、`preview_urls: false` で追加して push します。書き方は、次の節の例の `routes` などと同じです。`vars` の `ACCESS_TEAM`・`ACCESS_AUDIENCE`・`SENDING_DOMAINS` は、手順 2 で secret として入れたので、書かないでください。同じ名前を `vars` に書くと、デプロイのときに、その名前の secret が削除されます。[secret と変数の移し替え](https://developers.cloudflare.com/workers/configuration/secrets/)
5. 「送受信を設定する」と「最初の窓口を開設して確認する」へ進みます。

次の点は、まだ実際に押して確かめていません。最初にデプロイしたあとの結果を、このページに反映してください。

- ビルドのトークンで、D1 のマイグレーションが通るか。Workers Builds が自動で作るトークンの権限は、アカウントの設定(読み取り)、Workers Scripts・KV・R2(編集)などで、D1 の編集は挙がっていません。`deploy` の最初の段階で失敗したら、「My Profile → API Tokens」で、そのトークンに D1 の編集を足してください。
- `send_email` の binding を含む設定で、ボタンのデプロイが通るか。
- 設定画面で、3 つの secret に `package.json` の説明が出るか。値を空のままにできるか。
- pnpm 12.16.1 が Workers Builds で入るか。`package.json` の `packageManager` が、使う版の指定です。Node.js は、`.node-version` の 24 が公式にサポートされています。[ビルドイメージ](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/)

### ボタンで始めたあとに、更新する

複製先のリポジトリは、GitHub の fork ではなく、コピーです。「Sync fork」は使えないので、このリポジトリを `upstream` として、自分で取り込みます。複製先のリポジトリで、次を実行します。

```sh
git remote add upstream https://github.com/piconic-ai/helpdesk.git
git fetch upstream
git log --oneline HEAD..upstream/main
git diff --stat HEAD...upstream/main -- migrations wrangler.jsonc package.json
```

1. 取り込む変更と、新しいマイグレーション(`migrations/`)を読みます。マイグレーションは、デプロイのたびに、順に自動で当たります。
2. D1 の復旧点を控えます。`pnpm exec wrangler d1 time-travel info <データベース名>` で確かめられます。Worker は前のバージョンに戻せますが、マイグレーションを当てた D1 は戻りません。戻すときは Time Travel を使います。[D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
3. `git merge upstream/main` で取り込みます。衝突は、自分で足した `routes` などがある `wrangler.jsonc` に出やすいです。自分の設定を残してください。
4. 手元で `pnpm install --frozen-lockfile` と `pnpm build` が通ることを確かめます。
5. 本番のブランチに push します。Workers Builds が、`package.json` の `deploy` に従って、マイグレーションとデプロイを行います。ダッシュボードのビルドの記録で、成功を確かめます。
6. 窓口を 1 つ選び、受信箱が開くことと、外部の検証用メールが 1 件届くことを確かめます。

手順 3 で自分の設定を変えたときは、変えた内容もコミットに含まれます。`ACCESS_TEAM`・`ACCESS_AUDIENCE`・`SENDING_DOMAINS` は secret なので、更新では変わりません。

手でリソースを作りたい場合は、次の手順を使います。

## 本番用のリソースと Access を準備する

自分の fork をチェックアウトし、`origin` が自分のデプロイ用リポジトリを指すことを確認します。以下は導入先で実施する手順です。新規アカウントで、Wrangler が表示するアカウントを確かめてから実行してください。既存リソースを再利用する場合は、その名前と ID を設定します。

```sh
pnpm install --frozen-lockfile
pnpm exec wrangler login
pnpm exec wrangler whoami
pnpm exec wrangler d1 create helpdesk --no-update-config
pnpm exec wrangler r2 bucket create helpdesk-mail --no-update-config
pnpm exec wrangler queues create helpdesk-jobs
pnpm exec wrangler queues create helpdesk-dead-letters
```

`wrangler.jsonc` の既存の binding を次の対応に合わせます。D1 の `database_id` は作成時に表示された UUID に差し替えてください。

| binding | 接続先と役割 |
| --- | --- |
| `DB` | D1 `helpdesk`。マイグレーションは `migrations` |
| `RAW` | R2 `helpdesk-mail`。元メール・添付 |
| `JOBS` | Queues `helpdesk-jobs`。consumer の失敗が続いたジョブは `helpdesk-dead-letters` |
| `EMAIL` | `send_email` の送信 binding |
| `ASSETS` | `./public` の画面と静的ファイル。認証を通すため `run_worker_first` を有効にする |
| `AI` | チャット拡張を有効にする場合に Workers AI を接続 |

Zero Trust の Access で運営画面のホスト全体を対象に Self-hosted application を作り、初回セットアップ担当者だけを許可する Allow ポリシーを設定します。アプリの Application Audience (AUD) とチーム名を控えます。Worker はリクエストの JWT について署名、発行者と対象アプリを検証します。[Self-hosted application の設定](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/)・[Access JWT の検証](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)

次は `wrangler.jsonc` のトップレベルに追加するキーの例です。実際のチーム名、AUD、DNS 名に置き換えてください。本番環境の設定から開発用の `LOCAL_OPERATOR` を取り除きます。`SENDING_DOMAINS` には送信を有効にした窓口のドメインをカンマ区切りで指定します。Cron と Queues の consumer は配布設定を引き継ぎます。

```json
{
  "routes": [{ "pattern": "desk.example.com", "custom_domain": true }],
  "workers_dev": false,
  "preview_urls": false,
  "vars": {
    "ENVIRONMENT": "production",
    "ACCESS_TEAM": "your-team",
    "ACCESS_AUDIENCE": "replace-with-your-application-aud",
    "SENDING_DOMAINS": "mail.example.com"
  }
}
```

CLI・MCP を使う場合は、`/api/*` と `/mcp` にパスを限定した Access アプリの Bypass ポリシーを作り、Worker の Bearer トークン認証へ通します。公開フォームやヘルプを提供する場合は、使う拡張の公開 URL、ヘルプの入口 `/help/`、アイコン `/help/product-icon/*`、静的ファイルの `/styles.css`、`/ui/*`、`/components/*` をパス限定の例外にします。埋め込みチャットを使う場合は `/widget.js` も公開します。運営画面・設定・トークン発行の URL は運営者だけに許可します。[CLI と MCP の認証](machine-access.md)・[Access のパスの優先順位](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/)

## 送受信を設定する

1. Cloudflare Dashboard の **Email Service** で窓口のドメインに Email Routing を設定し、対象ドメインについて表示された MX・TXT レコードを登録します。既存 MX がある場合は先に移行先と配信切替の時刻を確認します。[受信の初期設定](https://developers.cloudflare.com/email-service/get-started/route-emails/)
2. **Email Service → Email Sending → Onboard Domain** で同じドメインを選びます。バウンス用 MX と、SPF・DKIM・DMARC 用 TXT の名前・値を確認し、登録と検証が完了するまで待ちます。窓口の From アドレスがこのドメインに属することを確認します。[送信ドメインの設定](https://developers.cloudflare.com/email-service/get-started/send-emails/)
3. 下記のデプロイと窓口登録を終えた後に、Email Routing のカスタムアドレスで宛先（例 `support@mail.example.com`）、アクション **Send to a Worker**、今回デプロイした Worker を選択して有効にします。API から操作する場合は対象ゾーンの **Email Routing Rules Write** 権限を付与し、`POST /zones/{zone_id}/email/routing/rules` の `matchers` に宛先、`actions` に `worker` と Worker 名を指定します。[Email Routing ルール API](https://developers.cloudflare.com/api/resources/email_routing/subresources/rules/methods/create/)

## 承認済みのコミットから初回デプロイ・更新する

初回は自分の fork に設定をコミットします。更新時には upstream の変更・新しいマイグレーションを取り込み、変更した設定や拡張のコードもコミット対象に含めます。アップグレードの前に D1 の復旧点と R2 の保存状況を確認してください。JSONL は会話を持ち出すための書き出しです。検索に FTS5 の仮想テーブルを使うため、D1 の SQL ダンプを SQLite CLI 用に取得した場合、そのダンプを D1 に直接インポートすることはできません。D1 の復旧手順には Time Travel を使用してください。[D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)・[仮想テーブルを含む D1 のエクスポート](https://developers.cloudflare.com/changelog/post/2026-11-12-d1-export-virtual-tables/)

```sh
git remote get-url origin
git diff --check
git add wrangler.jsonc helpdesk.config.ts
git diff --cached
git commit -m "Configure helpdesk for our domain"
```

以下のブロックは bash で実行します。まず、対象のブランチと SHA を自分のリモートへ push し、その SHA を別ディレクトリにチェックアウトします。途中で失敗したら処理を中断してください。

```sh
set -eu
test -z "$(git status --porcelain)"
branch=$(git symbolic-ref --short HEAD)
release_sha=$(git rev-parse HEAD)
git push origin "HEAD:refs/heads/$branch"
test "$(git ls-remote origin "refs/heads/$branch" | cut -f1)" = "$release_sha"
release_dir=$(mktemp -d)
git worktree add --detach "$release_dir" "$release_sha"
cd "$release_dir"
test "$(git rev-parse HEAD)" = "$release_sha"
pnpm install --frozen-lockfile
pnpm build
test -z "$(git status --porcelain)"
printf 'Verified pushed commit %s\n' "$release_sha"
```

デプロイ担当者が SHA、対象アカウント、D1 のマイグレーション内容を確認し、本番反映を承認してから、**同じ端末・同じ worktree** で実行します。Wrangler が出力する Worker の URL と Version ID、push 結果、SHA、最後の作業ツリー状態を運用記録に残します。

```sh
test "$(git rev-parse HEAD)" = "$release_sha"
test -z "$(git status --porcelain)"
pnpm exec wrangler whoami
pnpm exec wrangler d1 migrations apply DB --remote
pnpm exec wrangler deploy
git rev-parse HEAD
git status --short --branch
```

## 最初の窓口を開設して確認する

1. 初回セットアップ担当者が Access を通って `https://desk.example.com/settings` にログインします。最初の運営者が「全体の設定」を開けることを確認します。
2. **全体の設定 → プロジェクトと窓口 → プロジェクトを追加** でプロジェクト名を入力し、窓口のアドレスを指定します。自動送信を行う拡張が有効なら対象・条件を読み、**自動送信を承認して窓口を登録** を押します。必要に応じて **拡張の管理** で有効な送信拡張を調整します。Email Routing でこのアドレスを Worker に向けます。
3. 他の運営者を加えるには、Access の Allow ポリシーにその人を追加します。**プロジェクトの設定** で対象を選び、**メンバー → メールアドレスで招待** でログインに使うアドレスと役割を登録します。招待された人が Access を通って初めてログインすると、そのプロジェクトが受信箱に表示されます。
4. **全体の設定 → API トークンの管理** で読み取り権限のトークンを発行し、端末で `HELPDESK_URL` に本番 URL、`HELPDESK_TOKEN` に表示された値を設定します。`node cli/helpdesk.mjs doctor` で窓口・送信ドメインの不足を確認し、表示された設定を修正します。Cloudflare 側も照合する場合は端末だけに `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ZONE_IDS`（対象ゾーン ID のカンマ区切り）を渡し、`node cli/helpdesk.mjs --live doctor` を実行します。通常の診断は宣言済みドメイン、実照合はゾーンの Email Sending API が返す有効なドメインを確認します。[送信ドメイン一覧 API](https://developers.cloudflare.com/api/resources/email_sending/subresources/subdomains/methods/list/)
5. 外部の検証用メールから窓口に送信し、受信箱に 1 件現れることを確認します。返信をプレビューして送信し、外部の受信箱で From、本文、スレッド表示を確認します。さらにその返信へ返事を送り、同じ会話に届くことを確認します。
6. **プロジェクトの設定** で対象を選び、**保存期間** を設定します。必要な場合は **拡張の管理** で export を有効にし、ローカル例のエクスポートコマンドを本番 URL と読み取りトークンで実行します。サンプルのアドレスやメッセージを実際の値に置き換え、エクスポートに期待した履歴が含まれることを確認してください。

外部の利用者に公開ヘルプの入口を案内する場合は、対象のプロジェクトで公開受付を開始します。「公開のヘルプ」で「ヘルプの入口にこのプロジェクトを掲載する」を選び、「公開設定を保存」を押します。ログアウトしたブラウザで `https://desk.example.com/help/` を開き、掲載したプロジェクトから窓口へ進めることを確認してください。
