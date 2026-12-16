import axios from "axios";
import Chat from "../models/chat.js";
import User from "../models/user.js";
import imagekit from "../configs/imagekit.js";
import openai from "../configs/openai.js";
import { performWebSearch } from "../services/searchService.js";
import { requiresWebSearch, extractSearchKeywords } from "../utils/queryClassifier.js";
import { buildSystemPrompt } from "../utils/promptBuilder.js";
import { invalidateUserCache } from "../utils/userCache.js";

const MAX_HISTORY_MESSAGES = 16;
const MODEL_NAME = "openai/gpt-oss-20b";

function sanitizeReplyContent(content) {
  if (!content) return "";
  return content
    .replace(/^(\*\*ThinkMate\*\*|ThinkMate:|\*\*ThinkMate:\*\*)\s*\n*/i, "")
    .trim();
}

function buildConversationHistory(messages, userPrompt) {
  const history = (messages || [])
    .filter((msg) => !msg.isImage)
    .slice(-(MAX_HISTORY_MESSAGES - 1))
    .map((msg) => ({
      role: msg.role === "assistant" ? "assistant" : "user",
      content: msg.content,
    }));

  history.push({ role: "user", content: userPrompt });
  return history;
}

async function resolveChat({ chatId, userId, userName }) {
  if (chatId) {
    return Chat.findOne({ userId, _id: chatId }).select("name messages").lean();
  }
  const newChat = await Chat.create({
    userId,
    messages: [],
    name: "New Chat",
    userName,
  });
  return newChat.toObject();
}

async function generateChatTitle(prompt) {
  try {
    const titleResponse = await openai.chat.completions.create({
      model: MODEL_NAME,
      max_tokens: 20,
      messages: [
        {
          role: "user",
          content: `Generate a very short 3-4 word title for this prompt: "${prompt}". Only return the title, no quotes or extra text.`,
        },
      ],
    });
    const raw = titleResponse.choices?.[0]?.message?.content;
    return raw ? raw.trim().replace(/^["']|["']$/g, "") : null;
  } catch (err) {
    console.error("Failed to generate title", err);
    return null;
  }
}

async function persistChatTurn({
  chatId,
  userId,
  userMessage,
  reply,
  shouldGenerateTitle,
  prompt,
  creditCost,
}) {
  const [generatedTitle] = await Promise.all([
    shouldGenerateTitle ? generateChatTitle(prompt) : Promise.resolve(null),
    User.updateOne({ _id: userId }, { $inc: { credits: -creditCost } }),
  ]);

  invalidateUserCache(userId);

  const updateOp = {
    $push: { messages: { $each: [userMessage, reply] } },
  };
  if (generatedTitle) {
    updateOp.$set = { name: generatedTitle };
  }

  await Chat.updateOne({ _id: chatId, userId }, updateOp);
  return generatedTitle;
}

// Text-based AI Chat Message Controller
export const textMessageController = async (req, res) => {
  try {
    const userId = req.user._id;

    if (req.user.credits < 1) {
      return res.json({
        success: false,
        message: "you don't have enough credits to use this fetaure",
      });
    }

    const { chatId, prompt, webSearch = "auto" } = req.body;
    const shouldSearch = requiresWebSearch(prompt, webSearch);
    const searchQuery = shouldSearch ? extractSearchKeywords(prompt) : "";

    // Run DB chat lookup/creation and live web search in parallel
    const [chat, searchResults] = await Promise.all([
      resolveChat({ chatId, userId, userName: req.user.name }),
      shouldSearch
        ? performWebSearch(searchQuery).catch((err) => {
            console.error("Web search execution failed:", err);
            return [];
          })
        : Promise.resolve([]),
    ]);

    if (!chat) {
      return res
        .status(404)
        .json({ success: false, message: "Chat not found. Please start a new chat." });
    }

    const userMessage = {
      role: "user",
      content: prompt,
      timestamp: Date.now(),
      isImage: false,
    };

    const isWebSearch = shouldSearch && searchResults.length > 0;
    const conversationHistory = buildConversationHistory(chat.messages, prompt);
    const systemPrompt = buildSystemPrompt({
      isWebSearch,
      searchResults,
      searchQuery,
    });

    const response = await openai.chat.completions.create({
      model: MODEL_NAME,
      messages: [
        {
          role: "system",
          content: systemPrompt,
        },
        ...conversationHistory,
      ],
    });

    const { choices } = response;
    const reply = {
      ...choices[0].message,
      content: sanitizeReplyContent(choices[0].message?.content),
      timestamp: Date.now(),
      isImage: false,
      isWebSearch,
      searchQuery: isWebSearch ? searchQuery : undefined,
      sources: isWebSearch ? searchResults : [],
    };

    res.json({
      success: true,
      reply,
      chatId: chat._id,
      chatName: chat.name,
    });

    await persistChatTurn({
      chatId: chat._id,
      userId,
      userMessage,
      reply,
      shouldGenerateTitle: chat.name === "New Chat",
      prompt,
      creditCost: 1,
    });
  } catch (error) {
    console.error(error);

    if (error.status === 429) {
      return res.status(429).json({
        success: false,
        message: "Rate limit exceeded. Please wait a moment and try again.",
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message || "Something went wrong.",
    });
  }
};

// Image Generation message controller
export const imageMessageController = async (req, res) => {
  try {
    const userId = req.user._id;
    if (req.user.credits < 2) {
      return res.json({
        success: false,
        message: "you don't have enough credits to use this fetaure",
      });
    }
    const { prompt, chatId, isPublished } = req.body;

    const chat = await resolveChat({ chatId, userId, userName: req.user.name });

    if (!chat) {
      return res
        .status(404)
        .json({ success: false, message: "Chat not found. Please start a new chat." });
    }

    const userMessage = {
      role: "user",
      content: prompt,
      timestamp: Date.now(),
      isImage: false,
    };

    const encodedPrompt = encodeURIComponent(prompt);
    const generatedImageUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?nologo=true`;

    const aiImageResponse = await axios.get(generatedImageUrl, {
      responseType: "arraybuffer",
      timeout: 30000,
    });

    // Upload raw binary Buffer directly to avoid base64 encoding overhead
    const uploadResponse = await imagekit.upload({
      file: Buffer.from(aiImageResponse.data),
      fileName: `${Date.now()}.jpg`,
      folder: "thinkmate",
    });

    const reply = {
      role: "assistant",
      content: uploadResponse.url,
      timestamp: Date.now(),
      isImage: true,
      isPublished,
    };

    res.json({
      success: true,
      reply,
      chatId: chat._id,
      chatName: chat.name,
    });

    await persistChatTurn({
      chatId: chat._id,
      userId,
      userMessage,
      reply,
      shouldGenerateTitle: chat.name === "New Chat",
      prompt,
      creditCost: 2,
    });
  } catch (error) {
    console.log("========== IMAGE ERROR ==========");
    console.log("Status:", error.response?.status);
    console.log("Data:", error.response?.data);
    console.log("Message:", error.message);
    console.log(error);

    return res.status(error.response?.status || 500).json({
      success: false,
      message: error.response?.data || error.message,
    });
  }
};
