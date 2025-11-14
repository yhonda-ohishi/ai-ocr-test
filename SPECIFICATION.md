# AI OCR Processing System - 仕様書

## 概要
Google DriveからPDF・画像ファイルを取得し、Google Geminiで処理を実行。Cloudflare Durable Objectsでジョブ管理を行い、PWA Push通知で進捗をリアルタイムに通知するシステム。

## システムアーキテクチャ

### 技術スタック
- **バックエンド**: Cloudflare Workers + Durable Objects
- **AI処理**: Google Gemini API (Vision, PDF処理)
- **ストレージ**: Google Drive (OAuth 2.0認証)
- **通知**: PWA Push Notifications (Web Push API)
- **フロントエンド**: PWA (Progressive Web App)

### 主要コンポーネント

```
┌─────────────────┐
│   PWA Client    │
│  (Frontend)     │
└────────┬────────┘
         │
         ↓ HTTPS
┌─────────────────┐
│ Cloudflare      │
│ Workers API     │
└────────┬────────┘
         │
         ├─→ ┌──────────────────┐
         │   │ Durable Object   │
         │   │ (Job Manager)    │
         │   └──────────────────┘
         │
         ├─→ ┌──────────────────┐
         │   │ Google Drive API │
         │   │ (OAuth)          │
         │   └──────────────────┘
         │
         └─→ ┌──────────────────┐
             │ Google Gemini    │
             │ API              │
             └──────────────────┘
```

## 機能仕様

### 1. Google Drive連携

#### 1.1 OAuth 2.0認証
- **スコープ**:
  - `https://www.googleapis.com/auth/drive.file` (作成したファイルの管理)
  - `https://www.googleapis.com/auth/drive.readonly` (読み取り)
- **認証フロー**: Authorization Code Flow
- **トークン管理**: Durable Objectsで暗号化保存

#### 1.2 ファイル取得
- 対応フォーマット:
  - 画像: JPEG, PNG, GIF, WebP
  - PDF: 全バージョン対応
- バッチ処理対応（複数ファイル同時処理）

#### 1.3 結果出力
- 出力先構造:
  ```
  選択したフォルダ/
  └── ocr-results/
      └── YYYY-MM-DD_HH-mm-ss/
          ├── file1_result.json
          ├── file1_result.txt
          ├── file2_result.json
          └── file2_result.txt
  ```

### 2. Durable Objects設計

#### 2.1 JobManager Durable Object
```typescript
interface Job {
  id: string;
  userId: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  files: FileInfo[];
  model?: string; // 使用するGeminiモデル名（オプション）
  progress: {
    total: number;
    processed: number;
    current?: string;
  };
  results: ProcessingResult[];
  createdAt: Date;
  updatedAt: Date;
  error?: string;
}

interface FileInfo {
  driveFileId: string;
  name: string;
  mimeType: string;
  size: number;
  model?: string; // ファイル個別のモデル指定（オプション）
}

interface ProcessingResult {
  fileId: string;
  fileName: string;
  text: string;
  model: string; // 使用したモデル名
  confidence?: number;
  metadata: any;
  processingTime: number;
}
```

#### 2.2 主要メソッド
- `createJob(files: FileInfo[])`: 新規ジョブ作成
- `processJob(jobId: string)`: ジョブ処理実行
- `getJobStatus(jobId: string)`: 進捗確認
- `cancelJob(jobId: string)`: ジョブキャンセル
- `getJobHistory(userId: string)`: ユーザーのジョブ履歴

### 3. Google Gemini処理

#### 3.1 使用モデル
- **モデル取得**: Gemini API `GET https://generativelanguage.googleapis.com/v1beta/models` から利用可能なモデルリストを動的取得
- **デフォルト設定**: `gemini-2.5-pro` (画像・PDF両対応、最新の高精度モデル)
- **ユーザー選択**: フロントエンドでモデルリストを表示し、ジョブ作成時に選択可能
  - ファイル全体に対して1つのモデル指定
  - または個別ファイルごとに異なるモデル指定も可能

#### 3.2 処理フロー
1. Google DriveからファイルダウンロードまたはストリーミングURL取得
2. Gemini APIにファイルをアップロードまたは直接URLで処理
3. プロンプト:
   ```
   このドキュメントのテキストを抽出してください。
   - 可能な限り元のレイアウト・構造を保持
   - 表やリストも正確に再現
   - 日本語・英語の混在文書に対応
   ```
4. レスポンスをJSON + プレーンテキストで保存

#### 3.3 レート制限対策
- リクエストキューイング
- リトライ機構（指数バックオフ）
- 並列処理制限（最大3ファイル同時処理）

### 4. PWA Push通知

#### 4.1 通知タイミング
- ジョブ開始時: "処理を開始しました"
- 各ファイル完了時: "1/5 ファイルの処理が完了"
- 全体完了時: "すべての処理が完了しました"
- エラー発生時: "エラーが発生しました: [詳細]"

#### 4.2 Push通知実装
- **プロトコル**: Web Push (VAPID)
- **サブスクリプション管理**: Durable Objectsで永続化
- **通知ペイロード**:
  ```typescript
  interface PushPayload {
    title: string;
    body: string;
    icon: string;
    badge: string;
    data: {
      jobId: string;
      url: string;
      action: 'job_start' | 'progress' | 'complete' | 'error';
    };
  }
  ```

#### 4.3 Service Worker
- バックグラウンド同期
- オフライン対応
- 通知クリック時のアクション処理

### 5. API設計

#### 5.1 認証エンドポイント
```
POST /api/auth/google
  → Google OAuth開始

GET /api/auth/callback
  → OAuth コールバック処理

POST /api/auth/refresh
  → トークンリフレッシュ
```

#### 5.2 ジョブ管理エンドポイント
```
POST /api/jobs
  Body: { driveFileIds: string[], folderId: string }
  Response: { jobId: string }

GET /api/jobs/:jobId
  Response: Job (進捗情報含む)

GET /api/jobs
  Query: ?userId=xxx&limit=10&offset=0
  Response: { jobs: Job[], total: number }

DELETE /api/jobs/:jobId
  → ジョブキャンセル
```

#### 5.3 Push通知エンドポイント
```
POST /api/push/subscribe
  Body: { subscription: PushSubscription }
  Response: { success: boolean }

POST /api/push/unsubscribe
  Body: { endpoint: string }
  Response: { success: boolean }
```

#### 5.4 Google Driveエンドポイント
```
GET /api/drive/folders/:folderId/files
  Response: { files: FileInfo[] }

GET /api/drive/picker
  Response: { pickerApiKey: string }
```

#### 5.5 ログ管理エンドポイント
```
GET /api/logs
  Query: ?userId=xxx&jobId=xxx&level=info|warn|error&limit=100&offset=0
  Response: { logs: Log[], total: number }

GET /api/logs/:logId
  Response: Log

POST /api/logs (内部使用)
  Body: { level, message, jobId, metadata }
  Response: { logId: string }
```

### 6. セキュリティ

#### 6.1 認証・認可
- JWTトークンによるセッション管理
- Cloudflare Workers KVでトークン保存
- CSRF対策（SameSite Cookie）

#### 6.2 データ保護
- Google OAuth トークンの暗号化保存
- 環境変数での機密情報管理
- HTTPS必須

#### 6.3 レート制限
- ユーザーごとのAPI呼び出し制限
- Durable Objectsのアラーム機能で実装

### 7. フロントエンド仕様

#### 7.1 PWA要件
- **Manifest**: app名、アイコン、テーマカラー
- **Service Worker**: キャッシュ戦略、Push通知
- **オフライン対応**: 基本UI表示

#### 7.2 主要画面
1. **ログイン画面**: Google OAuth
2. **ファイル選択画面**: Google Drive Picker統合、モデル選択
3. **ジョブ一覧画面**: 現在・過去のジョブ表示
4. **ジョブ詳細画面**: リアルタイム進捗、結果ダウンロード、ログ表示
5. **ログ画面**: フィルタ機能付きログ一覧（ユーザー/ジョブ/レベル別）
6. **設定画面**: 通知設定、Gemini APIキー管理、アカウント管理

#### 7.3 リアルタイム更新
- **WebSocket** または **Server-Sent Events (SSE)** でジョブ進捗を配信
- フォールバック: ポーリング（5秒間隔）

### 8. デプロイ構成

#### 8.1 Cloudflare設定
```toml
# wrangler.toml
name = "ai-ocr-processor"
main = "src/index.ts"
compatibility_date = "2024-01-01"

[durable_objects]
bindings = [
  { name = "JOB_MANAGER", class_name = "JobManager" }
]

[[migrations]]
tag = "v1"
new_classes = ["JobManager"]

[vars]
ENVIRONMENT = "production"

[[d1_databases]]
binding = "DB"
database_name = "ai-ocr-db"
database_id = "zzz"
```

#### 8.2 環境変数（Secrets）
```
GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET
GOOGLE_GEMINI_API_KEY
VAPID_PUBLIC_KEY
VAPID_PRIVATE_KEY
JWT_SECRET
```

#### 8.3 D1データベーススキーマ
```sql
-- ログテーブル
CREATE TABLE logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  job_id TEXT,
  level TEXT NOT NULL CHECK(level IN ('info', 'warn', 'error', 'debug')),
  message TEXT NOT NULL,
  metadata TEXT, -- JSON文字列
  created_at INTEGER NOT NULL, -- Unix timestamp
  INDEX idx_user_id (user_id),
  INDEX idx_job_id (job_id),
  INDEX idx_level (level),
  INDEX idx_created_at (created_at)
);

-- ジョブ履歴テーブル（オプション: Durable Objectsと併用）
CREATE TABLE job_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL,
  files_count INTEGER NOT NULL,
  model TEXT,
  created_at INTEGER NOT NULL,
  completed_at INTEGER,
  INDEX idx_user_id (user_id),
  INDEX idx_created_at (created_at)
);
```

### 9. ログシステム

#### 9.1 ログレベル
- **debug**: 開発時のデバッグ情報
- **info**: 通常の処理情報（ジョブ開始、ファイル処理完了等）
- **warn**: 警告（リトライ発生、部分的な失敗等）
- **error**: エラー（API失敗、処理中断等）

#### 9.2 ログ記録対象
- ジョブの開始・完了・失敗
- 各ファイルの処理開始・完了
- API呼び出し（Google Drive, Gemini）
- エラーとスタックトレース
- パフォーマンスメトリクス（処理時間等）

#### 9.3 ログ保存
- **D1データベース**: 構造化ログとして永続保存
- **保持期間**: 30日間（古いログは自動削除）
- **検索**: ユーザーID、ジョブID、レベル、日時で絞り込み

#### 9.4 ログインターフェース
```typescript
interface Log {
  id: string;
  userId: string;
  jobId?: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  message: string;
  metadata?: {
    fileId?: string;
    fileName?: string;
    model?: string;
    duration?: number;
    error?: {
      name: string;
      message: string;
      stack?: string;
    };
    [key: string]: any;
  };
  createdAt: Date;
}
```

### 10. エラーハンドリング

#### 10.1 エラー種別
- **認証エラー**: トークン期限切れ → 自動リフレッシュ → D1ログ記録
- **API制限エラー**: レート制限 → キューイング＋リトライ → D1ログ記録
- **ネットワークエラー**: 一時的障害 → 指数バックオフ → D1ログ記録
- **処理エラー**: Gemini API失敗 → ユーザー通知＋D1ログ記録

#### 10.2 ログ記録フロー
1. エラー発生時、即座にD1にログ挿入
2. 重要エラー（level: error）はPush通知も送信
3. フロントエンドでジョブ詳細画面からログ閲覧可能

### 11. パフォーマンス最適化

- **並列処理**: 最大3ファイル同時処理
- **ストリーミング**: 大容量ファイルのストリーミング処理
- **キャッシング**: Drive APIレスポンスの短期キャッシュ
- **CDN**: 静的アセットのCloudflare CDN配信

### 12. 今後の拡張性

- **複数クラウドストレージ対応**: Dropbox, OneDrive
- **他AI モデル対応**: Claude, GPT-4 Vision
- **バッチスケジューリング**: 定期実行機能
- **チーム機能**: 複数ユーザーでの共同利用
- **高度な後処理**: 翻訳、要約、分類
- **Gemini API Key管理**: ユーザー独自のAPIキーを設定可能（Secretsで安全に管理）

---

## 開発フェーズ

### Phase 1: 基盤構築（Week 1-2）
- ✅ Cloudflare Workers + Durable Objects セットアップ
- ✅ D1データベース作成とスキーマ適用
- ✅ ログシステム実装（D1への挿入・取得）
- ✅ JobManager Durable Object 基本実装
- ✅ Hono フレームワーク統合
- ✅ Google OAuth 実装
- ✅ 基本的なAPI設計

### Phase 2: コア機能実装（Week 3-4）
- ✅ Google Drive連携
- ✅ Gemini API統合（モデルリスト取得含む）
- ✅ ジョブ管理システム（完全版）
- ✅ ジョブAPI実装（作成、取得、進捗更新）
- ✅ ジョブ処理実行（Drive→Gemini→Drive）

### Phase 3: PWA実装（Week 5-6）
- ✅ フロントエンド構築
- ✅ Push通知実装（バックエンド＋フロントエンド）
- ✅ Service Worker実装
- ✅ PWA Manifest
- ✅ ログ表示画面
- ✅ リアルタイム更新（ポーリング）

### Phase 4: テスト・最適化（Week 7-8）
- ✅ 環境変数バリデーション
- ✅ ヘルスチェックエンドポイント（詳細版）
- ✅ ログの保持期間管理（自動削除・Cron Trigger）
- ✅ デプロイメントドキュメント（README.md）
- ✅ 開発用スクリプト整備
- ✅ .dev.vars 環境変数設定
- ✅ 統合テスト（Vitest）
- ✅ レート制限（100 req/min）
- ✅ セキュリティヘッダー（CSP, CORS, XSS対策）
- ✅ エラーハンドリング＆リトライロジック
- ✅ .gitignore（機密情報保護）

---

## まとめ

このシステムは、CloudflareのエッジコンピューティングとGoogle Geminiの強力なAI処理を組み合わせ、ユーザーにシームレスなOCR体験を提供します。Durable Objectsによる状態管理とPWA Push通知により、大量のファイル処理でもユーザーは進捗をリアルタイムで把握できます。
