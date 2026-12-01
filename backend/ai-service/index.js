require("dotenv").config();
const exp = require("express");
const aiPromice = require("./config/gemini");
const app = exp();
const PORT = process.env.PORT;

// ! Middlewares
app.use(exp.json());
app.use((req, res, next) => {
  console.log(req.url, req.method);
  next();
});

app.post("/ai/chat", async (req, res) => {
  try {
    const { message } = req.body;

    const ai = await aiPromice;

    const aiRes = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: message,
    });
    console.log(aiRes.text);
    res.status(200).json({
      aiRes: aiRes.text,
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({
      message: "Error at server side",
    });
  }
});

app.use((req, res, next) => {
  console.log("Check your route");
  res.status(200).json({
    message: "Check your route",
  });
  next();
});
app.listen(PORT, () => {
  console.log(`Server is running on -> http://localhost:${PORT}`);
});
