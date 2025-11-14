# AI OCR Processor - Claude Code Instructions

## Project Configuration

このプロジェクトでは **wrangler.jsonc** を使用しています。

- **wrangler.toml は使用しません**
- すべてのWrangler設定は `wrangler.jsonc` に記述してください
- JSON形式（コメント付き）で設定を管理します

## File Patterns

### Configuration Files
- `wrangler.jsonc` - Cloudflare Workers設定（JSONC形式）
- `package.json` - npm設定
- `tsconfig.json` - TypeScript設定

### Source Code Structure
```
src/
├── index.ts           # メインエントリーポイント
├── types.ts           # 型定義
├── durable-objects/
│   └── JobManager.ts  # Durable Object実装
├── utils/
│   └── logger.ts      # D1ロガー
├── api/
│   ├── jobs.ts        # ジョブ管理API
│   ├── logs.ts        # ログAPI
│   ├── auth.ts        # 認証API
│   └── drive.ts       # Google Drive API
└── services/
    ├── gemini.ts      # Gemini API統合
    └── drive.ts       # Google Drive統合
```

## Development Guidelines

### Always Use wrangler.jsonc
- ❌ `wrangler.toml`を作成しない
- ✅ `wrangler.jsonc`を使用する
- ✅ JSONフォーマットで設定を記述

### Type Generation
- **必ず `wrangler types` を実行して型定義を生成**
- 生成されたファイル: `worker-configuration.d.ts`
- `wrangler.jsonc` の変更後は必ず実行
- スクリプト: `npm run cf-typegen`

### Database (D1)
- ログはD1データベースに保存
- スキーマは`schema.sql`で管理

### Code Style
- TypeScript strict mode
- Hono framework使用
- async/await推奨
