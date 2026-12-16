# 自分の Cloudflare アカウントで運営する

まずローカルで窓口を開設し、メールを 1 件受け取って書き出します。本番で必要になるのは、自分が管理する Cloudflare アカウント、Cloudflare が権威 DNS を提供するドメイン、Workers Paid、運営者の認証に使う Cloudflare Access です。

## 空のローカル環境で試す

Node.js 24、pnpm 12.16.1、Python 3、bash、curl を用意し、このリポジトリのルートに移動してください。以下は新しいチェックアウトと空の D1 を前提とします。Cloudflare へのログインは不要です。

このプロジェクトは Node.js 24 を使います（cf は 22.18 以上が必要で、Bun は使えません）。`cf dev` の既定の `development` モードでのみ、Vite の開発サーバーが `ENVIRONMENT=local`、`LOCAL_OPERATOR=operator@example.com`、`SENDING_DOMAINS=example.com` を設定します。次の UUID は開発用 D1 の固定値です。必ず `--local` を付けてください。

**端末 1** で依存関係を導入します。Vite のビルドで画面を生成し、マイグレーションでテーブルを作ります。

<!-- verify:install -->
```sh
pnpm install --frozen-lockfile
pnpm build
pnpm exec cf d1 migrations apply 00000000-0000-4000-8000-000000000001 --local --dir migrations
```

同じ端末でローカル Worker を起動します。固定の運営者を使うため、接続先をループバックに限定します。

<!-- verify:serve -->
```sh
pnpm exec cf dev -- --host 127.0.0.1 --port "${HELPDESK_PORT:-8787}" --strictPort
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

端末 1 で Ctrl-C を押すと Worker が終了します。ローカルの状態は `.cloudflare/state/v3` に残ります。同じ手順を自動で試す場合は、次のコマンドだけで、一時ディレクトリに環境を作成し、上の各コマンドを実行して JSONL の内容を検査できます。

```sh
python3 scripts/test-self-host.py
```

## 費用とドメインを決める

2026 年 11 月 18 日に確認した料金では、任意のお問い合わせ元に返信するには Workers Paid（月額最低 5 米ドル）が必要です。送信はアカウント全体で月 3,000 通まで含まれ、超過は 1,000 通あたり 0.35 米ドルです。Free でもアカウントで検証済みの宛先への送信はできます。受信ルーティングの通数は無制限で、メールを処理する Worker には Workers の料金が適用されます。[Email Service の料金](https://developers.cloudflare.com/email-service/platform/pricing/)・[Workers の料金](https://developers.cloudflare.com/workers/platform/pricing/)

会話と履歴には D1 の読み書き・保存容量、元メールと添付には R2 の容量・操作数、受信と送信のジョブには Queues の操作数がかかります。各プランの含有枠とアカウント全体の使用量を確認してください。R2 はアカウントで有効にします。[D1 の料金](https://developers.cloudflare.com/d1/platform/pricing/)・[R2 の料金](https://developers.cloudflare.com/r2/pricing/)・[Queues の料金](https://developers.cloudflare.com/queues/platform/pricing/)

既存のメールサーバーを使っている場合は、窓口専用のサブドメイン（例 `support@mail.example.com`）を選ぶと、既存のメール配送を維持できます。以下では運営画面を `desk.example.com`、送受信するドメインを `mail.example.com` とします。例を自分のドメインに置き換えてください。

## Deploy to Cloudflare ボタンで始める

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/piconic-ai/helpdesk)

[cf を使うリポジトリの仕様](https://developers.cloudflare.com/workers/platform/deploy-buttons/#repositories-that-use-cf)では、設定画面でリソース名や変数を尋ねません。複製先の Workers Builds は `package.json` のスクリプトを使わず、`npx cf build` と `npx cf deploy --prebuilt` を実行します。識別子のないリソースは初回デプロイ時に作成され、次回から再利用されます。名前を指定したリソースは下表と照合してください。

1. 運営画面のホスト全体（例 `desk.example.com`）に Access の Self-hosted application を作り、初回担当者だけを許可します。Application Audience（AUD）とチーム名を控えます。`<team>` はチーム名だけに置き換え、次の応答が 200 になることを確認します。

   ```sh
   curl -sS -o /dev/null -w '%{http_code}\n' 'https://<team>.cloudflareaccess.com/cdn-cgi/access/certs'
   ```

2. 対象アカウントと初回デプロイの承認を確認してからボタンを押し、自分の GitHub アカウントに複製します。初期設定では `ACCESS_TEAM`・`ACCESS_AUDIENCE`・`SENDING_DOMAINS` は空文字列です。Access の設定が揃うまで運営画面には入れません。
3. 複製先をチェックアウトし、下の設定例に従って `cloudflare.config.ts` の 3 つのテキスト値と `domains` を編集します。これらはリポジトリに記録されます。秘密情報は入れません。
4. 初回ビルドの結果と実際に接続された D1 の UUID を確認し、下記の手動マイグレーションを行います。設定変更を承認後にコミットして本番ブランチに push し、Workers Builds の SHA と結果を確認します。「送受信を設定する」「最初の窓口を開設して確認する」に進みます。

### D1 のマイグレーションを手動で適用する

ボタンからマイグレーションを実行するフックは公式手順にありません。[移行ガイド](https://developers.cloudflare.com/cf/wrangler/migrate/#d1-migrations)に従い、`migrations/` をコマンドで指定します。`DB` やデータベース名は使えません。導入先で cf にログインし、対象アカウントを確認します。承認済みの push 済みコミットをクリーンな状態でチェックアウトし、依存関係を導入します。`cf d1 list` で、初回ビルドが作った D1(名前は `helpdesk`)の UUID を調べ、`D1_ID` に設定して実行します。以降のデプロイの手順も、同じ端末の `D1_ID` を使います。`--local` がないため本番の D1 が変わります。

```sh
pnpm exec cf d1 list
export D1_ID=<上で確認した helpdesk の UUID>
pnpm exec cf d1 migrations apply "${D1_ID:?}" --dir migrations
```

### D1 の場所を選ぶ

Deploy ボタンが作る D1 は、Cloudflare のビルド機に近い場所（北米東部のことが多い）に置かれます。運営者が遠くにいると、画面を開くたびに複数回の問い合わせが海を渡ります。東京から北米東部の例では、1 回の問い合わせが約 170 ms で、会話ページの表示が数秒かかりました。D1 を運営者の近くに置くと、同じページが 1 秒以内に表示されました。

D1 の場所は、確認と作成のときだけ指定できます。作ったあとには変えられません。

```sh
pnpm exec cf d1 get "${D1_ID:?}"
```

応答の `running_in_region` が場所です（`ENAM` は北米東部、`APAC` はアジア太平洋）。運営者から遠い場合は、手動で作る手順の `cf d1 create` に `--primary-location-hint` を付けて、近い場所に作ります。値は `wnam`・`enam`・`weur`・`eeur`・`apac`・`oc` から選びます。

```sh
pnpm exec cf d1 create --name helpdesk --primary-location-hint apac
```

すでに遠い場所に作ってある場合は、新しい D1 を別の名前で作り、スキーマと行を写してから、`cloudflare.config.ts` の `DB` を新しい UUID に変えます。`cf d1` には書き出しと取り込みがないので、導入直後のデータが少ないうちに行います。行を写し終えてから、トリガーとビュー（`sqlite_master` の `CREATE` 文）を作ってください。先に作ると、チケット番号の採番などが、写している最中に動きます。古い D1 は、新しい D1 で動くことを確かめてから削除します。

### まだ確かめていない

- ボタンでの複製から本番反映までの動作、Workers Builds での Node.js 24 と pnpm 12.16.1 の導入、設定画面で入力を求められないこと。
- 初回ビルドの権限、名前付きの D1・R2・Queues と Dead Letter Queue の作成・再利用、送信用 `EMAIL` の接続。作成されない場合は下記の手動手順で不足分を用意します。
- 実アカウントでの D1 の手動適用、更新時の再デプロイ、ドメインと Access の連携、受信、送信、メールソフトでの表示。

### ボタンで始めたあとに、更新する

複製先は独立したコピーです。初回だけ `git remote add` で配布元を登録します。

```sh
git remote add upstream https://github.com/piconic-ai/helpdesk.git
git fetch upstream
git log --oneline HEAD..upstream/main
git diff --stat HEAD...upstream/main -- migrations cloudflare.config.ts package.json
```

1. 新しい SQL と稼働中の Worker の互換性を確認し、[D1 の復旧点](https://developers.cloudflare.com/d1/reference/time-travel/)を控えます。Worker のロールバックでは D1 は戻りません。
2. 更新用ブランチで `git merge upstream/main` を実行し、複製先の 3 つの値、`domains` とリソースの接続先を残します。`pnpm install --frozen-lockfile` と `pnpm build` を実行します。
3. 変更をコミットして更新用ブランチに push します。承認後、その SHA のクリーンなチェックアウトから上の手動手順で新しい SQL を適用します。旧版と互換性がない場合は先に停止時間を設けます。
4. 本番ブランチへの反映で Workers Builds が起動します。SHA、ビルドとデプロイの結果、受信箱の表示と検証メールの到着を確認します。

## 本番用のリソースと Access を準備する

手動導入では自分の fork を使います。導入先でログインし、アカウントと作成の承認を確認してから、不足するリソースだけを作成します。

```sh
pnpm install --frozen-lockfile
pnpm exec cf auth login
pnpm exec cf auth whoami
pnpm exec cf d1 create --name helpdesk
pnpm exec cf r2 buckets create --name helpdesk-mail
pnpm exec cf queues create --queue-name helpdesk-jobs
pnpm exec cf queues create --queue-name helpdesk-dead-letters
```

手動作成した D1 は、`cf d1 list` で UUID を調べ、自分の fork の `cloudflare.config.ts` の `DB` を `bindings.d1({ id: '<UUID>' })` に変え、同じ値を端末の `D1_ID` に設定します。配布元には ID を追加しません。

| binding | 接続先と役割 |
| --- | --- |
| `DB` | D1 `helpdesk`。マイグレーションは `migrations` |
| `RAW` | R2 `helpdesk-mail`。元メール・添付 |
| `JOBS` | Queues `helpdesk-jobs`。consumer の失敗が続いたジョブは `helpdesk-dead-letters` |
| `EMAIL` | `bindings.sendEmail()` の送信 binding |
| `ASSETS` | `./public` の画面と静的ファイル。静的ファイルは Cloudflare が Worker を呼ばずに返す(`runWorkerFirst` は `false`)。応答のヘッダーは `public/_headers` で決める |
| `AI` | チャット拡張を有効にする場合に Workers AI を接続 |

Zero Trust の Access で運営画面のホスト全体を対象に Self-hosted application を作り、初回セットアップ担当者だけを許可する Allow ポリシーを設定します。アプリの Application Audience (AUD) とチーム名を控えます。Worker はリクエストの JWT について署名、発行者と対象アプリを検証します。[Self-hosted application の設定](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/)・[Access JWT の検証](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)

複製先の `cloudflare.config.ts` の `worker` で `domains: ['desk.example.com']`、`workersDev: false`、`previewUrls: false` を指定します。`worker.env` では次の 3 行の値だけを置き換えます。チーム名には URL やドメインを含めません。送信ドメインが複数ある場合はカンマで区切ります。`ENVIRONMENT` は `production` のままにします。

```ts
ACCESS_TEAM: bindings.text('your-team'),
ACCESS_AUDIENCE: bindings.text('your-application-aud'),
SENDING_DOMAINS: bindings.text('mail.example.com'),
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
git add cloudflare.config.ts helpdesk.config.ts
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

デプロイ担当者が SHA、対象アカウント、D1 のマイグレーション内容を確認し、本番反映を承認してから、**同じ端末・同じ worktree** で実行します。cf が出力する Worker の URL と Version ID、push 結果、SHA、最後の作業ツリー状態を運用記録に残します。

```sh
test "$(git rev-parse HEAD)" = "$release_sha"
test -z "$(git status --porcelain)"
pnpm exec cf auth whoami
pnpm exec cf d1 migrations apply "${D1_ID:?}" --dir migrations
pnpm exec cf deploy --prebuilt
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
