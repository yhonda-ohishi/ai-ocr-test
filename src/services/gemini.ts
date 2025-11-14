// Gemini API Service

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export interface GeminiModel {
  name: string;
  displayName: string;
  description: string;
  inputTokenLimit: number;
  outputTokenLimit: number;
  supportedGenerationMethods: string[];
}

export class GeminiService {
  constructor(private apiKey: string) {}

  async listModels(): Promise<GeminiModel[]> {
    const response = await fetch(`${GEMINI_API_BASE}/models?key=${this.apiKey}`);

    if (!response.ok) {
      throw new Error(`Failed to fetch models: ${response.statusText}`);
    }

    const data = await response.json();

    return data.models
      .filter((model: any) => model.supportedGenerationMethods?.includes('generateContent'))
      .map((model: any) => ({
        name: model.name,
        displayName: model.displayName || model.name,
        description: model.description || '',
        inputTokenLimit: model.inputTokenLimit || 0,
        outputTokenLimit: model.outputTokenLimit || 0,
        supportedGenerationMethods: model.supportedGenerationMethods || [],
      }));
  }

  async processImage(
    imageData: ArrayBuffer,
    mimeType: string,
    model: string = 'gemini-2.0-flash-exp'
  ): Promise<string> {
    const base64Image = btoa(String.fromCharCode(...new Uint8Array(imageData)));

    const response = await fetch(
      `${GEMINI_API_BASE}/models/${model}:generateContent?key=${this.apiKey}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `このドキュメントのテキストを抽出してください。
- 可能な限り元のレイアウト・構造を保持
- 表やリストも正確に再現
- 日本語・英語の混在文書に対応`,
                },
                {
                  inlineData: {
                    mimeType,
                    data: base64Image,
                  },
                },
              ],
            },
          ],
        }),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Gemini API error: ${error}`);
    }

    const result = await response.json();
    return result.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }

  async processPDF(
    pdfData: ArrayBuffer,
    model: string = 'gemini-2.0-flash-exp'
  ): Promise<string> {
    return this.processImage(pdfData, 'application/pdf', model);
  }
}
