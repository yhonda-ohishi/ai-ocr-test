// Job Processor Service
// Orchestrates Drive download, Gemini processing, and Drive upload

import { DriveService } from './drive';
import { GeminiService } from './gemini';
import { Logger } from '../utils/logger';

export interface ProcessorConfig {
  env: Env;
  userId: string;
  jobId: string;
  accessToken: string;
  geminiApiKey: string;
}

export interface FileToProcess {
  driveFileId: string;
  name: string;
  mimeType: string;
  size: number;
  model?: string;
}

export interface ProcessingResult {
  fileId: string;
  fileName: string;
  status: 'success' | 'error';
  extractedText?: string;
  outputFileId?: string;
  rawResponseFileId?: string;
  error?: string;
  processingTime: number;
  tokens?: {
    input: number;
    output: number;
    total: number;
  };
}

export class JobProcessor {
  private driveService: DriveService;
  private geminiService: GeminiService;
  private logger: Logger;
  private config: ProcessorConfig;

  constructor(config: ProcessorConfig) {
    this.config = config;
    this.driveService = new DriveService(config.accessToken);
    this.geminiService = new GeminiService(config.geminiApiKey);
    this.logger = new Logger(config.env.DB, config.userId, config.jobId);
  }

  /**
   * Process a single file
   */
  async processFile(
    file: FileToProcess,
    outputFolderId: string,
    defaultModel?: string,
    config?: any
  ): Promise<ProcessingResult> {
    const startTime = Date.now();

    try {
      await this.logger.info(`Processing file: ${file.name}`, {
        fileId: file.driveFileId,
        mimeType: file.mimeType,
      });

      // Download file from Drive
      const fileContent = await this.driveService.downloadFile(file.driveFileId);

      // Process with Gemini
      const model = file.model || defaultModel || 'gemini-2.0-flash-exp';
      let geminiResponse;

      if (file.mimeType === 'application/pdf') {
        geminiResponse = await this.geminiService.processPDF(fileContent, model, config);
      } else {
        geminiResponse = await this.geminiService.processImage(fileContent, file.mimeType, model, config);
      }

      // Upload result to Drive (both text and raw response)
      const uploadResult = await this.driveService.uploadOCRResult(
        file.name,
        geminiResponse.text,
        geminiResponse.rawResponse,
        outputFolderId
      );

      const processingTime = Date.now() - startTime;

      await this.logger.info(`File processed successfully: ${file.name}`, {
        outputFileId: uploadResult.text.id,
        rawResponseFileId: uploadResult.raw.id,
        processingTime,
        textLength: geminiResponse.text.length,
        tokens: geminiResponse.usage,
      });

      return {
        fileId: file.driveFileId,
        fileName: file.name,
        status: 'success',
        extractedText: geminiResponse.text,
        outputFileId: uploadResult.text.id,
        rawResponseFileId: uploadResult.raw.id,
        processingTime,
        tokens: {
          input: geminiResponse.usage.promptTokenCount,
          output: geminiResponse.usage.candidatesTokenCount,
          total: geminiResponse.usage.totalTokenCount,
        },
      };
    } catch (error) {
      const processingTime = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      await this.logger.error(`Failed to process file: ${file.name}`, {
        error: errorMessage,
        processingTime,
      });

      return {
        fileId: file.driveFileId,
        fileName: file.name,
        status: 'error',
        error: errorMessage,
        processingTime,
      };
    }
  }

  /**
   * Process all files in a job
   */
  async processJob(
    files: FileToProcess[],
    parentFolderId: string,
    defaultModel?: string,
    config?: any,
    onProgress?: (processed: number, current: string) => Promise<void>,
    onFileComplete?: (result: ProcessingResult) => Promise<void>
  ): Promise<ProcessingResult[]> {
    try {
      await this.logger.info('Job processing started', {
        filesCount: files.length,
        model: defaultModel,
        config: config || {},
      });

      // Create timestamped output folder
      const outputFolderId = await this.driveService.createTimestampedFolder(parentFolderId);
      await this.logger.info('Output folder created', { outputFolderId });

      const results: ProcessingResult[] = [];

      // Process files sequentially
      for (let i = 0; i < files.length; i++) {
        const file = files[i];

        // Update progress
        if (onProgress) {
          await onProgress(i, file.name);
        }

        // Process file
        const result = await this.processFile(file, outputFolderId, defaultModel, config);
        results.push(result);

        // Notify file completion for statistics update
        if (onFileComplete) {
          await onFileComplete(result);
        }

        // Small delay between files to avoid rate limiting
        if (i < files.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }

      // Final progress update
      if (onProgress) {
        await onProgress(files.length, '');
      }

      const successCount = results.filter((r) => r.status === 'success').length;
      const errorCount = results.filter((r) => r.status === 'error').length;

      await this.logger.info('Job processing completed', {
        total: files.length,
        success: successCount,
        errors: errorCount,
        outputFolderId,
      });

      return results;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      await this.logger.error('Job processing failed', { error: errorMessage });
      throw error;
    }
  }

  /**
   * Fetch file metadata from Drive
   */
  async fetchFileMetadata(fileIds: string[]): Promise<FileToProcess[]> {
    const files: FileToProcess[] = [];

    for (const fileId of fileIds) {
      try {
        const metadata = await this.driveService.getFileMetadata(fileId);
        files.push({
          driveFileId: metadata.id,
          name: metadata.name,
          mimeType: metadata.mimeType,
          size: metadata.size,
        });
      } catch (error) {
        await this.logger.warn(`Failed to fetch metadata for file ${fileId}`, {
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    return files;
  }
}
