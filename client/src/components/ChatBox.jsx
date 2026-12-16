import React, { useEffect, useRef, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { assets } from '../assets/assets';
import Message from './Message';
import toast from 'react-hot-toast';

const SEARCH_STATUS_STEPS = [
  'Searching the live web for verified data...',
  'Analyzing sources and fact-checking...',
  'Synthesizing grounded response...',
];

const SERVER_URL = import.meta.env.VITE_SERVER_URL || '';

const ChatBox = () => {
  const containerRef = useRef(null);
  const abortControllerRef = useRef(null);
  const isStreamingRef = useRef(false);
  const scrollRafRef = useRef(null);

  const {
    selectedChat,
    user,
    axios,
    token,
    setUser,
    setChats,
    setSelectedChat,
    cacheFullChat,
  } = useAppContext();

  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingStepIndex, setLoadingStepIndex] = useState(0);
  const [streamStage, setStreamStage] = useState('');

  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState('text');
  const [isPublished, setIsPublished] = useState(false);
  const [webSearchMode, setWebSearchMode] = useState('auto'); // 'auto' | 'enabled' | 'disabled'

  // Animate fallback status steps when waiting on image gen or before SSE events arrive
  useEffect(() => {
    let interval;
    if (loading && !streamStage) {
      setLoadingStepIndex(0);
      interval = setInterval(() => {
        setLoadingStepIndex((prev) => (prev + 1) % SEARCH_STATUS_STEPS.length);
      }, 1600);
    }
    return () => clearInterval(interval);
  }, [loading, streamStage]);

  const toggleWebSearch = () => {
    setWebSearchMode((prev) => {
      if (prev === 'auto') {
        toast.success('Web Search: Always ON (forces live internet search)');
        return 'enabled';
      }
      if (prev === 'enabled') {
        toast('Web Search: OFF (internal knowledge only)');
        return 'disabled';
      }
      toast.success('Web Search: Auto (searches automatically for current facts)');
      return 'auto';
    });
  };

  const syncNewOrUpdatedChat = (chatId, chatName, updatedMessages) => {
    const updatedChat = {
      ...(selectedChat && selectedChat._id === chatId ? selectedChat : {}),
      _id: chatId,
      name: chatName || selectedChat?.name || 'New Chat',
      messages: updatedMessages,
      updatedAt: new Date().toISOString(),
    };

    cacheFullChat(updatedChat);
    setSelectedChat(updatedChat);
    setChats((prev) => {
      const exists = prev.some((c) => c._id === chatId);
      const summaryChat = {
        ...updatedChat,
        messages: updatedMessages.slice(0, 1),
      };
      if (exists) {
        return [
          summaryChat,
          ...prev.filter((c) => c._id !== chatId),
        ];
      }
      return [summaryChat, ...prev];
    });
  };

  const handleStopStream = () => {
    abortControllerRef.current?.abort();
  };

  const handleTextStream = async (promptCopy, currentChatId, baseMessages) => {
    const controller = new AbortController();
    abortControllerRef.current = controller;
    isStreamingRef.current = true;

    const streamId = `stream-${Date.now()}`;
    let hasAssistantBubble = false;
    let resolvedChatId = currentChatId;
    let resolvedChatName = selectedChat?.name || 'New Chat';
    let streamedContent = '';
    let streamedReasoning = '';
    let streamMeta = { isWebSearch: false, searchQuery: undefined, sources: [] };
    let finalReply = null;

    const upsertAssistantMessage = (patch) => {
      setMessages((prev) => {
        if (!hasAssistantBubble) {
          hasAssistantBubble = true;
          return [
            ...prev,
            {
              _streamId: streamId,
              role: 'assistant',
              content: '',
              timestamp: Date.now(),
              isImage: false,
              ...streamMeta,
              ...patch,
            },
          ];
        }
        const next = [...prev];
        const idx = next.findIndex((m) => m._streamId === streamId);
        if (idx !== -1) {
          next[idx] = { ...next[idx], ...patch };
        }
        return next;
      });
    };

    try {
      const response = await fetch(`${SERVER_URL}/api/message/text/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: token,
        },
        body: JSON.stringify({
          chatId: currentChatId || undefined,
          prompt: promptCopy,
          webSearch: webSearchMode,
        }),
        signal: controller.signal,
      });

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('text/event-stream')) {
        const data = await response.json();
        toast.error(data.message || 'Request failed');
        setPrompt(promptCopy);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      const processEventBlock = (block) => {
        const lines = block.split('\n');
        let eventName = 'message';
        let dataLine = '';

        for (const line of lines) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLine += line.slice(5).trim();
          }
        }

        if (!dataLine) return;
        const payload = JSON.parse(dataLine);

        if (eventName === 'status') {
          setStreamStage(payload.stage || '');
        } else if (eventName === 'meta') {
          resolvedChatId = payload.chatId || resolvedChatId;
          resolvedChatName = payload.chatName || resolvedChatName;
          streamMeta = {
            isWebSearch: Boolean(payload.isWebSearch),
            searchQuery: payload.searchQuery,
            sources: payload.sources || [],
          };
          if (streamMeta.sources.length > 0) {
            upsertAssistantMessage(streamMeta);
          }
        } else if (eventName === 'reasoning') {
          streamedReasoning += payload.delta || '';
          upsertAssistantMessage({ reasoning: streamedReasoning });
        } else if (eventName === 'delta') {
          streamedContent += payload.delta || '';
          upsertAssistantMessage({ content: streamedContent });
        } else if (eventName === 'done') {
          finalReply = payload.reply;
          resolvedChatId = payload.chatId || resolvedChatId;
          resolvedChatName = payload.chatName || resolvedChatName;
          upsertAssistantMessage({ ...finalReply, _streamId: undefined });
        } else if (eventName === 'error') {
          throw new Error(payload.message || 'Streaming error');
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const evt of events) {
          if (evt.trim()) processEventBlock(evt);
        }
      }

      if (buffer.trim()) {
        processEventBlock(buffer);
      }

      if (finalReply && resolvedChatId) {
        setUser((prev) => ({ ...prev, credits: prev.credits - 1 }));
        syncNewOrUpdatedChat(resolvedChatId, resolvedChatName, [
          ...baseMessages,
          finalReply,
        ]);
      }
    } catch (error) {
      if (error.name === 'AbortError') {
        toast('Generation stopped');
      } else {
        toast.error(error.message || 'Something went wrong.');
        if (!streamedContent) {
          setMessages((prev) => prev.filter((m) => m._streamId !== streamId));
        }
      }
    } finally {
      isStreamingRef.current = false;
      abortControllerRef.current = null;
    }
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    if (loading) {
      handleStopStream();
      return;
    }

    if (!user) return toast('Login to send message');

    const promptCopy = prompt.trim();
    if (!promptCopy) return;

    setLoading(true);
    setStreamStage('');
    setPrompt('');

    const userMessage = {
      role: 'user',
      content: promptCopy,
      timestamp: Date.now(),
      isImage: false,
    };

    const nextMessagesWithUser = [...messages, userMessage];
    setMessages(nextMessagesWithUser);

    const currentChatId = selectedChat?._id;

    try {
      if (mode === 'text') {
        await handleTextStream(promptCopy, currentChatId, nextMessagesWithUser);
      } else {
        const { data } = await axios.post(
          '/api/message/image',
          {
            chatId: currentChatId || undefined,
            prompt: promptCopy,
            isPublished,
          },
          {
            headers: { Authorization: token },
            timeout: 60000,
          }
        );

        if (data.success) {
          const updatedMessages = [...nextMessagesWithUser, data.reply];
          setMessages(updatedMessages);
          if (data.chatId) {
            syncNewOrUpdatedChat(data.chatId, data.chatName, updatedMessages);
          }
          setUser((prev) => ({ ...prev, credits: prev.credits - 2 }));
        } else {
          toast.error(data.message);
          setPrompt(promptCopy);
        }
      }
    } catch (error) {
      toast.error(error.response?.data?.message || error.message);
    } finally {
      setLoading(false);
      setStreamStage('');
    }
  };

  useEffect(() => {
    if (isStreamingRef.current) return;
    if (selectedChat) {
      setMessages(selectedChat.messages || []);
    } else {
      setMessages([]);
    }
  }, [selectedChat]);

  useEffect(() => {
    if (!containerRef.current) return;
    if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current);

    scrollRafRef.current = requestAnimationFrame(() => {
      if (!containerRef.current) return;
      containerRef.current.scrollTo({
        top: containerRef.current.scrollHeight,
        behavior: isStreamingRef.current ? 'auto' : 'smooth',
      });
    });

    return () => {
      if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current);
    };
  }, [messages]);

  const statusText =
    mode === 'image'
      ? 'Creating your image...'
      : streamStage === 'searching'
      ? 'Searching the live web for verified data...'
      : streamStage === 'generating'
      ? 'Generating response...'
      : webSearchMode === 'disabled'
      ? 'Thinking...'
      : SEARCH_STATUS_STEPS[loadingStepIndex];

  const showPendingSpinner =
    loading &&
    (messages.length === 0 ||
      messages[messages.length - 1]?.role !== 'assistant' ||
      (!messages[messages.length - 1]?.content &&
        !messages[messages.length - 1]?.reasoning));

  return (
    <div className="flex-1 flex flex-col justify-between m-5 md:m-10 xl:mx-30 max-md:mt-14">
      {/* Chat Messages */}
      <div ref={containerRef} className="flex-1 mb-5 overflow-y-scroll">
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-primary">
            <div className="flex flex-col items-center gap-4 mb-4">
              <img
                src={assets.logo_new}
                className="w-24 h-24 rounded-full shadow-lg"
                alt="ThinkMate Logo"
              />
              <span className="text-4xl font-bold text-black dark:text-white">
                Think<span className="text-[#10B981]">Mate</span>
              </span>
            </div>
            <p className="mt-5 text-4xl sm:text-6xl text-center text-black dark:text-white">
              How can I help you today?
            </p>
          </div>
        )}
        {messages.length > 0 && (
          <div className="w-full max-w-3xl mx-auto flex flex-col px-3 md:px-14 lg:px-0">
            {messages.map((message, index) => (
              <Message key={message._id || message._streamId || index} message={message} />
            ))}
            {showPendingSpinner && (
              <div className="flex items-start my-6 relative">
                <div className="hidden md:block absolute -left-14 top-0">
                  <img
                    src={assets.logo_new}
                    alt="ThinkMate"
                    className="w-8 h-8 rounded-full shadow-sm"
                  />
                </div>
                <img
                  src={assets.logo_new}
                  alt="ThinkMate"
                  className="w-8 h-8 rounded-full shadow-sm md:hidden mr-3 shrink-0"
                />
                <div className="flex flex-col gap-1.5 py-1 px-1">
                  <div className="flex items-center gap-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <svg
                      className="animate-spin"
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
                      <path d="M12 2a10 10 0 0 1 10 10" />
                    </svg>
                    <span>{statusText}</span>
                  </div>
                  <div className="flex items-center gap-1.5 pl-0.5">
                    <div className="w-2 h-2 rounded-full bg-emerald-500 animate-bounce"></div>
                    <div className="w-2 h-2 rounded-full bg-emerald-500 animate-bounce [animation-delay:0.2s]"></div>
                    <div className="w-2 h-2 rounded-full bg-emerald-500 animate-bounce [animation-delay:0.4s]"></div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {mode === 'image' && (
        <label className="inline-flex items-center gap-2 mb-3 text-sm mx-auto">
          <p className="text-xs">Publish Generated Image to Community</p>
          <input
            type="checkbox"
            className="cursor-pointer"
            checked={isPublished}
            onChange={(e) => setIsPublished(e.target.checked)}
          />
        </label>
      )}

      {/* Prompt Input Box */}
      <form
        onSubmit={onSubmit}
        className="bg-primary/20 dark:bg-[#064E3B]/30 border border-primary dark:border-[#059669]/30 rounded-full w-full max-w-3xl p-2.5 sm:p-3 pl-3 sm:pl-4 mx-auto flex gap-2 sm:gap-3 items-center"
      >
        <select
          onChange={(e) => setMode(e.target.value)}
          value={mode}
          className="text-xs sm:text-sm pl-2 sm:pl-3 pr-1 sm:pr-2 outline-none font-medium cursor-pointer"
        >
          <option className="dark:bg-emerald-900" value="text">
            Text
          </option>
          <option className="dark:bg-emerald-900" value="image">
            Image
          </option>
        </select>

        {mode === 'text' && (
          <button
            type="button"
            onClick={toggleWebSearch}
            title={
              webSearchMode === 'enabled'
                ? 'Web Search: Always ON (forces live internet search)'
                : webSearchMode === 'disabled'
                ? 'Web Search: OFF (internal knowledge only)'
                : 'Web Search: Auto (searches automatically for current facts)'
            }
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all cursor-pointer shrink-0 ${
              webSearchMode === 'enabled'
                ? 'bg-emerald-500 text-white shadow-xs'
                : webSearchMode === 'disabled'
                ? 'bg-gray-200/60 dark:bg-gray-800 text-gray-400'
                : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
            }`}
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="2" y1="12" x2="22" y2="12" />
              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
            </svg>
            <span className="hidden sm:inline">
              {webSearchMode === 'auto'
                ? 'Search'
                : webSearchMode === 'enabled'
                ? 'Search ON'
                : 'Search OFF'}
            </span>
          </button>
        )}

        <input
          onChange={(e) => setPrompt(e.target.value)}
          value={prompt}
          type="text"
          placeholder={
            mode === 'image'
              ? 'Describe the image you want to generate...'
              : webSearchMode === 'enabled'
              ? 'Ask anything (live web search active)...'
              : 'Ask anything or search current facts...'
          }
          className="flex-1 w-full text-sm outline-none bg-transparent"
          required={!loading}
        />

        <button
          type={loading ? 'button' : 'submit'}
          onClick={loading ? handleStopStream : undefined}
          title={loading ? 'Stop generating' : 'Send message'}
          className="shrink-0"
        >
          <img
            src={loading ? assets.stop_icon : assets.send_icon}
            className="w-8 cursor-pointer"
            alt={loading ? 'Stop' : 'Send'}
          />
        </button>
      </form>
    </div>
  );
};

export default ChatBox;
