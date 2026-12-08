import express, { Router } from "express";
import { sendMessage } from "../controllers/chatbot.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";
import { chatbotErrorHandler, createChatbotLimiter } from "../middleware/chatbot.middleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { readResidentAssistantSettings, saveResidentAssistantSettings } from '../services/residentAssistantSettings.service.js';
import { ChatbotError } from '../utils/chatbot.js';

export function createChatbotRouter({ authenticate = requireAuth, controller = sendMessage, limiter = createChatbotLimiter(),
  readSettings = readResidentAssistantSettings } = {}) {
  const router = Router();
  router.get('/availability', authenticate, requireRole('RESIDENT'), asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ enabled: (await readSettings()).enabled });
  }));
  router.get('/settings', authenticate, requireRole('ADMIN'), asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ settings: await readSettings() });
  }));
  router.put('/settings', authenticate, requireRole('ADMIN'), express.json({ limit: '1kb' }), asyncHandler(async (req, res) => {
    const result = await saveResidentAssistantSettings(req.user, req.body);
    res.status(result.status || 200).json(result.error ? { message: result.error } : result);
  }));
  router.post("/message", authenticate, requireRole("RESIDENT"), asyncHandler(async (req, res, next) => {
    if (!(await readSettings()).enabled) throw new ChatbotError('CHATBOT_DISABLED', 403, 'The AI Assistant has been disabled by management.');
    next();
  }), limiter,
    express.json({ limit: "16kb" }), asyncHandler(controller));
  router.use(chatbotErrorHandler);
  return router;
}

export default createChatbotRouter();
