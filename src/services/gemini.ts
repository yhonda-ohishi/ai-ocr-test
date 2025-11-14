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

export interface GeminiConfig {
  prompt?: string;
  temperature?: number;
  maxOutputTokens?: number;
  topP?: number;
  topK?: number;
}

export interface GeminiResponse {
  text: string;
  rawResponse: any;
  usage: {
    promptTokenCount: number;
    candidatesTokenCount: number;
    totalTokenCount: number;
  };
}

export class GeminiService {
  constructor(private apiKey: string) {}

  async listModels(): Promise<GeminiModel[]> {
    const response = await fetch(`${GEMINI_API_BASE}/models?key=${this.apiKey}`);

    if (!response.ok) {
      throw new Error(`Failed to fetch models: ${response.statusText}`);
    }

    const data = await response.json();

    const models = data.models
      .filter((model: any) => {
        // Filter out models that don't support generateContent
        if (!model.supportedGenerationMethods?.includes('generateContent')) {
          return false;
        }

        const name = model.name.toLowerCase();
        const displayName = (model.displayName || '').toLowerCase();

        // Exclude preview and experimental models
        if (name.includes('preview') || displayName.includes('preview')) {
          return false;
        }
        if (name.includes('experimental') || displayName.includes('experimental')) {
          return false;
        }

        return true;
      })
      .map((model: any) => ({
        name: model.name,
        displayName: model.displayName || model.name,
        description: model.description || '',
        inputTokenLimit: model.inputTokenLimit || 0,
        outputTokenLimit: model.outputTokenLimit || 0,
        supportedGenerationMethods: model.supportedGenerationMethods || [],
      }))
      .sort((a: GeminiModel, b: GeminiModel) => {
        const aIsPro = a.name.toLowerCase().includes('pro');
        const bIsPro = b.name.toLowerCase().includes('pro');

        // Pro models come first
        if (aIsPro && !bIsPro) return -1;
        if (!aIsPro && bIsPro) return 1;

        // Then sort alphabetically
        return a.displayName.localeCompare(b.displayName);
      });

    return models;
  }

  async processImage(
    imageData: ArrayBuffer,
    mimeType: string,
    model: string = 'gemini-2.5-pro',
    config?: GeminiConfig
  ): Promise<GeminiResponse> {
    // Convert ArrayBuffer to base64 without stack overflow
    const uint8Array = new Uint8Array(imageData);
    let binaryString = '';
    for (let i = 0; i < uint8Array.length; i++) {
      binaryString += String.fromCharCode(uint8Array[i]);
    }
    const base64Image = btoa(binaryString);

    // Default prompt
    const defaultPrompt = `このドキュメントのテキストを抽出してください。
- 可能な限り元のレイアウト・構造を保持
- 表やリストも正確に再現
- 日本語・英語の混在文書に対応`;

    const prompt = config?.prompt || defaultPrompt;

    // Build generation config
    const generationConfig: any = {};
    if (config?.temperature !== undefined) generationConfig.temperature = config.temperature;
    if (config?.maxOutputTokens !== undefined) generationConfig.maxOutputTokens = config.maxOutputTokens;
    if (config?.topP !== undefined) generationConfig.topP = config.topP;
    if (config?.topK !== undefined) generationConfig.topK = config.topK;

    const requestBody: any = {
      contents: [
        {
          parts: [
            {
              text: prompt,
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
    };

    if (Object.keys(generationConfig).length > 0) {
      requestBody.generationConfig = generationConfig;
    }

    const response = await fetch(
      `${GEMINI_API_BASE}/models/${model}:generateContent?key=${this.apiKey}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Gemini API error: ${error}`);
    }

    const result = await response.json();
    const text = result.candidates?.[0]?.content?.parts?.[0]?.text || '';

    return {
      text,
      rawResponse: result,
      usage: {
        promptTokenCount: result.usageMetadata?.promptTokenCount || 0,
        candidatesTokenCount: result.usageMetadata?.candidatesTokenCount || 0,
        totalTokenCount: result.usageMetadata?.totalTokenCount || 0,
      },
    };
  }

  async processPDF(
    pdfData: ArrayBuffer,
    model: string = 'gemini-2.5-pro',
    config?: GeminiConfig
  ): Promise<GeminiResponse> {
    return this.processImage(pdfData, 'application/pdf', model, config);
  }
}
