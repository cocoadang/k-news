import { OpenAITextClient, resolveOpenAIModel } from './openaiClient';

export function getGeminiClient(): OpenAITextClient | null {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || apiKey === 'MY_OPENAI_API_KEY' || apiKey.trim() === '') {
    return null;
  }
  return new OpenAITextClient({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function getGeminiModel(): string {
  return resolveOpenAIModel();
}
