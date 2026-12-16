import { OpenAI } from "openai";

const openai = new OpenAI({
    apiKey: process.env.GROQ_API_KEY,
    baseURL: "https://api.groq.com/openai/v1",
    timeout: 30_000,
    maxRetries: 1,
});

export default openai;