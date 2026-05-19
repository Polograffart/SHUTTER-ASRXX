import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export async function analyzeMedia(file: File, base64Data: string, mimeType: string) {
  const model = "gemini-3-flash-preview";

  const prompt = `
    Analyze this visual content for Shutterstock metadata.
    Provide:
    1. A descriptive, natural English description (min 10 words, max 200 chars).
    2. Exactly 50 relevant keywords, comma-separated, ordered by importance.
    3. The most suitable category from this list: Business, Technology, Nature, People, Food, Travel, Health, Education, Backgrounds.

    Rules:
    - No brands, logos, or copyrighted content names.
    - Natural language for description.
    - Keywords must be single words or short phrases (max 2 words), lowercase, alphanumeric only.
    - No duplicate keywords.
    - No special characters in keywords.
    - Output MUST be valid JSON.
  `;

  try {
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          parts: [
            { text: prompt },
            { inlineData: { data: base64Data, mimeType } }
          ]
        }
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            description: { type: Type.STRING },
            keywords: { type: Type.STRING },
            category: { type: Type.STRING }
          },
          required: ["description", "keywords", "category"]
        }
      }
    });

    const result = JSON.parse(response.text || "{}");
    return result;
  } catch (error) {
    console.error("AI Analysis failed:", error);
    throw error;
  }
}
