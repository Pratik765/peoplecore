require("dotenv").config({
  path: require("node:path").join(__dirname, ".env"),
  quiet: true,
});
const exp = require("express");
const ai = require("./config/gemini");
const connectDB = require("./config/db");
const verifyToken = require("./middleware/verifyToken");

const app = exp();
const PORT = Number(process.env.PORT || 5009);
const MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
const LEAVE_SERVICE_URL = process.env.LEAVE_SERVICE_URL || "http://localhost:5006";

// ! Middlewares
app.disable("x-powered-by");

//! Database connection
connectDB();

// ! Routes
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
  });
});

app.post("/ai/chat", exp.json(), verifyToken, async (req, res) => {
  const { message } = req.body || {};
  if (typeof message !== "string" || !message.trim()) {
    return res.status(400).json({
      message: "message must be a non-empty string",
    });
  }

  let leaves;
  try {
    const leaveResponse = await fetch(new URL("/leaves/my", LEAVE_SERVICE_URL), {
      headers: { Cookie: req.sessionCookie },
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });

    if (leaveResponse.status === 401 || leaveResponse.status === 403) {
      return res.status(leaveResponse.status).json({
        message: "Unable to access your leave requests",
      });
    }

    if (!leaveResponse.ok) {
      throw new Error("Leave service request failed");
    }

    leaves = await leaveResponse.json();
    if (!Array.isArray(leaves)) {
      throw new Error("Invalid leave service response");
    }
  } catch {
    console.error("Leave service request failed");
    return res.status(502).json({
      message: "Unable to fetch your leave requests",
    });
  }

  const leaveRequests = leaves.map((leave) => ({
    requestId: leave.lrid,
    leaveType: leave.leaveType,
    startDate: leave.start_date,
    endDate: leave.end_date,
    totalDays: leave.totalDays,
    status: leave.status,
  }));
  const pendingCount = leaveRequests.filter((leave) => leave.status === "PENDING").length;

  try {
    const aiRes = await ai.models.generateContent({
      model: MODEL,
      contents: JSON.stringify({ question: message, pendingCount, leaveRequests }),
      config: {
        systemInstruction: "Answer the signed-in employee's questions about their leave requests using the supplied data. Distinguish request counts from total leave days. If the data cannot answer the question, say so.",
      },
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
