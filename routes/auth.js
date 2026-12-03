import express from "express";

import * as controller from "../controllers/auth.js";

const router = express.Router();

function authHeaders(req, res, next) {
  res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  next();
}

router.get("/github", authHeaders, controller.login);
router.get("/github/callback", authHeaders, controller.callback);
router.get("/auth/me", authHeaders, controller.me);
router.post("/auth/logout", authHeaders, controller.logout);

router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error("GameGo OAuth request failed");
  res
    .status(500)
    .json({ error: "Could not complete the authentication request" });
});

export default router;
