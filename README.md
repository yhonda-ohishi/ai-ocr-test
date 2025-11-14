# AI OCR Processor

Google DriveからPDF・画像ファイルを取得し、Google Gemini AIで処理を実行するOCRシステム。Cloudflare Durable Objectsでジョブ管理を行い、PWA Push通知で進捗をリアルタイムに通知します。

## 🎯 主な機能

- ✅ **Google Drive連携**: OAuth 2.0認証でファイル取得・結果保存
- ✅ **Gemini AI処理**: 画像・PDFのOCR処理（複数モデル対応）
- ✅ **ジョブ管理**: Durable Objectsで状態管理
- ✅ **リアルタイム通知**: PWA Push通知で進捗確認
- ✅ **ログ管理**: D1データベースで構造化ログ保存
- ✅ **PWA対応**: オフライン動作、ホーム画面追加可能

## 📋 技術スタック

### バックエンド
- **Cloudflare Workers**: エッジコンピューティング
- **Durable Objects**: ステートフルなジョブ管理
- **D1 Database**: SQLiteベースのログ・トークン保存
- **Hono**: 軽量Webフレームワーク

### AI・ストレージ
- **Google Gemini API**: Vision、PDF処理
- **Google Drive API**: ファイル取得・保存

### フロントエンド
- **PWA**: Progressive Web App
- **Service Worker**: オフライン対応、Push通知
- **Vanilla JavaScript**: フレームワークレス

## 🚀 セットアップ

### 1. 前提条件

- Node.js 18以上
- Cloudflareアカウント
- Google Cloud アカウント
- wrangler CLI

```bash
npm install -g wrangler
```

### 2. プロジェクトのクローン

```bash
git clone <repository-url>
cd ai-ocr-test
npm install
```

### 3. Google Cloud 設定

#### 3.1 Google Cloud Console でプロジェクト作成

1. [Google Cloud Console](https://console.cloud.google.com/) にアクセス
2. 新しいプロジェクトを作成
3. 以下のAPIを有効化:
   - Google Drive API
   - Google People API（ユーザー情報取得用）

#### 3.2 OAuth 2.0 認証情報の作成

1. 「APIとサービス」→「認証情報」
2. 「認証情報を作成」→「OAuth 2.0 クライアントID」
3. アプリケーションの種類: Webアプリケーション
4. 承認済みのリダイレクトURI: `https://your-worker.workers.dev/api/auth/callback`
5. クライアントIDとシークレットを保存

#### 3.3 Gemini API キー取得

1. [Google AI Studio](https://makersuite.google.com/app/apikey) にアクセス
2. APIキーを作成
3. キーを保存

### 4. Cloudflare 設定

#### 4.1 D1 データベース作成

```bash
# D1データベース作成
wrangler d1 create ai-ocr-db

# 出力された database_id をコピーして wrangler.jsonc に設定
```

`wrangler.jsonc` を編集:
```jsonc
{
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "ai-ocr-db",
      "database_id": "ここにdatabase_idを貼り付け"
    }
  ]
}
```

#### 4.2 スキーマ適用

```bash
wrangler d1 execute ai-ocr-db --file=./schema.sql
```

#### 4.3 VAPID キー生成

```bash
# web-push パッケージを使用
npx web-push generate-vapid-keys

# 出力された公開鍵と秘密鍵を保存
```

#### 4.4 環境変数（Secrets）設定

```bash
# Google OAuth
wrangler secret put GOOGLE_CLIENT_ID
wrangler secret put GOOGLE_CLIENT_SECRET

# Gemini API
wrangler secret put GOOGLE_GEMINI_API_KEY

# VAPID (Push通知)
wrangler secret put VAPID_PUBLIC_KEY
wrangler secret put VAPID_PRIVATE_KEY
```

### 5. アイコン画像の準備

`public/` ディレクトリに以下のアイコン画像を配置:

- `icon-72x72.png`
- `icon-96x96.png`
- `icon-128x128.png`
- `icon-144x144.png`
- `icon-152x152.png`
- `icon-192x192.png`
- `icon-384x384.png`
- `icon-512x512.png`
- `badge-72x72.png`

詳細は [public/README.md](public/README.md) を参照してください。

### 6. 型定義の生成

```bash
npm run cf-typegen
```

## 🏃 開発環境での実行

```bash
# 開発サーバー起動
npm run dev

# または
wrangler dev
```

ブラウザで `http://localhost:8787` にアクセス

## 📦 デプロイ

### 本番環境へのデプロイ

```bash
npm run deploy

# または
wrangler deploy
```

### デプロイ後の設定

1. デプロイされたWorkerのURLを確認
2. Google Cloud Consoleで、OAuth認証情報のリダイレクトURIを更新:
   - `https://your-worker.workers.dev/api/auth/callback`

## 📚 API エンドポイント

### 認証
- `GET /api/auth/google` - OAuth開始
- `GET /api/auth/callback` - OAuthコールバック
- `POST /api/auth/refresh` - トークンリフレッシュ
- `POST /api/auth/logout` - ログアウト
- `GET /api/auth/me` - ユーザー情報取得

### ジョブ管理
- `POST /api/jobs` - ジョブ作成
- `GET /api/jobs/:jobId` - ジョブ取得
- `GET /api/jobs` - ジョブ一覧
- `PATCH /api/jobs/:jobId/status` - ステータス更新
- `PATCH /api/jobs/:jobId/progress` - 進捗更新
- `POST /api/jobs/:jobId/results` - 結果追加

### 処理実行
- `POST /api/process/start/:jobId` - ジョブ処理開始

### Google Drive
- `GET /api/drive/files?folderId=xxx` - ファイル一覧
- `GET /api/drive/files/:fileId` - ファイルメタデータ
- `POST /api/drive/folders` - フォルダ作成
- `POST /api/drive/folders/timestamped` - タイムスタンプ付きフォルダ作成

### Gemini
- `GET /api/gemini/models` - 利用可能なモデル一覧

### Push通知
- `POST /api/push/subscribe` - サブスクリプション登録
- `POST /api/push/unsubscribe` - サブスクリプション解除
- `GET /api/push/subscriptions` - サブスクリプション取得
- `GET /api/push/vapid-public-key` - VAPID公開鍵取得
- `POST /api/push/test` - テスト通知送信

### ログ
- `GET /api/logs` - ログ取得

### ヘルスチェック
- `GET /` - アプリ情報
- `GET /api/health` - ヘルスチェック

## 🎮 使い方

### 1. ログイン
1. アプリにアクセス
2. 「Googleでログイン」をクリック
3. Google アカウントで認証
4. Drive へのアクセス許可

### 2. ジョブ作成
1. 「新規作成」タブに移動
2. Geminiモデルを選択（デフォルトは gemini-2.0-flash-exp）
3. Google DriveのフォルダIDを入力（結果保存先）
4. 処理したいファイルのIDを入力（カンマ区切り）
5. 「ジョブを作成」をクリック

### 3. 進捗確認
- ジョブ一覧で進捗バーを確認
- Push通知で処理状況を受信
- ログタブで詳細なログを確認

### 4. 結果確認
- 処理完了後、指定したGoogle Driveフォルダ内に結果が保存される
- フォルダ構造: `YYYY-MM-DD_HH-mm-ss/ファイル名_ocr.txt`

## 🔧 開発

### プロジェクト構造

```
ai-ocr-test/
├── src/
│   ├── api/              # APIエンドポイント
│   │   ├── auth.ts       # Google OAuth
│   │   ├── jobs.ts       # ジョブ管理
│   │   ├── gemini.ts     # Geminiモデル情報
│   │   ├── drive.ts      # Google Drive操作
│   │   ├── process.ts    # 処理実行
│   │   └── push.ts       # Push通知
│   ├── services/         # ビジネスロジック
│   │   ├── gemini.ts     # Gemini API
│   │   ├── drive.ts      # Drive API
│   │   ├── processor.ts  # ジョブ処理
│   │   └── push.ts       # Push通知サービス
│   ├── durable-objects/  # Durable Objects
│   │   └── JobManager.ts # ジョブ管理
│   ├── utils/            # ユーティリティ
│   │   └── logger.ts     # ロガー
│   └── index.ts          # エントリーポイント
├── public/               # 静的ファイル
│   ├── index.html        # PWAフロントエンド
│   ├── app.js            # フロントエンドロジック
│   ├── sw.js             # Service Worker
│   └── manifest.json     # PWA Manifest
├── schema.sql            # D1スキーマ
├── wrangler.jsonc        # Wrangler設定
└── package.json
```

### スクリプト

```bash
# 開発サーバー
npm run dev

# デプロイ
npm run deploy

# 型定義生成
npm run cf-typegen

# D1データベース操作
npm run d1:create    # DB作成
npm run d1:migrate   # スキーマ適用
npm run d1:query     # クエリ実行
```

## 🐛 トラブルシューティング

### D1データベースに接続できない
- `wrangler.jsonc` の `database_id` が正しいか確認
- `wrangler d1 list` でデータベース一覧を確認

### OAuth認証が失敗する
- リダイレクトURIが正しく設定されているか確認
- Google Cloud Console でAPIが有効化されているか確認
- Secrets が正しく設定されているか確認: `wrangler secret list`

### Push通知が届かない
- VAPID キーが正しく設定されているか確認
- ブラウザで通知許可がされているか確認
- Service Worker が正しく登録されているか確認

### Gemini API エラー
- APIキーが有効か確認
- 使用しているモデルが利用可能か確認: `GET /api/gemini/models`

## 📝 ライセンス

MIT

## 🤝 コントリビューション

プルリクエストを歓迎します！

## 📞 サポート

問題が発生した場合は、Issueを作成してください。
