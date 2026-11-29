
const User = require("./User");
const Provider = require("./Provider");
const { protect } = require("./auth");

const User = require("../models/User");
const Provider = require("../models/Provider");
const { protect } = require("../middleware/auth");

const router = express.Router();

const createAccessToken = (user) => {
  return jwt.sign(
    { id: user._id, role: user.role },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: "15m" }
  );
};

const createRefreshToken = (user) => {
  return jwt.sign(
    { id: user._id, type: "refresh" },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: "7d" }
  );
};

// REGISTER
router.post("/register", async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      role,
      skills,
      area,
      rate,
      experience,
      bio
    } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        message: "Name, email and password are required"
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        message: "Password must be at least 8 characters"
      });
    }

    const selectedRole = role || "customer";

    if (!["customer", "provider"].includes(selectedRole)) {
      return res.status(400).json({
        message: "Invalid registration role"
      });
    }

    if (
      selectedRole === "provider" &&
      (!area || rate === undefined || Number(rate) < 0)
    ) {
      return res.status(400).json({
        message: "Provider area and a valid rate are required"
      });
    }

    const existingUser = await User.findOne({
      email: email.toLowerCase().trim()
    });

    if (existingUser) {
      return res.status(409).json({
        message: "Email is already registered"
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      role: selectedRole
    });

    if (selectedRole === "provider") {
      try {
        await Provider.create({
          user: user._id,
          skills: Array.isArray(skills) ? skills : [],
          area,
          rate: Number(rate),
          experience: Number(experience) || 0,
          bio: bio || ""
        });
      } catch (providerError) {
        await User.findByIdAndDelete(user._id);
        throw providerError;
      }
    }

    const accessToken = createAccessToken(user);
    const refreshToken = createRefreshToken(user);

    user.refreshTokenHash = await bcrypt.hash(refreshToken, 10);
    await user.save();

    res.status(201).json({
      message: "Registration successful",
      accessToken,
      refreshToken,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    console.error("Register error:", error);

    res.status(500).json({
      message: "Registration failed",
      error: error.code === 11000
        ? "Email is already registered"
        : "Server error"
    });
  }
});

// LOGIN
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required"
      });
    }

    const user = await User.findOne({
      email: email.toLowerCase().trim()
    });

    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password"
      });
    }

    const passwordMatches = await bcrypt.compare(
      password,
      user.password
    );

    if (!passwordMatches) {
      return res.status(401).json({
        message: "Invalid email or password"
      });
    }

    const accessToken = createAccessToken(user);
    const refreshToken = createRefreshToken(user);

    user.refreshTokenHash = await bcrypt.hash(refreshToken, 10);
    await user.save();

    res.json({
      message: "Login successful",
      accessToken,
      refreshToken,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ message: "Login failed" });
  }
});

// REFRESH ACCESS TOKEN
router.post("/refresh", async (req, res) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(401).json({
        message: "Refresh token required"
      });
    }

    const decoded = jwt.verify(
      refreshToken,
      process.env.JWT_REFRESH_SECRET
    );

    if (decoded.type !== "refresh") {
      return res.status(401).json({
        message: "Invalid refresh token"
      });
    }

    const user = await User.findById(decoded.id);

    if (!user || !user.refreshTokenHash) {
      return res.status(401).json({
        message: "Refresh session not found"
      });
    }

    const tokenMatches = await bcrypt.compare(
      refreshToken,
      user.refreshTokenHash
    );

    if (!tokenMatches) {
      return res.status(401).json({
        message: "Invalid refresh session"
      });
    }

    const accessToken = createAccessToken(user);

    res.json({ accessToken });
  } catch (error) {
    res.status(401).json({
      message: "Invalid or expired refresh token"
    });
  }
});

// LOGOUT
router.post("/logout", protect, async (req, res) => {
  try {
    await User.findByIdAndUpdate(req.user._id, {
      refreshTokenHash: null
    });

    res.json({ message: "Logged out successfully" });
  } catch (error) {
    res.status(500).json({ message: "Logout failed" });
  }
});

// CURRENT USER PROFILE
router.get("/me", protect, async (req, res) => {
  res.json({
    user: req.user
  });
});

module.exports = router;
