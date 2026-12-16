import express from "express";
import { createChat, deleteChat, getChatById, getChats } from "../controllers/chatController.js";
import { protect } from "../middleware/auth.js";

const chatRouter = express.Router();

chatRouter.get('/create', protect, createChat)
chatRouter.get('/get', protect, getChats)
chatRouter.post('/delete', protect, deleteChat)
chatRouter.get('/:chatId', protect, getChatById)

export default chatRouter