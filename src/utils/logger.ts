// D1 Logger Utility

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogMetadata {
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
}

export class Logger {
  constructor(
    private db: D1Database,
    private userId: string,
    private jobId?: string
  ) {}

  private async insertLog(
    level: LogLevel,
    message: string,
    metadata?: LogMetadata
  ): Promise<void> {
    const id = crypto.randomUUID();
    const createdAt = Math.floor(Date.now() / 1000);
    const metadataJson = metadata ? JSON.stringify(metadata) : null;

    try {
      await this.db
        .prepare(
          'INSERT INTO logs (id, user_id, job_id, level, message, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .bind(id, this.userId, this.jobId || null, level, message, metadataJson, createdAt)
        .run();
    } catch (error) {
      console.error('Failed to insert log:', error);
    }
  }

  debug(message: string, metadata?: LogMetadata): Promise<void> {
    return this.insertLog('debug', message, metadata);
  }

  info(message: string, metadata?: LogMetadata): Promise<void> {
    return this.insertLog('info', message, metadata);
  }

  warn(message: string, metadata?: LogMetadata): Promise<void> {
    return this.insertLog('warn', message, metadata);
  }

  error(message: string, error?: Error, metadata?: LogMetadata): Promise<void> {
    const enhancedMetadata: LogMetadata = {
      ...metadata,
      error: error
        ? {
            name: error.name,
            message: error.message,
            stack: error.stack,
          }
        : undefined,
    };
    return this.insertLog('error', message, enhancedMetadata);
  }

  static async getLogs(
    db: D1Database,
    filters: {
      userId?: string;
      jobId?: string;
      level?: LogLevel;
      limit?: number;
      offset?: number;
    }
  ): Promise<{ logs: any[]; total: number }> {
    const { userId, jobId, level, limit = 100, offset = 0 } = filters;

    let query = 'SELECT * FROM logs WHERE 1=1';
    const params: any[] = [];

    if (userId) {
      query += ' AND user_id = ?';
      params.push(userId);
    }

    if (jobId) {
      query += ' AND job_id = ?';
      params.push(jobId);
    }

    if (level) {
      query += ' AND level = ?';
      params.push(level);
    }

    // Count query
    const countQuery = query.replace('SELECT *', 'SELECT COUNT(*) as count');
    const countResult = await db.prepare(countQuery).bind(...params).first<{ count: number }>();
    const total = countResult?.count || 0;

    // Data query with pagination
    query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    const result = await db.prepare(query).bind(...params).all();

    const logs = result.results.map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      jobId: row.job_id,
      level: row.level,
      message: row.message,
      metadata: row.metadata ? JSON.parse(row.metadata) : null,
      createdAt: new Date(row.created_at * 1000),
    }));

    return { logs, total };
  }

  static async deleteOldLogs(db: D1Database, daysToKeep: number = 30): Promise<number> {
    const cutoffTime = Math.floor(Date.now() / 1000) - daysToKeep * 24 * 60 * 60;

    const result = await db
      .prepare('DELETE FROM logs WHERE created_at < ?')
      .bind(cutoffTime)
      .run();

    return result.meta.changes || 0;
  }
}
