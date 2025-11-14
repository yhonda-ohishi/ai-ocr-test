import { DurableObject } from 'cloudflare:workers';

type JobStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';

interface JobConfig {
  prompt?: string;
  temperature?: number;
  maxOutputTokens?: number;
  topP?: number;
  topK?: number;
}

interface JobStatistics {
  totalTokens: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalDuration: number; // milliseconds
  averageTimePerFile: number; // milliseconds
}

interface Job {
  id: string;
  userId: string;
  status: JobStatus;
  files: any[];
  model?: string;
  config?: JobConfig;
  progress: {
    total: number;
    processed: number;
    current?: string;
  };
  results: any[];
  statistics: JobStatistics;
  createdAt: Date;
  updatedAt: Date;
  error?: string;
}

export class JobManager extends DurableObject<Env> {
  private jobs: Map<string, Job> = new Map();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.blockConcurrencyWhile(async () => {
      const stored = await this.ctx.storage.get<Map<string, Job>>('jobs');
      if (stored) {
        this.jobs = stored;
      }
    });
  }

  async createJob(userId: string, files: any[], model?: string, config?: JobConfig): Promise<string> {
    const jobId = crypto.randomUUID();
    const job: Job = {
      id: jobId,
      userId,
      status: 'pending',
      files,
      model,
      config,
      progress: {
        total: files.length,
        processed: 0,
      },
      results: [],
      statistics: {
        totalTokens: 0,
        totalInputTokens: 0,
        totalOutputTokens: 0,
        totalDuration: 0,
        averageTimePerFile: 0,
      },
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.jobs.set(jobId, job);
    await this.ctx.storage.put('jobs', this.jobs);

    return jobId;
  }

  async updateStatistics(jobId: string, tokens: { input: number; output: number; total: number }, duration: number): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    job.statistics.totalInputTokens += tokens.input;
    job.statistics.totalOutputTokens += tokens.output;
    job.statistics.totalTokens += tokens.total;
    job.statistics.totalDuration += duration;
    job.statistics.averageTimePerFile = job.statistics.totalDuration / Math.max(job.progress.processed, 1);
    job.updatedAt = new Date();

    this.jobs.set(jobId, job);
    await this.ctx.storage.put('jobs', this.jobs);
  }

  async getJob(jobId: string): Promise<Job | null> {
    return this.jobs.get(jobId) || null;
  }

  async updateJobStatus(jobId: string, status: JobStatus, error?: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    job.status = status;
    job.updatedAt = new Date();
    if (error) {
      job.error = error;
    }

    this.jobs.set(jobId, job);
    await this.ctx.storage.put('jobs', this.jobs);
  }

  async updateProgress(jobId: string, processed: number, current?: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    job.progress.processed = processed;
    job.progress.current = current;
    job.updatedAt = new Date();

    this.jobs.set(jobId, job);
    await this.ctx.storage.put('jobs', this.jobs);
  }

  async addResult(jobId: string, result: any): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    job.results.push(result);
    job.updatedAt = new Date();

    this.jobs.set(jobId, job);
    await this.ctx.storage.put('jobs', this.jobs);
  }

  async cancelJob(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
      throw new Error(`Cannot cancel job with status: ${job.status}`);
    }

    job.status = 'cancelled';
    job.updatedAt = new Date();

    this.jobs.set(jobId, job);
    await this.ctx.storage.put('jobs', this.jobs);
  }

  async listJobs(userId: string): Promise<Job[]> {
    return Array.from(this.jobs.values())
      .filter((job) => job.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
}
