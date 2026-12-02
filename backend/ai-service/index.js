require("dotenv").config({
  path: require("node:path").join(__dirname, ".env"),
  quiet: true,
});
const exp = require("express");
const ai = require("./config/gemini");

const app = exp();
const PORT = Number(process.env.PORT || 5009);
const MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

// ! Middlewares
app.disable("x-powered-by");

// ! Routes
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
  });
});

app.post("/ai/chat", exp.json(), async (req, res) => {
  const { message } = req.body || {};
  if (typeof message !== "string" || !message.trim()) {
    return res.status(400).json({
      message: "message must be a non-empty string",
    });
  }

  try {
    const aiRes = await ai.models.generateContent({
      model: MODEL,
      contents: message,
    });

    const reply = aiRes.text;
    if (typeof reply !== "string" || !reply.trim()) {
      return res.status(502).json({
        message: "Gemini returned no text",
      });
    }

    res.status(200).json({
      aiRes: reply,
    });
  } catch {
    console.error("Gemini request failed");
    res.status(502).json({
      message: "Unable to get a response from Gemini",
    });
  }
});

app.use((req, res) => {
  res.status(404).json({
    message: "Route not found",
  });
});

app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Invalid JSON body" });
  }

  if (err.status === 413) {
    return res.status(413).json({ message: "Request body is too large" });
  }

  if (err.status === 415) {
    return res
      .status(415)
      .json({ message: "Unsupported request body encoding" });
  }

  res.status(500).json({ message: "Internal server error" });
});

app.listen(PORT, () => {
  console.log(`Server is running on -> http://localhost:${PORT}`);
});
