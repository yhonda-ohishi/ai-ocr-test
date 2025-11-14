// Google Drive API Service

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdTime: string;
  modifiedTime: string;
}

export interface DriveUploadResult {
  id: string;
  name: string;
  webViewLink: string;
}

export class DriveService {
  constructor(private accessToken: string) {}

  /**
   * List files in a folder
   */
  async listFiles(folderId: string): Promise<DriveFile[]> {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and trashed=false`,
      fields: 'files(id,name,mimeType,size,createdTime,modifiedTime)',
      orderBy: 'name',
    });

    const response = await fetch(`${DRIVE_API_BASE}/files?${params}`, {
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to list files: ${response.statusText}`);
    }

    const data = await response.json();
    return data.files || [];
  }

  /**
   * Get file metadata
   */
  async getFileMetadata(fileId: string): Promise<DriveFile> {
    const params = new URLSearchParams({
      fields: 'id,name,mimeType,size,createdTime,modifiedTime',
    });

    const response = await fetch(`${DRIVE_API_BASE}/files/${fileId}?${params}`, {
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to get file metadata: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Download file content
   */
  async downloadFile(fileId: string): Promise<ArrayBuffer> {
    const response = await fetch(`${DRIVE_API_BASE}/files/${fileId}?alt=media`, {
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to download file: ${response.statusText}`);
    }

    return response.arrayBuffer();
  }

  /**
   * Create a folder
   */
  async createFolder(name: string, parentId: string): Promise<string> {
    const response = await fetch(`${DRIVE_API_BASE}/files`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [parentId],
      }),
    });

    if (!response.ok) {
      throw new Error(`Failed to create folder: ${response.statusText}`);
    }

    const data = await response.json();
    return data.id;
  }

  /**
   * Upload text file
   */
  async uploadTextFile(
    name: string,
    content: string,
    parentId: string,
    mimeType: string = 'text/plain'
  ): Promise<DriveUploadResult> {
    const metadata = {
      name,
      mimeType,
      parents: [parentId],
    };

    const form = new FormData();
    form.append(
      'metadata',
      new Blob([JSON.stringify(metadata)], { type: 'application/json' })
    );
    form.append('file', new Blob([content], { type: mimeType }));

    const response = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
        },
        body: form,
      }
    );

    if (!response.ok) {
      throw new Error(`Failed to upload file: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Create timestamped output folder
   * Format: YYYY-MM-DD_HH-mm-ss
   */
  async createTimestampedFolder(parentId: string): Promise<string> {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');

    const folderName = `${year}-${month}-${day}_${hours}-${minutes}-${seconds}`;
    return this.createFolder(folderName, parentId);
  }

  /**
   * Upload OCR result to Drive
   */
  async uploadOCRResult(
    originalFileName: string,
    extractedText: string,
    outputFolderId: string
  ): Promise<DriveUploadResult> {
    const baseName = originalFileName.replace(/\.[^/.]+$/, '');
    const resultFileName = `${baseName}_ocr.txt`;

    return this.uploadTextFile(resultFileName, extractedText, outputFolderId, 'text/plain');
  }

  /**
   * Batch download files
   */
  async downloadFiles(fileIds: string[]): Promise<Map<string, ArrayBuffer>> {
    const results = new Map<string, ArrayBuffer>();

    for (const fileId of fileIds) {
      const data = await this.downloadFile(fileId);
      results.set(fileId, data);
    }

    return results;
  }

  /**
   * Get file by ID with content
   */
  async getFileWithContent(fileId: string): Promise<{ metadata: DriveFile; content: ArrayBuffer }> {
    const [metadata, content] = await Promise.all([
      this.getFileMetadata(fileId),
      this.downloadFile(fileId),
    ]);

    return { metadata, content };
  }
}
