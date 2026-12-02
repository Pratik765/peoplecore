const jwt = require("jsonwebtoken");
const { verifySession } = require("../../session");

module.exports = verifySession(jwt);
