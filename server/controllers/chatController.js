import Chat from "../models/chat.js"

// API Controller for creating a new chat
export const createChat = async (req, res) => {
    try {

        const userId = req.user._id

        const chatData = {
            userId,
            messages: [],
            name: "New Chat",
            userName: req.user.name
        }

        const newChat = await Chat.create(chatData)
        res.json({ success: true, message: "Chat created", chat: newChat })

    } catch (error) {
        res.json({ success: false, message: error.message });
    }
}

// API Controller for getting all chats
export const getChats = async (req, res) => {
    try {
        const userId = req.user._id
        const isSummary = req.query.summary === '1' || req.query.summary === 'true'

        const query = Chat.find({ userId }).sort({ updatedAt: -1 })
        if (isSummary) {
            query.select({
                userId: 1,
                userName: 1,
                name: 1,
                createdAt: 1,
                updatedAt: 1,
                messages: { $slice: 1 }
            })
        }

        const chats = await query.lean()
        res.json({ success: true, chats })
    } catch (error) {
        res.json({ success: false, message: error.message });
    }
}

// API Controller for getting a single chat with full message history
export const getChatById = async (req, res) => {
    try {
        const userId = req.user._id
        const { chatId } = req.params
        const chat = await Chat.findOne({ _id: chatId, userId }).lean()

        if (!chat) {
            return res.status(404).json({ success: false, message: "Chat not found" })
        }

        res.json({ success: true, chat })
    } catch (error) {
        res.json({ success: false, message: error.message });
    }
}

// API Controller for deleting a chat
export const deleteChat = async (req, res) => {
    try {
        const userId = req.user._id
        const { chatId } = req.body

        await Chat.deleteOne({ _id: chatId, userId })

        res.json({ success: true, message:"chat deleted"})
    } catch (error) {
        res.json({ success: false, message: error.message });
    }
}
