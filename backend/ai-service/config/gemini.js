const { GoogleGenAI } = require("@google/genai");

const aiPromice = new GoogleGenAI({
  apikey: process.env.GEMINI_API_KEY,
});

module.exports = aiPromice;
