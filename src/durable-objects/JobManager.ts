import { DurableObject } from 'cloudflare:workers';

type JobStatus = 'pending' | 'processing' | 'completed' | 'failed';

interface Job {
  id: string;
  userId: string;
  status: JobStatus;
  files: any[];
  model?: string;
  progress: {
    total: number;
    processed: number;
    current?: string;
  };
  results: any[];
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

  async createJob(userId: string, files: any[], model?: string): Promise<string> {
    const jobId = crypto.randomUUID();
    const job: Job = {
      id: jobId,
      userId,
      status: 'pending',
      files,
      model,
      progress: {
        total: files.length,
        processed: 0,
      },
      results: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.jobs.set(jobId, job);
    await this.ctx.storage.put('jobs', this.jobs);

    return jobId;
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

  async listJobs(userId: string): Promise<Job[]> {
    return Array.from(this.jobs.values())
      .filter((job) => job.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
}
