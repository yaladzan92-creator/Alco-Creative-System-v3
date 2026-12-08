import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { classifyGeminiError, createGeminiResolver, GeminiError } from "./src/lib/geminiModelResolver";
import dotenv from "dotenv";
import admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";
import cors from "cors";

dotenv.config();
const gemini = createGeminiResolver();

const currentFilename = typeof __filename !== "undefined"
  ? __filename
  : (typeof import.meta !== "undefined" && import.meta.url ? fileURLToPath(import.meta.url) : "");

const serverDirname = currentFilename
  ? path.dirname(currentFilename)
  : (typeof __dirname !== "undefined" ? __dirname : process.cwd());

// Load dynamic config from firebase-applet-config.json
let firebaseProjectId = "divine-function-j07pf";
let firestoreDatabaseId: string | undefined = undefined;

try {
  const configPath = (process.env.FIREBASE_CONFIG_PATH && fs.existsSync(process.env.FIREBASE_CONFIG_PATH))
    ? process.env.FIREBASE_CONFIG_PATH
    : fs.existsSync(path.join(serverDirname, "firebase-applet-config.json"))
      ? path.join(serverDirname, "firebase-applet-config.json")
      : path.join(process.cwd(), "firebase-applet-config.json");
  if (fs.existsSync(configPath)) {
    const configData = JSON.parse(fs.readFileSync(configPath, "utf-8"));
    if (configData.projectId) {
      firebaseProjectId = configData.projectId;
    }
    if (configData.firestoreDatabaseId) {
      firestoreDatabaseId = configData.firestoreDatabaseId;
    }
  }
} catch (error) {
  console.warn("Could not read local firebase-applet-config.json, falling back:", error);
}

// Initialize Firebase Admin
if (!admin.apps.length) {
  const privateKey = process.env.FIREBASE_PRIVATE_KEY
    ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n")
    : undefined;

  if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && privateKey) {
    console.log("[Firebase Admin] Initializing with environment Service Account.");
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: privateKey,
      })
    });
  } else {
    console.log("[Firebase Admin] Initializing with default project credentials.");
    admin.initializeApp({
      projectId: process.env.FIREBASE_PROJECT_ID || firebaseProjectId
    });
  }
}

// Get the correct firestore database instance (handling custom non-default databases)
const getAdminDb = () => {
  const dbId = firestoreDatabaseId || process.env.FIRESTORE_DATABASE_ID;
  return dbId ? getFirestore(admin.app(), dbId) : getFirestore();
};

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3101;

// Memory fallback for user config when Firebase is disconnected/offline
const adminConfigStore: Record<string, any> = {};

async function startServer() {
  const app = express();
  app.use(cors());
  app.use(express.json());

  // Auth Middleware with Graceful Mock Failover
  const authenticate = async (req: any, res: any, next: any) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ error: "Unauthorized: No token provided" });
      }
      const token = authHeader.split(" ")[1];
      
      if (
        token === "mock-token" ||
        token === "local-mock-token" ||
        token === "undefined" ||
        token === "null" ||
        token.split(".").length !== 3
      ) {
        req.user = { uid: "mock-userId", name: "Kreatif Alco", email: "user@alco.com" };
        return next();
      }

      try {
        const decodedToken = await admin.auth().verifyIdToken(token);
        req.user = decodedToken;
      } catch (err: any) {
        console.warn("[Firebase Admin Verification Failed] Falling back to mock user profile:", err?.message || err);
        req.user = { uid: "mock-userId", name: "Kreatif Alco", email: "user@alco.com" };
      }
      next();
    } catch (error) {
      console.error("Auth Middleware Error, continuing with mock user:", error);
      req.user = { uid: "mock-userId", name: "Kreatif Alco", email: "user@alco.com" };
      next();
    }
  };

  // User Settings Proxy (Durable Firestore reads and in-memory synchronization)
  app.get("/api/user/config", authenticate, async (req: any, res: any) => {
    try {
      let isDemoMode = true;
      let hasApiKey = false;
      let geminiApiKey = null;

      try {
        const settingsDoc = await getAdminDb().collection("userSettings").doc(req.user.uid).get();
        if (settingsDoc.exists) {
          const docData = settingsDoc.data();
          geminiApiKey = docData?.geminiApiKey || null;
          isDemoMode = docData?.isDemoMode !== false;
          hasApiKey = !!geminiApiKey;
          
          if (!adminConfigStore[req.user.uid]) {
            adminConfigStore[req.user.uid] = {};
          }
          adminConfigStore[req.user.uid].geminiApiKey = geminiApiKey;
          adminConfigStore[req.user.uid].isDemoMode = isDemoMode;
        } else {
          // Check memory fallback
          const memData = adminConfigStore[req.user.uid];
          geminiApiKey = memData?.geminiApiKey || null;
          isDemoMode = memData?.isDemoMode !== false;
          hasApiKey = !!geminiApiKey;
        }
      } catch (dbError) {
        console.warn("[Firestore Read Fallback] Could not retrieve userSettings inside GET config, using memory fallback:", dbError);
        const memData = adminConfigStore[req.user.uid];
        geminiApiKey = memData?.geminiApiKey || null;
        isDemoMode = memData?.isDemoMode !== false;
        hasApiKey = !!geminiApiKey;
      }

      res.json({ 
        onboardingComplete: true,
        hasApiKey: hasApiKey,
        isDemoMode: isDemoMode
      });
    } catch (error: any) {
      console.error("GET /api/user/config error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/user/config", authenticate, async (req: any, res: any) => {
    try {
      const { geminiApiKey, isDemoMode } = req.body;
      const configData = {
        geminiApiKey: geminiApiKey || null,
        isDemoMode: isDemoMode !== false,
        onboardingComplete: true,
        updatedAt: new Date().toISOString()
      };
      
      // Update memory config
      if (!adminConfigStore[req.user.uid]) {
        adminConfigStore[req.user.uid] = {};
      }
      Object.assign(adminConfigStore[req.user.uid], configData);

      // Save to Firestore durably
      try {
        await getAdminDb().collection("userSettings").doc(req.user.uid).set(configData, { merge: true });
      } catch (dbError) {
        console.warn("[Firestore Write Fallback] Failed to store config in Firestore, fallback to local memory:", dbError);
      }

      res.json({ success: true });
    } catch (error: any) {
      console.error("POST /api/user/config error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // -------------------------------------------------------------
  // API ACCESS SYSTEM ENDPOINTS
  // -------------------------------------------------------------

  const getDynamicApiUrl = (req: any) => {
    const host = req.get("host") || "localhost:3101";
    const protocol = req.protocol === "https" || req.headers["x-forwarded-proto"] === "https" ? "https" : "http";
    return `${protocol}://${host}`;
  };

  // Get current API Access details for authenticated client
  app.get("/api/user/api-access", authenticate, async (req: any, res: any) => {
    try {
      const userId = req.user.uid;
      let apiKey = null;

      try {
        const settingsDoc = await getAdminDb().collection("userSettings").doc(userId).get();
        const data = settingsDoc.exists ? settingsDoc.data() : null;
        apiKey = data?.apiKey || null;
        
        // Keep in memory synced
        if (apiKey) {
          if (!adminConfigStore[userId]) adminConfigStore[userId] = {};
          adminConfigStore[userId].apiKey = apiKey;
        }
      } catch (dbError) {
        console.warn("[Firestore Read Fallback] Falling back to memory configuration for userSettings:", dbError);
        const data = adminConfigStore[userId] || null;
        apiKey = data?.apiKey || null;
      }

      const apiUrl = getDynamicApiUrl(req);
      const connectionString = apiKey ? `alco://connect?url=${encodeURIComponent(apiUrl)}&key=${apiKey}` : null;

      res.json({
        success: true,
        apiKey,
        apiUrl,
        connectionString
      });
    } catch (error: any) {
      console.error("Error retrieving API Access:", error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // Generate / Regenerate API key for authenticated client
  app.post("/api/user/api-access/generate", authenticate, async (req: any, res: any) => {
    try {
      const userId = req.user.uid;
      const characters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
      let keySuffix = "";
      for (let i = 0; i < 24; i++) {
        keySuffix += characters.charAt(Math.floor(Math.random() * characters.length));
      }
      const newApiKey = `alco_${keySuffix}`;

      // Update in memory first
      if (!adminConfigStore[userId]) {
        adminConfigStore[userId] = {};
      }
      adminConfigStore[userId].apiKey = newApiKey;
      adminConfigStore[userId].updatedAt = new Date().toISOString();

      // Try updating in userSettings collection
      try {
        await getAdminDb().collection("userSettings").doc(userId).set({
          apiKey: newApiKey,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } catch (dbError) {
        console.warn("[Firestore Write Fallback] Failed to store API key in Firestore, fallback to local memory:", dbError);
      }

      const apiUrl = getDynamicApiUrl(req);
      const connectionString = `alco://connect?url=${encodeURIComponent(apiUrl)}&key=${newApiKey}`;

      res.json({
        success: true,
        apiKey: newApiKey,
        apiUrl,
        connectionString
      });
    } catch (error: any) {
      console.error("Error generating API key:", error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // Revoke API key for authenticated client
  app.post("/api/user/api-access/revoke", authenticate, async (req: any, res: any) => {
    try {
      const userId = req.user.uid;
      
      // Update local memory
      if (adminConfigStore[userId]) {
        delete adminConfigStore[userId].apiKey;
        adminConfigStore[userId].updatedAt = new Date().toISOString();
      }

      // Try removing in Firestore
      try {
        await getAdminDb().collection("userSettings").doc(userId).set({
          apiKey: admin.firestore.FieldValue.delete(),
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } catch (dbError) {
        console.warn("[Firestore Write Fallback] Failed to delete API key in Firestore, fallback to local memory:", dbError);
      }

      res.json({
        success: true,
        message: "API key berhasil dicabut."
      });
    } catch (error: any) {
      console.error("Error revoking API key:", error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // -------------------------------------------------------------
  // EXTERNAL DEVELOPER API ENDPOINTS (Authenticated via API Key)
  // -------------------------------------------------------------

  const apiAuth = async (req: any, res: any, next: any) => {
    try {
      const apiKey = req.headers["x-api-key"] || req.headers["X-API-Key"] || (req.headers.authorization && req.headers.authorization.startsWith("Bearer ") ? req.headers.authorization.split(" ")[1] : null);

      if (!apiKey) {
        return res.status(401).json({
          success: false,
          error: "API_KEY_REQUIRED",
          message: "API key diperlukan. Sertakan dalam header 'x-api-key' atau 'Authorization: Bearer <key>'."
        });
      }

      let userId = null;

      // Try local adminConfigStore first
      for (const [uid, config] of Object.entries(adminConfigStore)) {
        if (config && config.apiKey === apiKey) {
          userId = uid;
          break;
        }
      }

      // If not found in local memory, query Firestore
      if (!userId) {
        try {
          const settingsSnapshot = await getAdminDb()
            .collection("userSettings")
            .where("apiKey", "==", apiKey)
            .limit(1)
            .get();

          if (!settingsSnapshot.empty) {
            const doc = settingsSnapshot.docs[0];
            userId = doc.id;
            
            // Sync to memory
            if (!adminConfigStore[userId]) {
              adminConfigStore[userId] = {};
            }
            adminConfigStore[userId].apiKey = apiKey;
            adminConfigStore[userId].updatedAt = new Date().toISOString();
          }
        } catch (dbError) {
          console.warn("[Firestore Query Fallback] Failed to query apiKey in Firestore:", dbError);
        }
      }

      if (!userId) {
        return res.status(401).json({
          success: false,
          error: "INVALID_API_KEY",
          message: "API key yang diberikan tidak valid atau telah dicabut."
        });
      }

      req.userId = userId;
      req.apiKey = apiKey;
      next();
    } catch (error: any) {
      console.error("API Auth Error:", error);
      res.status(500).json({
        success: false,
        error: "SERVER_ERROR",
        message: "Terjadi kesalahan internal pada server saat memvalidasi API key."
      });
    }
  };

  // GET /api/ping (Lightweight public heartbeat endpoint for ALCO standard compliance)
  app.get("/api/ping", (req: any, res: any) => {
    res.status(200).json({
      status: "ok",
      app: "alco-creative-system",
      timestamp: new Date().toISOString(),
      uptime: process.uptime()
    });
  });

  // GET /api/bootstrap (Public endpoint for discovering available integrations and statuses)
  app.get("/api/bootstrap", async (req: any, res: any) => {
    res.json({
      apiVersion: "1.0.0",
      status: "ok",
      endpoints: [
        {
          path: "/api/bootstrap",
          method: "GET",
          description: "Bootstrap configuration & external route listing",
          authRequired: false
        },
        {
          path: "/api/health",
          method: "GET",
          description: "Verify integration API key status and backend heartbeat status",
          authRequired: true
        },
        {
          path: "/api/brands",
          method: "GET",
          description: "Query list of all configured branding workspaces under validated user account",
          authRequired: true
        },
        {
          path: "/api/projects",
          method: "GET",
          description: "Query list of all active copywriting/marketer projects under validated user account",
          authRequired: true
        },
        {
          path: "/api/context/content/:brandId",
          method: "GET",
          description: "Retrieve comprehensive Niche, Target Audience and Pain Point datasets for a brand",
          authRequired: true
        },
        {
          path: "/api/context/ads/:brandId",
          method: "GET",
          description: "Retrieve Marketing Angles and Campaign Ad copy variations for a brand",
          authRequired: true
        },
        {
          path: "/api/context/product/:brandId",
          method: "GET",
          description: "Retrieve Pricing strategy, Offer stacks and Product Positioning properties for a brand",
          authRequired: true
        },
        {
          path: "/api/context/copy/:brandId",
          method: "GET",
          description: "Retrieve final generated ad copywriting directions for a brand",
          authRequired: true
        }
      ]
    });
  });

  // GET /api/health
  app.get("/api/health", apiAuth, async (req: any, res: any) => {
    res.json({
      status: "ok",
      message: "Sistem API Alco berjalan dengan baik.",
      timestamp: new Date().toISOString(),
      userId: req.userId
    });
  });

  // GET /api/brands
  app.get("/api/brands", apiAuth, async (req: any, res: any) => {
    try {
      let brands: any[] = [];
      try {
        const projectsSnapshot = await getAdminDb()
          .collection("projects")
          .where("userId", "==", req.userId)
          .get();

        brands = projectsSnapshot.docs.map(doc => {
          const data = doc.data();
          return {
            id: doc.id,
            brandName: data.brandFoundationData?.brandName || data.name || "Brand Tanpa Nama",
            industry: data.nicheData?.input?.interest || data.brandFoundationData?.industry || "Belum Ditentukan",
            tagline: data.brandFoundationData?.brandFeel || "",
            primaryColor: data.brandFoundationData?.colors?.primary || "#4f46e5",
            secondaryColor: data.brandFoundationData?.colors?.secondary || "#0f172a",
            accentColor: data.brandFoundationData?.colors?.accent || "#f59e0b",
            createdAt: data.createdAt ? (data.createdAt.toDate ? data.createdAt.toDate().toISOString() : data.createdAt) : null,
            updatedAt: data.updatedAt ? (data.updatedAt.toDate ? data.updatedAt.toDate().toISOString() : data.updatedAt) : null,
          };
        });
      } catch (dbError: any) {
        console.error("[Firestore Error] Gagal membaca brands dari Firestore:", dbError);
        return res.status(500).json({
          success: false,
          error: "DATABASE_ERROR",
          message: "Akses database gagal. Mohon pastikan konektivitas dan skema Firestore Anda dikonfigurasi dengan baik."
        });
      }

      res.json({
        success: true,
        count: brands.length,
        data: brands
      });
    } catch (error: any) {
      console.error("GET /api/brands error:", error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // GET /api/projects
  app.get("/api/projects", apiAuth, async (req: any, res: any) => {
    try {
      let projects: any[] = [];
      try {
        const projectsSnapshot = await getAdminDb()
          .collection("projects")
          .where("userId", "==", req.userId)
          .get();

        projects = projectsSnapshot.docs.map(doc => {
          const data = doc.data();
          return {
            id: doc.id,
            name: data.name,
            currentStep: data.currentStep || 1,
            createdAt: data.createdAt ? (data.createdAt.toDate ? data.createdAt.toDate().toISOString() : data.createdAt) : null,
            updatedAt: data.updatedAt ? (data.updatedAt.toDate ? data.updatedAt.toDate().toISOString() : data.updatedAt) : null,
          };
        });
      } catch (dbError: any) {
        console.error("[Firestore Error] Gagal membaca projects dari Firestore:", dbError);
        return res.status(500).json({
          success: false,
          error: "DATABASE_ERROR",
          message: "Akses database gagal. Mohon pastikan konektivitas dan skema Firestore Anda dikonfigurasi dengan baik."
        });
      }

      res.json({
        success: true,
        count: projects.length,
        data: projects
      });
    } catch (error: any) {
      console.error("GET /api/projects error:", error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // GET /api/context/content/:brandId
  app.get("/api/context/content/:brandId", apiAuth, async (req: any, res: any) => {
    try {
      const projectDoc = await getAdminDb()
        .collection("projects")
        .doc(req.params.brandId)
        .get();

      if (!projectDoc.exists) {
        return res.status(404).json({ success: false, error: "NOT_FOUND", message: "Brand/Project tidak ditemukan." });
      }

      const projectData = projectDoc.data();
      if (projectData?.userId !== req.userId) {
        return res.status(403).json({ success: false, error: "FORBIDDEN", message: "Anda tidak memiliki akses ke brand ini." });
      }

      res.json({
        success: true,
        brandId: req.params.brandId,
        brandName: projectData.brandFoundationData?.brandName || projectData.name,
        contextType: "content",
        data: {
          nicheData: projectData.nicheData || null,
          audienceData: projectData.audienceData || null,
          painPointData: projectData.painPointData || null,
          brandFoundation: projectData.brandFoundationData || null,
          brandIntelligence: projectData.brandIntelligence || null
        }
      });
    } catch (error: any) {
      console.error("GET /api/context/content error:", error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // GET /api/context/ads/:brandId
  app.get("/api/context/ads/:brandId", apiAuth, async (req: any, res: any) => {
    try {
      const projectDoc = await getAdminDb()
        .collection("projects")
        .doc(req.params.brandId)
        .get();

      if (!projectDoc.exists) {
        return res.status(404).json({ success: false, error: "NOT_FOUND", message: "Brand/Project tidak ditemukan." });
      }

      const projectData = projectDoc.data();
      if (projectData?.userId !== req.userId) {
        return res.status(403).json({ success: false, error: "FORBIDDEN", message: "Anda tidak memiliki akses ke brand ini." });
      }

      res.json({
        success: true,
        brandId: req.params.brandId,
        contextType: "ads",
        data: {
          marketingAngles: projectData.marketingAngles || null,
          adsVariations: projectData.adsVariations || null
        }
      });
    } catch (error: any) {
      console.error("GET /api/context/ads error:", error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // GET /api/context/product/:brandId
  app.get("/api/context/product/:brandId", apiAuth, async (req: any, res: any) => {
    try {
      const projectDoc = await getAdminDb()
        .collection("projects")
        .doc(req.params.brandId)
        .get();

      if (!projectDoc.exists) {
        return res.status(404).json({ success: false, error: "NOT_FOUND", message: "Brand/Project tidak ditemukan." });
      }

      const projectData = projectDoc.data();
      if (projectData?.userId !== req.userId) {
        return res.status(403).json({ success: false, error: "FORBIDDEN", message: "Anda tidak memiliki akses ke brand ini." });
      }

      res.json({
        success: true,
        brandId: req.params.brandId,
        contextType: "product",
        data: {
          productName: projectData.brandFoundationData?.brandName || projectData.name,
          offerData: projectData.offerData || null,
          positioningData: projectData.positioningData || null
        }
      });
    } catch (error: any) {
      console.error("GET /api/context/product error:", error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // GET /api/context/copy/:brandId
  app.get("/api/context/copy/:brandId", apiAuth, async (req: any, res: any) => {
    try {
      const projectDoc = await getAdminDb()
        .collection("projects")
        .doc(req.params.brandId)
        .get();

      if (!projectDoc.exists) {
        return res.status(404).json({ success: false, error: "NOT_FOUND", message: "Brand/Project tidak ditemukan." });
      }

      const projectData = projectDoc.data();
      if (projectData?.userId !== req.userId) {
        return res.status(403).json({ success: false, error: "FORBIDDEN", message: "Anda tidak memiliki akses ke brand ini." });
      }

      res.json({
        success: true,
        brandId: req.params.brandId,
        contextType: "copy",
        data: {
          copyDirection: projectData.copyDirection || null
        }
      });
    } catch (error: any) {
      console.error("GET /api/context/copy error:", error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // Image Download Proxy to bypass CORS
  app.get("/api/proxy-image", async (req, res) => {
    try {
      const imageUrl = req.query.url as string;
      if (!imageUrl) {
        return res.status(400).send("URL parameter is required");
      }

      console.log(`[Proxy Image] Fetching: ${imageUrl}`);
      const response = await fetch(imageUrl);
      
      if (!response.ok) {
        throw new Error(`Failed to fetch image: ${response.statusText}`);
      }

      const contentType = response.headers.get("content-type");
      if (contentType) {
        res.setHeader("Content-Type", contentType);
      }

      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      res.send(buffer);
    } catch (error: any) {
      console.error("Proxy Image Error:", error);
      res.status(500).send(error.message);
    }
  });

  function userGeminiKey(req: any) {
    const key = req.headers["x-gemini-api-key"] || req.headers["x-api-key"] || adminConfigStore[req.user.uid]?.geminiApiKey;
    return typeof key === "string" ? key.trim() : "";
  }

  app.post("/api/ai/models", authenticate, async (req: any, res: any) => {
    res.setHeader("Cache-Control", "no-store");
    const supplied = req.headers["x-gemini-api-key"];
    const key = typeof supplied === "string" ? supplied.trim() : "";
    if (!key) return res.status(403).json({ error: "API_KEY_REQUIRED", message: "Masukkan Gemini API Key Anda." });
    try {
      const model = typeof req.body?.model === "string" ? req.body.model : undefined;
      return res.json(await gemini.models(key, model, req.body?.refresh === true));
    } catch (error) {
      const failure = classifyGeminiError(error);
      return res.status(failure.status).json({ error: failure.code, message: failure.message });
    }
  });

  // Gemini API Proxy
  app.post("/api/ai/generate", authenticate, async (req: any, res: any) => {
    try {
      const { prompt, systemInstruction, model } = req.body ?? {};
      const apiKey = userGeminiKey(req);
      if (!apiKey) return res.status(403).json({ error: "API_KEY_REQUIRED", message: "Masukkan Gemini API Key Anda." });
      if (typeof prompt !== "string" || !prompt.trim() ||
          (systemInstruction != null && typeof systemInstruction !== "string") ||
          (model !== undefined && (typeof model !== "string" || !model))) throw new GeminiError("INVALID_REQUEST");
      const aiClient = new GoogleGenAI({ apiKey, httpOptions: {
        apiVersion: "v1beta", timeout: 45000, retryOptions: { attempts: 1 },
        headers: { "User-Agent": "aistudio-build" },
      } });
      const config = {
        systemInstruction: systemInstruction || "You are Alco Creative System's AI Business Assistant by Aladzan Corpora. You specialize in digital marketing, sales funnel optimization, and high-converting copywriting. Always provide practical, efficient, and professional advice. Focus on scalable systems and premium brand execution.",
        responseMimeType: "application/json",
      };
      const generated = await gemini.generate(apiKey, { model, prompt, ...config }, async selected => {
        const result = await aiClient.models.generateContent({ model: selected, contents: prompt, config });
        if (!result.text) throw new GeminiError("SERVER_ERROR");
        return result.text;
      });
      res.setHeader("X-Alco-Gemini-Model", generated.model);
      return res.json({ text: generated.result });
    } catch (error) {
      const failure = classifyGeminiError(error);
      return res.status(failure.status).json({ error: failure.code, message: failure.message });
    }
  });

  // V1 Public API execution endpoint for external app integrations
  app.post("/api/v1/execute", async (req: any, res: any) => {
    try {
      const { prompt, systemInstruction, responseMimeType } = req.body ?? {};
      let apiKey = req.headers["x-gemini-api-key"] || req.headers["X-Gemini-API-Key"] || req.headers["x-api-key"];

      if (!apiKey || typeof apiKey !== "string" || apiKey.trim().length === 0) {
        return res.status(403).json({
          success: false,
          error: "API_KEY_REQUIRED",
          message: "API Key Gemini tidak ditemukan. Silakan masukkan kunci API Anda di header 'x-gemini-api-key' atau 'x-api-key', atau atur di Panel Dashboard Anda."
        });
      }

      if (!prompt) {
        return res.status(400).json({
          success: false,
          error: "PROMPT_REQUIRED",
          message: "Kolom request body wajib menyertakan 'prompt'."
        });
      }

      if (typeof prompt !== "string" || !prompt.trim() ||
          (systemInstruction != null && typeof systemInstruction !== "string") ||
          (responseMimeType != null && typeof responseMimeType !== "string")) throw new GeminiError("INVALID_REQUEST");
      apiKey = apiKey.trim();
      const aiClient = new GoogleGenAI({ 
        apiKey,
        httpOptions: {
          apiVersion: "v1beta", timeout: 45000, retryOptions: { attempts: 1 },
          headers: {
            'User-Agent': 'aistudio-build-api-v1',
          }
        }
      });

      const configObj: any = {
        systemInstruction: systemInstruction || "You are Alco Creative System's API Assistant. Provide practical, accurate and detailed response."
      };
      
      if (responseMimeType) {
        configObj.responseMimeType = responseMimeType;
      }

      const { result: text, model: modelToUse } = await gemini.generate(apiKey, {
        prompt, systemInstruction: configObj.systemInstruction, responseMimeType,
        model: process.env.ALCO_GEMINI_PUBLIC_MODEL?.trim() || undefined,
      }, async model => {
        const result = await aiClient.models.generateContent({ model, contents: prompt, config: configObj });
        if (!result.text) throw new GeminiError("SERVER_ERROR");
        return result.text;
      });

      let parsedPayload: any = text;
      let isJson = false;

      // Try automatic parsing if it looks like JSON or if output mime type is selected as JSON
      if (responseMimeType === "application/json" || text.trim().startsWith("{") || text.trim().startsWith("[")) {
        try {
          const cleanText = text.replace(/```json\n?|```/g, "").trim();
          parsedPayload = JSON.parse(cleanText);
          isJson = true;
        } catch (e) {
          // fallback to raw text if parsing fails
        }
      }

      return res.json({
        success: true,
        timestamp: new Date().toISOString(),
        model: modelToUse,
        isJsonResponse: isJson,
        data: parsedPayload
      });

    } catch (error: any) {
      const failure = classifyGeminiError(error);
      res.status(failure.status).json({ success: false, error: failure.code, message: failure.message });
    }
  });

  // Catch-all 404 handler for API routes to guarantee JSON response
  app.all("/api/*", (req: any, res: any) => {
    res.status(404).json({
      error: "NOT_FOUND",
      message: `API endpoint ${req.method} ${req.path} tidak ditemukan.`
    });
  });

  // Global API Error Handling middleware
  app.use("/api", (err: any, req: any, res: any, next: any) => {
    console.error("[API Error Handler]:", err);
    if (res.headersSent) {
      return next(err);
    }
    res.status(err?.status || 500).json({
      error: err?.name || "SERVER_ERROR",
      message: err?.message || "Terjadi kesalahan pada server API."
    });
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await Function(
      "specifier",
      "return import(specifier)"
    )("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // In production, locate the static build directory
    const distPath = process.env.APP_SERVER_DIR && fs.existsSync(path.join(process.env.APP_SERVER_DIR, "index.html"))
      ? process.env.APP_SERVER_DIR
      : fs.existsSync(path.join(serverDirname, "index.html"))
        ? serverDirname
        : path.join(process.cwd(), "dist");
    
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const isElectronRun = process.env.ELECTRON_RUN === "true";
  const bindHost = isElectronRun ? "127.0.0.1" : "0.0.0.0";

  const server = app.listen(PORT, bindHost, () => {
    console.log(`Server running at http://${bindHost}:${PORT}`);
  });

  // Graceful shutdown handling to ensure no orphaned processes lock files on Windows / Electron
  let isShuttingDown = false;
  const gracefulShutdown = (source: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`[Server] Graceful exit triggered by ${source}`);
    try {
      server.close(() => {
        console.log("[Server] HTTP server listener closed.");
        process.exit(0);
      });
    } catch {
      process.exit(0);
    }
    // Hard fallback timeout to guarantee process termination and release file locks
    setTimeout(() => {
      process.exit(0);
    }, 600).unref();
  };

  if (isElectronRun) {
    // When parent Electron process disconnects or exits
    process.on("disconnect", () => gracefulShutdown("IPC disconnect"));
    process.on("message", (msg: unknown) => {
      if (msg === "shutdown" || (typeof msg === "object" && msg !== null && (msg as { type?: string }).type === "shutdown")) {
        gracefulShutdown("IPC shutdown message");
      }
    });
  }

  process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
  process.on("SIGINT", () => gracefulShutdown("SIGINT"));
}

// Cleanup removed global ai definition
startServer().catch(console.error);
