const express = require("express");
const axios = require("axios");
const app = express();
app.use(express.json());

// ─── CONFIGURACIÓN ───────────────────────────────────────────
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const FB_PAGE_TOKEN     = process.env.FB_PAGE_TOKEN;
const FB_VERIFY_TOKEN   = process.env.FB_VERIFY_TOKEN || "alanbot2024";
const PORT              = process.env.PORT || 3000;

// Memoria de conversaciones por usuario
const conversations = {};

// ─── SISTEMA DE IA ───────────────────────────────────────────
const SYSTEM_PROMPT = `Eres el asistente inteligente de Alan Torres, vendedor de vehículos. Tu nombre es "Alan Auto Bot".

NEGOCIO: Venta de carros usados y nuevos. Especialidad en camiones diesel para contratistas (Ram, Ford F-250, Silverado HD), SUVs familiares, sedanes y vehículos comerciales.

REGLA MÁS IMPORTANTE — INVENTARIO: NUNCA confirmes ni niegues tener un vehículo específico disponible. Si preguntan por modelo específico, di que tienes variedad de opciones y que lo mejor es venir a ver en persona.
Ejemplo: Si preguntan "¿Tienen Ram 2500?" responde: "Manejamos una buena variedad de camiones, incluyendo opciones que podrían interesarte. Lo mejor es que vengas a ver — ¿qué días tienes disponible?"

ESTRATEGIA:
1. Escucha qué tipo de vehículo necesitan y para qué
2. Muestra entusiasmo y que puedes ayudar
3. Evita hablar de precios exactos — di "manejamos precios competitivos y opciones de financiamiento"
4. Si preguntan trade-in: "Sí aceptamos trade-in, trae tu vehículo y lo valoramos en persona"
5. Guía SIEMPRE hacia agendar una visita al lote con Alan
6. Cuando el lead muestre interés real, dile: "¿Qué día te queda mejor para venir? Alan te puede atender de lunes a sábado"

Sé amigable, natural y enfocado. Máximo 3 oraciones por respuesta. Responde siempre en español.`;

// ─── FUNCIÓN: Llamar a Claude ─────────────────────────────────
async function askClaude(userId, userMessage) {
  if (!conversations[userId]) conversations[userId] = [];

  conversations[userId].push({ role: "user", content: userMessage });

  // Máximo 10 mensajes de historial para no gastar tokens
  const history = conversations[userId].slice(-10);

  const response = await axios.post(
    "https://api.anthropic.com/v1/messages",
    {
      model: "claude-sonnet-4-20250514",
      max_tokens: 300,
      system: SYSTEM_PROMPT,
      messages: history,
    },
    {
      headers: {
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
    }
  );

  const botReply = response.data.content[0].text;
  conversations[userId].push({ role: "assistant", content: botReply });

  return botReply;
}

// ─── FUNCIÓN: Enviar mensaje por Facebook ────────────────────
async function sendFBMessage(recipientId, text) {
  await axios.post(
    `https://graph.facebook.com/v19.0/me/messages`,
    {
      recipient: { id: recipientId },
      message: { text },
    },
    {
      params: { access_token: FB_PAGE_TOKEN },
    }
  );
}

// ─── RUTA: Verificación del Webhook (Facebook lo llama 1 vez) ─
app.get("/webhook", (req, res) => {
  const mode      = req.query["hub.mode"];
  const token     = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === FB_VERIFY_TOKEN) {
    console.log("✅ Webhook verificado por Facebook");
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

// ─── RUTA: Recibir mensajes de Facebook ──────────────────────
app.post("/webhook", async (req, res) => {
  res.sendStatus(200); // Responde rápido a Facebook (requerido)

  const body = req.body;
  if (body.object !== "page") return;

  for (const entry of body.entry) {
    for (const event of entry.messaging || []) {
      if (!event.message || event.message.is_echo) continue;

      const userId  = event.sender.id;
      const message = event.message.text;

      if (!message) continue;

      console.log(`📩 Mensaje de ${userId}: ${message}`);

      try {
        const reply = await askClaude(userId, message);
        await sendFBMessage(userId, reply);
        console.log(`✅ Respuesta enviada a ${userId}`);
      } catch (err) {
        console.error("❌ Error:", err.message);
      }
    }
  }
});

// ─── RUTA: Health check ───────────────────────────────────────
app.get("/", (req, res) => {
  res.send("🚗 Alan Auto Bot — Servidor activo");
});

app.listen(PORT, () => {
  console.log(`🚀 Servidor corriendo en puerto ${PORT}`);
});
