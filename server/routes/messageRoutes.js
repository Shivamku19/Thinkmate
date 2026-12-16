import express from "express";
import { protect } from "../middleware/auth.js";
import {
  imageMessageController,
  streamTextMessageController,
  textMessageController,
} from "../controllers/messageController.js";

const messageRouter = express.Router();

messageRouter.post("/text", protect, textMessageController);
messageRouter.post("/text/stream", protect, streamTextMessageController);
messageRouter.post("/image", protect, imageMessageController);

export default messageRouter;
