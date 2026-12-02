const SESSION_COOKIE = "peoplecore_session";

function verifySession(jwt) {
  return (req, res, next) => {
    const cookie = req.headers.cookie?.split(";").map((part) => part.trim())
      .find((part) => part.startsWith(SESSION_COOKIE + "="));
    if (!cookie) {
      return res.status(401).json({ message: "Access token missing" });
    }

    try {
      const token = cookie.slice(SESSION_COOKIE.length + 1);
      req.user = jwt.verify(token, process.env.JWT_SECRET || "peoplecore_dev_jwt_secret", {
        algorithms: ["HS256"],
      });
      if (!req.user.userId) {
        return res.status(401).json({ message: "Invalid token" });
      }
      req.sessionCookie = cookie;
    } catch {
      return res.status(401).json({ message: "Invalid or expired token" });
    }
    next();
  };
}

function configureBrowserRequests(app, cors) {
  const localOrigins = "http://localhost:5173,http://localhost:4173,http://127.0.0.1:5173,http://127.0.0.1:4173";
  const configuredOrigins = process.env.FRONTEND_ORIGINS ?? (process.env.NODE_ENV === "production" ? "" : localOrigins);
  const allowedOrigins = new Set(configuredOrigins.split(",").map((origin) => origin.trim()).filter(Boolean));

  app.use(cors({
    origin: (origin, callback) => callback(null, allowedOrigins.has(origin)),
    credentials: true,
  }));

  app.use((req, res, next) => {
    const origin = req.get("Origin");
    if (origin && !["GET", "HEAD", "OPTIONS"].includes(req.method) && !allowedOrigins.has(origin)) {
      return res.status(403).json({ message: "Origin not allowed" });
    }
    next();
  });
}

module.exports = { SESSION_COOKIE, verifySession, configureBrowserRequests };
