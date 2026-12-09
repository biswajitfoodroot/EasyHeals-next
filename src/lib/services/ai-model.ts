/**
 * The text model behind one interface (plan item 33): callers ask for text and never name a vendor.
 * Today's model is Gemini, through the shared client with its timeout and token counting.
 */
import { env } from "@/lib/env";
import { generateWithTimeout, getGeminiClient, trackTokenUsage } from "@/lib/ai/client";

export interface TextModel {
  readonly name: string;
  generateText(prompt: string, options?: { timeoutMs?: number }): Promise<string>;
}

export const geminiModel: TextModel = {
  name: "gemini",
  async generateText(prompt, options) {
    const model = getGeminiClient().getGenerativeModel({ model: env.GEMINI_MODEL });
    const result = await generateWithTimeout(() => model.generateContent(prompt), options?.timeoutMs);
    const usage = result.response.usageMetadata;
    if (usage) trackTokenUsage(usage.promptTokenCount ?? 0, usage.candidatesTokenCount ?? 0);
    return result.response.text();
  },
};

let current: TextModel = geminiModel;
export const getTextModel = (): TextModel => current;
export const setTextModel = (model: TextModel) => { current = model; };
