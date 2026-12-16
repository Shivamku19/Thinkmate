import jwt from "jsonwebtoken";
import User from "../models/user.js";
import { getCachedUser, setCachedUser } from "../utils/userCache.js";

export const protect = async (req, res, next) => {
  let token = req.headers.authorization;

  if (!token) {
    return res.status(401).json({
      message: "Not authorized, no token",
    });
  }

  if (token.startsWith("Bearer ")) {
    token = token.slice(7).trim();
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userId = decoded.id;

    let user = getCachedUser(userId);
    if (!user) {
      user = await User.findById(userId).select("-password").lean();
      if (!user) {
        return res.json({
          success: false,
          message: "Not authorized, user not found",
        });
      }
      setCachedUser(userId, user);
    }

    req.user = user;
    next();
  } catch (error) {
    res.status(401).json({
      message: "Not authorized, token failed",
    });
  }
};