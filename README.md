# koi-tre-auth

**koi-tre-auth** は、koi-tre の認証機能とアプリケーション API を提供する SvelteKit プロジェクトです。
Firebase 認証、Drizzle、PostgreSQL を使って Dify アプリ連携用の API と利用履歴管理を提供します。

## Features

- **SvelteKit** をベースにした最新のフロントエンド開発環境
- Firebase を用いた認証機能
- 全6人・各12話の本編、日常交流、季節イベント、パート別の再練習
- 5観点・25点の星形グラフ、3/6往復の具体的な振り返り
- 6往復で獲得する場面専用イラストと、拡大鑑賞・人物別収集状況のあるアルバム
- 無料10枠、人物別24枠、Plus60枠と、3往復1枠・6往復2枠の消費管理
- Stripeのテスト購入・月額契約・期間末解約・返金通知への対応
- Drizzle + PostgreSQL を利用したデータベース連携
- Dify アプリから利用する内部 API
- Vercel の Git 連携による Preview・本番デプロイ
- ESLint と Prettier によるコードフォーマットと静的解析

本編・料金・進行の仕様と検証結果は [docs/routes-and-billing.md](docs/routes-and-billing.md) を参照してください。決済はテストモードだけに限定し、Stripe本番キーとVercel Productionでは有効になりません。

仕様と公開状況の入口は [文書一覧・実装状況](docs/README.md)、評価・改善提案の考え方は [評価・アドバイスの基本方針](docs/evaluation-principles.md) を参照してください。

## Prerequisites

- [Node.js](https://nodejs.org/) v24
- pnpm 10.30.2（`package.json` の `packageManager` に固定）
- PostgreSQL
- Firebase プロジェクト設定

## Getting Started

### 1. リポジトリのクローン

```bash
git clone https://github.com/your-username/koi-tre-auth.git
cd koi-tre-auth
```

### 2. 依存パッケージのインストール

```bash
pnpm install --frozen-lockfile
```

### 3. 環境変数の設定

`.env.example` をコピーして `.env` ファイルを作成し、Firebase / Firebase Admin / PostgreSQL / Dify API トークン / Dify アクセスキー署名シークレットを設定してください。

> **注意:** 各サービスのキーやドメインは、実際の値に置き換えてください。

### 4. ローカル DB のセットアップ

```bash
createdb koitre
pnpm db:migrate
```

新規環境はmigrationだけで利用できます。旧データを取り込む場合の `db:setup` は migration 適用後に `db_cluster-13-07-2025@01-16-45.neon-ready-no-connect.sql` から `public.users` と `public.operations` の seed を投入します。

DB 系コマンドは通常 `.env` を読み込みます。production 向けには `NODE_ENV=production` を指定した別スクリプトを用意しており、`.env.production` を読み込んで実行します。

```bash
pnpm db:reset
pnpm db:status
pnpm db:generate:prod
pnpm db:reset:prod
pnpm db:status:prod
pnpm db:migrate:prod
pnpm db:seed:prod
pnpm db:setup:prod
```

### 5. 開発サーバーの起動

開発サーバーを起動して、ローカル環境で動作を確認します。

```bash
pnpm dev
```

ブラウザで [http://localhost:5173](http://localhost:5173) を開いて、アプリケーションを確認してください。

## 新しい練習画面

`dify/koi-tre-practice.yml` を別のDify Workflowアプリへインポートし、モデル認証を確認して公開します。サーバー用の `DIFY_PRACTICE_API_KEY` を設定し、migration・生成テストを終えた環境で `PRACTICE_ENABLED=true` にすると新画面へ切り替わります。

振り返りの拡充版は、会話全体の総評・根拠付きの強みと改善点・5つの観点・各返答の言い換えと理由・次の練習目標を保存します。生成された改善点や言い換えを定型文へ置き換える処理はありません。過去の4項目形式の履歴も閲覧できます。生成モデルはDSL上でGPT-6 Luna（low推論、最大6500トークン）を設定しています。公開中のDifyへの反映はアプリのリリースと合わせて行ってください。

最終回にJevの補助評価を使う場合は、サーバー専用の `TYPESAFE_API_KEY` と `JEV_MODEL`（既定 `jev-latest`）を設定します。未設定・タイムアウト・不正な応答の場合も、会話に基づく文章分析を継続します。観察材料があり段階の迷いが限定された低確信の値は参考値として表示し、材料不足・評価の大きな分散・欠損とは区別します。恋愛の成功率や人格は採点しません。設計・検証・反映状況は [会話分析の仕様](docs/conversation-analysis.md) を参照してください。

最初の返答の生成・保存成功で、3往復は1枠、6往復は2枠を消費します。無料枠は日本時間の月ごとに10枠で、途中の再開・再送や評価待ちの再評価では追加消費しません。人物別・Plusの利用枠は [料金・進行の仕様](docs/routes-and-billing.md) を参照してください。旧履歴は保持します。[初回練習の公開記録](docs/practice-release.md) は3往復のみだった初回公開時点の記録です。

## 旧Dify連携の設定確認

Dify ワークフローに設定する項目は、次のコマンドで確認できます。

```bash
pnpm dify:config
```

Bearer トークンを実値で表示したい場合は、次を実行してください。

```bash
pnpm dify:config -- --show-secrets
```

## GA4 で利用状況を確認する

既存の Firebase Analytics を使い、本番ドメイン（`app.koi-tre.com` / `www.koi-tre.com` / `koi-tre.com`）でのみ送信します。開発・Vercel Preview は集計対象外です。

2026-11-30以降は、初回認証と既存の管理者判定後に計測を開始します。管理画面・運営者のログインと練習はGA4から除外し、管理者と判定したブラウザーはログアウト後も除外します。権限確認失敗時は計測だけを止めます。匿名の別端末で検証する場合は `https://app.koi-tre.com/?analytics=off` を最初に開いてください。除外はブラウザーに保存され、ログアウト後に `?analytics=on` を付けて開くと明示設定を解除できます。保存禁止環境では検証のたびに指定します。過去のPVは補正されません。

独自イベントの画面名は `entry_point`、サーバー送信元は `event_origin` で送り、GA4流入元の `source` と混同しないようにします。紹介URLの `utm_source` は従来どおり維持します。実施・検証・配信先は [2026-11-30の対応記録](docs/pv-growth-round3.md) を参照してください。

| 確認したいこと                           | イベント名            | 指標         |
| ---------------------------------------- | --------------------- | ------------ |
| アクセスした人数                         | `page_view`           | 総ユーザー数 |
| ログイン状態で利用した人数（再訪を含む） | `authenticated_visit` | 総ユーザー数 |
| ログイン操作を完了した人数               | `login`               | 総ユーザー数 |
| 新規登録した人数                         | `sign_up`             | 総ユーザー数 |
| 1 回以上質問した人数                     | `question_submitted`  | 総ユーザー数 |
| 質問回数                                 | `question_submitted`  | イベント数   |
| 3ターンの練習を完了した人数              | `practice_completed`  | 総ユーザー数 |

GA4 のイベントレポートで期間を指定し、各イベントの「総ユーザー数」を比較してください。「イベント数」は同じ人の繰り返し利用も数えます。「探索 → ファネルデータ探索」で `page_view → authenticated_visit → question_submitted` を条件にすると、質問に至るまでの利用状況を比較できます。期間前にログインした再訪者を落とさないよう、`login` と `authenticated_visit` は分けています。

設定済みの [Koi-Tre 利用状況（訪問・ログイン・質問）](https://analytics.google.com/analytics/web/#/analysis/a312696206p439720447/edit/4kk5Vx4fT4KEAZ845_Cqeg) では、初期期間を「今月」とし、対象イベントの総ユーザー数とイベント数を一覧できます。計測開始前や GA4 の反映待ちで行がない場合は、実際の利用ゼロとは見なしません。

User-ID には Firebase UID の SHA-256 値を使い、メール・氏名・質問文・回答・アクセスキーは送信しません。URLのフラグメントと任意の検索パラメーターも除きます。紹介素材で使う固定のUTMの組み合わせだけを許可します。ログアウト時には User-ID を解除します。GA4 は氏名・メールを表示する顧客一覧ではありません。

### 必要な設定

1. Firebase に紐づく既存の Web ストリームを使います。本番で確認したプロパティ ID は `439720447`、ストリーム ID は `8117211599`、計測 ID は `G-WSZMFRPKKP` です。`VITE_MEASUREMENT_ID` をこのストリームと揃えてください。
2. GA4 の「管理 → データストリーム → 対象 Web ストリーム → Measurement Protocol API シークレット」でサーバー送信用シークレットを作成します。値は Vercel の **Production** に `GA4_API_SECRET` として保存します。ブラウザ用の `VITE_` 変数、Git、チャットには書かないでください。
3. 自動ページビューの二重計測を避けるため、対象ストリームの拡張計測で「ブラウザの履歴イベントに基づくページの変更」をオフにします。初回を含むページビューは `src/routes/+layout.svelte` の `afterNavigate` から送信します。
4. `question_submitted` をキーイベントにします。イベントごとに 1 回数え、人数を見る際は「総ユーザー数」を選びます。
5. 環境変数を設定した後で、本番へデプロイします。新しい練習画面ではアクセスキーのコピーは不要です。旧画面を使う場合は、質問計測に計測情報を含む新しいキーが必要です。

### GA4 管理 CLI

Google 公式の `@google-analytics/admin` を使う `scripts/ga-admin.mjs` を用意しています。通常は `.env`、`NODE_ENV=production` を付けた場合は `.env.production` を読みます。

設定するのは `GA4_PROPERTY_ID`（数値）、`VITE_MEASUREMENT_ID`、GA4 編集権限のある認証です。`GOOGLE_APPLICATION_CREDENTIALS` を指定した場合はその認証を使い、それ以外は Firebase Admin の既存サービスアカウントを使います。権限のある Application Default Credentials を使う場合は `GA4_USE_ADC=true` にします。必要に応じて `GA4_QUOTA_PROJECT_ID` を設定してください。認証に使う Google Cloud プロジェクトでは Google Analytics Admin API を有効にする必要があります。Firebase 認証の管理権限と GA4 編集権限は別です。

```bash
pnpm ga:list
pnpm ga:sync:dry
pnpm ga:sync
NODE_ENV=production pnpm ga:list
```

`ga:list` はプロパティ・ストリーム・キーイベント・履歴ページビュー設定と、シークレットの設定有無を確認します。プロパティ ID が未設定の場合は閲覧可能なプロパティを列挙します。`ga:sync:dry` は変更予定だけ表示し、`ga:sync` は不足している `question_submitted` キーイベントを追加し、履歴変更による自動ページビューをオフにします。シークレット値は表示しません。GA4 側のシークレット作成と Vercel への登録は別途必要です。

### 検証と計測の範囲

- ページの初回表示と SPA 遷移で `page_view` が各 1 件だけ送られることを Network の `g/collect` で確認します。
- ボタンによるログインで `login`、ログイン状態の復元で `authenticated_visit`、ログアウト後のイベントで User-ID が解除されることを確認します。
- 新しい練習と旧Dify連携のどちらも、DB保存成功後に `src/lib/server/analytics.ts` から Measurement Protocol で送信します。新しい練習の3回目の保存では `practice_completed` も送信します。保存失敗・利用上限・重複再送は数えません。計測失敗が質問保存を失敗に変えることもありません。
- サーバー送信はブラウザ由来の client ID がある場合のみ行います。広告ブロック等で取得できない場合は送信せず、架空の ID は作りません。質問イベントは人数・回数用で、滞在時間はブラウザ計測を使います。
- `GA4_API_SECRET` 未設定の間は質問イベントを送信できません。HTTP 2xx は受付の確認であり、GA4 の検証エンドポイントとリアルタイム／DebugView も確認してください。設定済み GA4 のイベント名を登録するだけでは送信検証の代わりにはなりません。
- 過去の未計測ログイン・質問は GA4 に復元しません。GA4 の未計測と実際のゼロ件を区別してください。Cookie 削除・複数端末・ブロック・通信失敗により、Neon の保存件数と GA4 は一致しない場合があります。通常レポートへの反映には時間がかかるため、まずリアルタイムで確認します。

詳細は [計測設計・実装計画](docs/ga4-usage-measurement.md) を参照してください。

## 公開ページと集客

登録不要の会話ネタ帳は `/topics`、会話ガイド一覧は `/guides` です。記事は `src/lib/content/guides.ts`、話題カードは `src/lib/content/topics.ts` で管理します。公開メタデータとサイトマップの対象URLは `src/lib/seo.ts` を使います。ログイン・練習・雛形・エラーページは検索対象外です。

本番ビルドのプレビューを起動した状態で `pnpm check:seo` を実行すると、公開ページのSSRメタデータ、サイトマップ、noindex、404を検証できます。別の環境は `pnpm check:seo https://app.koi-tre.com` のように指定します。HTTP取得のみで、GA4イベントや質問は送信しません。調査・施策・効果判定は [検索流入と公開入口の改善](docs/pv-growth.md) を参照してください。

## 紹介素材と30秒のお試し

`/share` にSNS画像3枚・投稿文・QR付きA4案内、`/try` に選択式の3問のお試しがあります。紹介リンクはcampaign `conversation_202611` と固定のsource/medium/contentを使用します。`src/lib/promotion.ts` の許可リストに一致するUTMだけを `page_view` のURLに残し、GA4の「トラフィック獲得」でセッションのキャンペーンと参照元/メディアを確認できます。自由入力や回答本文は送信しません。

イベントは `promotion_download`（素材取得）、`promotion_copy`（紹介文のコピー）、`quick_try_started`・`quick_try_answered`・`quick_try_completed`（お試し）、`quick_try_shared`（共有リンクのコピー）です。選択は固定のquestion_id/option_idだけを送ります。ダウンロードやコピーは、実際の紹介・投稿・新規訪問を意味しません。お試しの回答ごとにPVを増やす処理はありません。計測は本番ドメインだけで動作します。

素材の定義は `src/lib/content/promotion-data.json`、生成は `scripts/build-promotion-assets.py`、成果物は `static/promo/` です。再生成にはmacOSのヒラギノフォント、Pillow、reportlab、Poppler、および埋め込み用のNoto Sans JP Regular TrueTypeを用意し、`python3 scripts/build-promotion-assets.py --pdf-font /path/to/NotoSansJP-Regular.ttf` を実行します。フォントはGoogle Fonts公式配布のものを使用しました。詳細と公開記録は [追加施策の方針・検証](docs/pv-growth-round2.md) に記録します。

## Code Quality

コードのフォーマットや静的解析には ESLint と Prettier を使用しています。
以下のコマンドでチェックを実行できます。

```bash
pnpm lint
```

## Building for Production

本番用ビルドを作成するには、以下のコマンドを実行します。

```bash
pnpm build
```

ビルド後、以下のコマンドでローカルプレビューが可能です。

```bash
pnpm preview
```

## 協業先向け紹介

既存の運営者権限で [紹介元管理](https://app.koi-tre.com/admin/referrals) を開き、管理名・公開名を登録します。下書きで案内文を確認してから「保存して公開」を押し、専用URL・QR（PNG）・紹介文を協業先へ渡します。停止すると新しい紹介受付と紐付けを止め、過去の実績は残ります。この手順で作った紹介元は、本人登録をするまで従来どおり無料体験専用です。

**紹介元の本人登録と特典**を使う場合は、コード更新前に `pnpm db:migrate` で `0013_partner_google_login.sql` まで適用します。`REFERRALS_ENABLED=true` の環境に、サーバー専用のランダム値 `REFERRAL_AUTH_SECRET`（32文字以上、環境ごとに固有）と、確認メール用の `RESEND_API_KEY`・`CONTACT_MAIL_FROM` を設定します。秘密鍵が未設定なら仮発行・本人ログイン・新規特典の受付は無効です。すでに付与した利用権は停止後も期限まで利用できます。

1. 管理者が「紹介元を仮発行する」で管理名を入力します。既存の紹介元には詳細から発行します。**7日間有効な登録用URLは本人にのみ安全な経路で渡します。** 紛失したら詳細で再発行してください。以前のURLとコードは無効になります。
2. 紹介元は公開する表示名を入力し、Googleアカウントかメールアドレスで登録します。メールの場合は10分以内に確認コードを入力します。認証が完了すると紹介ページが公開されます。[紹介元マイページ](https://app.koi-tre.com/partner)で配布用URLをコピーできます。再訪は登録時の方法でログインします。既存のメール登録はそのまま利用できます。同じメールアドレスのGoogleアカウントへの自動連携は行いません。
3. 紹介された新規・既存の無料会員は、Googleログイン後にニックネームを入力して特典を受け取ると、Plusを1か月間無料で使えます。紹介元に表示するのはニックネーム・受取日・特典の状態だけです。運営負担で共通60枠、全紹介を通じて1アカウント1回限りです。自動課金はありません。本人はマイページで期限を確認できます。

詳しい受取条件と停止時の扱いは[紹介元登録とPlus特典の設計](docs/referral-plus.md)を参照してください。

紹介ページ `/r/[code]` は紹介を受けた人向けで、検索対象外です。既存の専用URLとQRから、公開名・案内文、無料体験の流れ、会話例とよくある質問を表示します。紹介コードは紹介元に紐づくため、専用URLは運営者と本人登録済みの紹介元、QRは運営者が取得できます。公開ページには共有ボタンを置きません。URLを転送した場合は元の紹介コードが引き継がれます。SNSのプレビュー用URLには運営確認用の `?analytics=off` を含めません。

有効な紹介記録をCookieで30日保持し、新しく作る会話に固定します。同じ紹介元への再訪で期限は延長しません。体験のログイン後保存でも元の紹介元を保ちます。

集計の正本はアプリDBです。日本時間の直近7日・30日について、紹介ページ表示・紹介記録・体験を開いた件数・1往復体験完了・通常練習開始・通常練習完了を分け、日別表示とCSVを提供します。コピー・QR取得は訪問に含めず、体験保存は通常練習に再計上しません。実人数や同じ利用者群の完了率を表す数値ではありません。

紹介機能は `REFERRALS_ENABLED=true` で有効になります。**先に `0013_partner_google_login.sql` までのmigrationを適用してください**。既存の練習は紹介元なしで維持されます。停止時はこのスイッチをオフにし、通常の体験・練習は継続できます。

本番の運営者・`analytics=off`・Previewは紹介計測から除外します。ローカルの専用 `demo-` Firebaseプロジェクトに限り、`REFERRALS_TEST_MODE=true` と `VITE_REFERRAL_TEST_MODE=true` で架空データを使った検証が可能です。認証確認失敗やCookie拒否・別端末・通信不達は未計測になり、取得失敗を0件とは表示しません。紹介記録が失敗しても会話は保存します。匿名の別端末で行う運営操作やbotを完全に判別できないため、紹介料の精算には利用しないでください。

会話本文・個人別評価は紹介レポートに含めません。90日を過ぎた詳細イベントは、紹介リンクの受付や無料体験の開始時に、件数を区切って紹介元別の日次件数へ集約します。期限切れの紹介トークンも同じ処理で整理します。詳しくは [紹介機能の設計・実装記録](docs/referral-feature-plan.md) を参照してください。

## Deployment

公式の `@sveltejs/adapter-vercel` 5.10.3 を使い、ランタイムを `nodejs24.x` に固定しています。旧 `adapter-auto` が自動導入する Vercel アダプターは Node.js 24 に対応しないため使用しません。

Vercel プロジェクト `koi-tre-auth` はこのリポジトリと Git 連携しています。作業ブランチへの push で Preview を作り、production branch の `main` への push で本番をビルドします。PR の CI と Preview を確認してから main にマージし、Vercel の READY と `app.koi-tre.com` の参照先を確認してください。

手動で本番を切り替える場合は `vercel deploy --prod --skip-domain` でステージし、確認したデプロイを `vercel promote` で昇格します。アプリの秘密情報は Vercel の環境変数で管理し、GitHub Actions にはコピーしません。

## CI/CD

GitHub Actions は Node.js 24・固定した pnpm で lockfile を変更せずにインストールし、lint・型チェック・テスト・Vercel 向けビルド・公開ページの HTTP チェックを行います。DB の保存・認証・月10回の利用枠は PGlite を使った統合テストで検証します。

CI ビルドの Firebase 公開設定はダミー値で、計測と外部 API 接続を行いません。デプロイは Vercel の Git 連携が担当します。Vercel のデプロイ成功と GitHub CI の成功は別々に確認してください。

## Contributing

バグ修正や機能追加の提案は大歓迎です。
プルリクエストを送る前に、まず Issue で議論していただけると助かります。

## License

MIT License

---

Happy Coding!
