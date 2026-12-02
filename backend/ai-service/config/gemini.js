const { GoogleGenAI } = require("@google/genai");

const apiKey = process.env.GEMINI_API_KEY?.trim();
if (!apiKey) {
  throw new Error("GEMINI_API_KEY is required");
}

const ai = new GoogleGenAI({
  apiKey,
  httpOptions: { timeout: 30_000 },
});

module.exports = ai;
