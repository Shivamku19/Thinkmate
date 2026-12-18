import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";

axios.defaults.baseURL = import.meta.env.VITE_SERVER_URL;
axios.defaults.timeout = 15000;

const USER_CACHE_KEY = "tm_user_cache";
const CHATS_CACHE_KEY = "tm_chats_cache";

function readSessionCache(key, fallback) {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeSessionCache(key, value) {
  try {
    if (value == null) {
      sessionStorage.removeItem(key);
    } else {
      sessionStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Ignore storage quota errors
  }
}

const AppContext = createContext();

export const AppContextProvider = ({ children }) => {
  const navigate = useNavigate();
  const [token, setToken] = useState(() => localStorage.getItem("token") || null);
  const [user, setUser] = useState(() =>
    token ? readSessionCache(USER_CACHE_KEY, null) : null
  );
  const [chats, setChats] = useState(() =>
    token ? readSessionCache(CHATS_CACHE_KEY, []) : []
  );
  const [selectedChat, setSelectedChat] = useState(null);
  const [theme, setTheme] = useState(() => localStorage.getItem("theme") || "light");
  const [loadingUser, setLoadingUser] = useState(() =>
    Boolean(token && !readSessionCache(USER_CACHE_KEY, null))
  );

  // In-memory cache for full chat message histories to avoid re-fetching on switch
  const chatCacheRef = useRef(new Map());
  const activeChatIdRef = useRef(null);

  useEffect(() => {
    activeChatIdRef.current = selectedChat?._id || null;
  }, [selectedChat?._id]);

  const cacheFullChat = useCallback((chat) => {
    if (chat?._id && Array.isArray(chat.messages)) {
      chatCacheRef.current.set(chat._id, chat);
    }
  }, []);

  const fetchUser = useCallback(
    async (authToken = token) => {
      if (!authToken) {
        setLoadingUser(false);
        return null;
      }
      try {
        const { data } = await axios.get("/api/user/data", {
          headers: { Authorization: authToken },
        });

        if (data.success) {
          setUser(data.user);
          writeSessionCache(USER_CACHE_KEY, data.user);
          return data.user;
        } else {
          toast.error(data.message);
        }
      } catch (error) {
        toast.error(error.message);
      } finally {
        setLoadingUser(false);
      }
      return null;
    },
    [token]
  );

  const fetchUsersChats = useCallback(
    async (authToken = token) => {
      if (!authToken) return;
      try {
        const { data } = await axios.get("/api/chat/get?summary=1", {
          headers: { Authorization: authToken },
        });

        if (data.success) {
          setChats(data.chats);
          writeSessionCache(CHATS_CACHE_KEY, data.chats);
        } else {
          toast.error(data.message);
        }
      } catch (error) {
        toast.error(error.message);
      }
    },
    [token]
  );

  const createNewChat = useCallback(() => {
    if (!user) return toast("Login to create a new chat");
    navigate("/");
    setSelectedChat(null);
  }, [user, navigate]);

  const selectChat = useCallback(
    async (chat) => {
      if (!chat?._id) {
        setSelectedChat(null);
        return;
      }

      const cached = chatCacheRef.current.get(chat._id);
      setSelectedChat(cached || chat);

      if (cached || !token) return;

      try {
        const { data } = await axios.get(`/api/chat/${chat._id}`, {
          headers: { Authorization: token },
        });
        if (data.success && data.chat) {
          chatCacheRef.current.set(chat._id, data.chat);
          if (activeChatIdRef.current === chat._id) {
            setSelectedChat(data.chat);
          }
        }
      } catch (error) {
        toast.error(error.message);
      }
    },
    [token]
  );

  useEffect(() => {
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    localStorage.setItem("theme", theme);
  }, [theme]);

  // Parallelize user profile and chat history fetch whenever token changes
  useEffect(() => {
    if (token) {
      Promise.all([fetchUser(token), fetchUsersChats(token)]);
    } else {
      setUser(null);
      setChats([]);
      setSelectedChat(null);
      setLoadingUser(false);
      chatCacheRef.current.clear();
      writeSessionCache(USER_CACHE_KEY, null);
      writeSessionCache(CHATS_CACHE_KEY, null);
    }
  }, [token, fetchUser, fetchUsersChats]);

  const value = useMemo(
    () => ({
      navigate,
      user,
      setUser,
      fetchUser,
      chats,
      setChats,
      selectedChat,
      setSelectedChat,
      selectChat,
      cacheFullChat,
      chatCacheRef,
      theme,
      setTheme,
      createNewChat,
      loadingUser,
      fetchUsersChats,
      token,
      setToken,
      axios,
    }),
    [
      navigate,
      user,
      fetchUser,
      chats,
      selectedChat,
      selectChat,
      cacheFullChat,
      theme,
      createNewChat,
      loadingUser,
      fetchUsersChats,
      token,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAppContext = () => useContext(AppContext);
